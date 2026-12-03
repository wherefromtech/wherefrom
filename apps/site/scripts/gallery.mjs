// Builds the example gallery shown on wherefrom.tech: src/data/gallery.json.
//
//   node scripts/gallery.mjs                                   hand-labelled placeholder results
//   node scripts/gallery.mjs --provider openrouter --model ID  real model results (needs OPENROUTER_API_KEY)
//
// The site never calls a model; it only renders this file. Run the model version before launch
// so the gallery shows what the library really does, and commit the JSON.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  Bm25Index,
  chunkSources,
  labelAnswer,
  splitAnswer,
  splitSentences,
  summarize,
  tokenize,
  VERSION,
} from "@wherefromtech/core";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "../src/data/gallery.json");
const evalData = JSON.parse(readFileSync(join(here, "../../../eval/drafts.json"), "utf8"));
// Same shape as before: sources inline, sentences as [text, label, sourceIds].
const drafts = evalData.cases.map((c) => ({
  ...c,
  sources: c.sources.map((id) => evalData.sources[id]),
  sentences: c.sentences.map((s) => [s.text, s.label, s.sources]),
}));

const PICKS = [
  {
    id: "hanse-01",
    title: "History: the Hanseatic League",
    blurb: "A mostly sourced answer with one wrong founding year and a few unsupported extras.",
  },
  {
    id: "gdpr-02",
    title: "Regulation: GDPR rights",
    blurb: "The answer gets the breach deadline wrong. The source says 72 hours.",
  },
  {
    id: "tidewater-02",
    title: "Software docs: how backups are encrypted",
    blurb: "Sensible conclusions, clearly separated from what the docs actually say.",
  },
  {
    id: "bremen-01",
    title: "Auf Deutsch: der Bremer Roland",
    blurb: "German answers work the same way, with German labels.",
  },
  {
    id: "gdpr-03",
    title: "Regulation: GDPR fines",
    blurb: "Arithmetic on the sources counts as interpreted, not sourced.",
  },
  {
    id: "tidewater-01",
    title: "Software docs: getting started",
    blurb: "Lists work too: every item gets its own label.",
  },
  {
    id: "bad-answer",
    title: "A confident answer that's mostly made up",
    blurb: "Sounds certain, but most of it isn't in the sources.",
  },
];

const BAD_ANSWER = {
  id: "bad-answer",
  language: "en",
  sources: drafts.find((d) => d.id === "hanse-01").sources,
  sentences: [
    [
      "The Hanseatic League was founded in 1241 by a treaty between Lübeck and Hamburg.",
      "reasoning",
    ],
    ["It was led by an elected president who served for life.", "reasoning", ["hanse-origins"]],
    ["Its army defeated Denmark in several wars.", "reasoning", ["hanse-origins"]],
    ["At its height it linked close to 200 towns.", "sourced", ["hanse-origins"]],
    ["Members paid a fixed annual tax to Lübeck.", "reasoning"],
    ["The league collapsed suddenly in 1500.", "reasoning", ["hanse-trade"]],
  ],
};

const { values } = parseArgs({
  options: {
    provider: { type: "string" },
    model: { type: "string" },
    "base-url": { type: "string" },
  },
});

async function realResult(draft, answer) {
  const { createModel } = await import("../../../packages/cli/dist/index.js");
  // The key lives in the .env file at the repo root, whichever folder this runs from.
  const envFile = join(here, "../../../.env");
  if (existsSync(envFile) && typeof process.loadEnvFile === "function")
    process.loadEnvFile(envFile);
  const model = createModel({
    provider: values.provider ?? "openrouter",
    model: values.model,
    ...(values["base-url"] ? { baseURL: values["base-url"] } : {}),
  });
  return labelAnswer({
    answer,
    sources: draft.sources,
    model,
    options: { language: draft.language },
  });
}

/** A hand-labelled result: the gold labels, with the best-matching sentence of a gold source as the quote. */
function handResult(draft, answer) {
  const claims = splitAnswer(answer, { language: draft.language });
  const passages = chunkSources(draft.sources, { language: draft.language });
  return {
    answer,
    model: "hand-labelled",
    version: VERSION,
    claims: claims.map((claim, i) => {
      const [, label, goldSources = []] = draft.sentences[i];
      const base = { id: claim.id, start: claim.start, end: claim.end, text: claim.text, label };
      if (label === "none") return { ...base, evidence: [], confidence: 1 };
      const conflict = label === "reasoning" && goldSources.length > 0;
      if (label === "reasoning" && !conflict) return { ...base, evidence: [], confidence: 1 };
      const evidence = goldSources.flatMap((sourceId) => {
        const own = passages.filter((p) => p.sourceId === sourceId);
        const [best] = new Bm25Index(own).search(claim.text, 1);
        if (!best) return [];
        const terms = new Set(tokenize(claim.text));
        const sentences = splitSentences(best.passage.text, { language: draft.language });
        const sentence = sentences
          .map((s) => ({ s, hits: tokenize(s.text).filter((t) => terms.has(t)).length }))
          .sort((a, b) => b.hits - a.hits)[0]?.s.text;
        if (!sentence) return [];
        // Quote the stretch from the first to the last word the claim shares, like a model would.
        const words = [...sentence.matchAll(/[\p{L}\p{N}][\p{L}\p{N}.,'-]*/gu)];
        const hits = words.filter((w) => tokenize(w[0]).some((t) => terms.has(t)));
        // A contradicting source is quoted whole, so the reader sees the full competing claim.
        if (hits.length === 0 || conflict) {
          return [{ sourceId, passageId: best.passage.id, quote: sentence }];
        }
        const start = hits[0].index;
        const last = hits[hits.length - 1];
        const end = last.index + last[0].replace(/[.,]$/, "").length;
        return [
          {
            sourceId,
            passageId: best.passage.id,
            quote: sentence.slice(start, end),
            context: { before: sentence.slice(0, start), after: sentence.slice(end) },
          },
        ];
      });
      return {
        ...base,
        evidence,
        ...(conflict ? { conflict: true } : {}),
        confidence: 1,
      };
    }),
  };
}

const allDrafts = [...drafts, BAD_ANSWER];
const gallery = [];
for (const pick of PICKS) {
  const draft = allDrafts.find((d) => d.id === pick.id);
  let answer = "";
  for (const [text] of draft.sentences) {
    if (answer === "") answer = text;
    else answer += text.startsWith("- ") ? `\n${text}` : ` ${text}`;
  }
  const result = values.model ? await realResult(draft, answer) : handResult(draft, answer);
  if (!values.model) result.summary = summarize(result.claims);
  gallery.push({
    ...pick,
    language: draft.language,
    labelledBy: values.model ? "model" : "hand",
    sources: draft.sources.map(({ id, title, url, text }) => ({ id, title, url, text })),
    result,
  });
  console.log(`${pick.id}: ${JSON.stringify(result.summary)}`);
}

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `${JSON.stringify(gallery, null, 2)}\n`);
console.log(`Wrote ${gallery.length} examples to ${out}`);
