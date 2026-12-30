import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { aiSdk, Bm25Index, chunkSources, labelAnswer } from "@wherefromtech/core";
import {
  convertToModelMessages,
  createUIMessageStream,
  createUIMessageStreamResponse,
  generateText,
  jsonSchema,
  Output,
  streamText,
  toUIMessageStream,
} from "ai";
import { DOCS } from "@/lib/docs";
import type { ChatMessage } from "@/lib/message";

const provider = createOpenAICompatible({
  name: "llm",
  baseURL: process.env.LLM_BASE_URL ?? "https://openrouter.ai/api/v1",
  apiKey: process.env.LLM_API_KEY ?? process.env.OPENROUTER_API_KEY,
  supportsStructuredOutputs: true,
});
const model = provider(process.env.LLM_MODEL ?? "openai/gpt-4.1-mini");

// Index the documents once per server instance.
const index = new Bm25Index(chunkSources(DOCS));

export async function POST(request: Request) {
  const { messages } = (await request.json()) as { messages: ChatMessage[] };
  const question =
    messages
      .at(-1)
      ?.parts.map((part) => (part.type === "text" ? part.text : ""))
      .join(" ") ?? "";

  // 1. Retrieve: the documents that best match the question.
  const hits = index.search(question, 5);
  const used = new Set(hits.map((hit) => hit.passage.sourceId));
  const sources = used.size > 0 ? DOCS.filter((doc) => used.has(doc.id)) : DOCS;

  const stream = createUIMessageStream<ChatMessage>({
    execute: async ({ writer }) => {
      writer.write({ type: "start" });

      // 2. Answer: stream it to the reader as usual.
      const answer = streamText({
        model,
        instructions: `Answer in 3 to 5 sentences, using these documents.\n\n${sources
          .map((doc) => `# ${doc.title}\n${doc.text}`)
          .join("\n\n")}`,
        messages: await convertToModelMessages(messages),
      });
      writer.merge(
        toUIMessageStream({ stream: answer.stream, sendStart: false, sendFinish: false }),
      );
      const text = await answer.text;

      // 3. Label: check the finished answer, then send the labels after it.
      const id = "provenance";
      writer.write({ type: "data-provenance", id, data: {} });
      try {
        const result = await labelAnswer({
          answer: text,
          sources,
          model: aiSdk({ model, generateText, Output, jsonSchema }),
        });
        writer.write({ type: "data-provenance", id, data: { result } });
      } catch {
        // If labelling fails, the answer is still there.
        writer.write({ type: "data-provenance", id, data: { error: "Labels are unavailable." } });
      }
      writer.write({ type: "finish" });
    },
  });

  return createUIMessageStreamResponse({ stream });
}
