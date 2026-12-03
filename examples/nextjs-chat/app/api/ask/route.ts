import {
  Bm25Index,
  chunkSources,
  labelAnswer,
  openaiCompatible,
  type ProvenanceResult,
} from "@wherefromtech/core";
import { DOCS } from "@/lib/docs";

const BASE_URL = process.env.LLM_BASE_URL ?? "https://openrouter.ai/api/v1";
const API_KEY = process.env.LLM_API_KEY ?? process.env.OPENROUTER_API_KEY;
const MODEL = process.env.LLM_MODEL ?? "openai/gpt-4.1-mini";

export type AskResponse = {
  answer: string;
  provenance: ProvenanceResult | null;
  sources: { id: string; title?: string; url?: string }[];
  error?: string;
};

// Index the documents once per server instance.
const passages = chunkSources(DOCS);
const index = new Bm25Index(passages);

export async function POST(request: Request) {
  const { question } = (await request.json()) as { question?: string };
  if (!question?.trim()) return Response.json({ error: "Ask a question." }, { status: 400 });
  if (!API_KEY) {
    return Response.json(
      { error: "Set LLM_API_KEY (or OPENROUTER_API_KEY) in .env.local, then restart." },
      { status: 500 },
    );
  }

  // 1. Retrieve: the passages that best match the question.
  const hits = index.search(question, 5);
  const usedIds = new Set(hits.map((h) => h.passage.sourceId));
  const context = hits.map((h) => `[${h.passage.sourceId}] ${h.passage.text}`).join("\n\n");

  // 2. Answer: any OpenAI-compatible chat completion. Your app already has this step.
  const completion = await fetch(`${BASE_URL}/chat/completions`, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${API_KEY}` },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0.3,
      messages: [
        {
          role: "system",
          content:
            "Answer the question in 3 to 5 sentences using the documents provided. Be helpful and specific.",
        },
        {
          role: "user",
          content: `Documents:\n${context || "(none found)"}\n\nQuestion: ${question}`,
        },
      ],
    }),
  });
  if (!completion.ok) {
    return Response.json(
      { error: `The model call failed (${completion.status}).` },
      { status: 502 },
    );
  }
  const answer: string = (await completion.json()).choices?.[0]?.message?.content ?? "";

  // 3. Label: check the answer against the documents it was built from.
  const sources = DOCS.filter((d) => usedIds.has(d.id));
  let provenance: ProvenanceResult | null = null;
  let error: string | undefined;
  try {
    provenance = await labelAnswer({
      answer,
      sources: sources.length ? sources : DOCS,
      model: openaiCompatible({ baseURL: BASE_URL, apiKey: API_KEY, model: MODEL }),
    });
  } catch (e) {
    // If labelling fails, still show the answer.
    error = e instanceof Error ? e.message : String(e);
  }

  const body: AskResponse = {
    answer,
    provenance,
    sources: DOCS.map(({ id, title, url }) => ({ id, title, url })),
    ...(error ? { error } : {}),
  };
  return Response.json(body);
}
