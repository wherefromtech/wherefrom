// Label an AI answer with Wherefrom through the Vercel AI SDK, then print it in the terminal.
// Run: cp .env.example .env, add your key, npm install, npm start
import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { aiSdk, labelAnswer } from "@wherefromtech/core";
import { generateText, jsonSchema, Output } from "ai";

const provider = createOpenAICompatible({
  name: "openrouter",
  baseURL: process.env.BASE_URL ?? "https://openrouter.ai/api/v1",
  apiKey: process.env.OPENROUTER_API_KEY,
  supportsStructuredOutputs: true,
});

const model = aiSdk({
  model: provider(process.env.MODEL ?? "openai/gpt-4.1-mini"),
  generateText,
  Output,
  jsonSchema,
});

const sources = [
  {
    id: "report",
    title: "Plant report 2024",
    text: "The Bremen plant opened in 2019 with 120 staff. It produces oat drinks for northern Germany. In 2023 it switched to green electricity from a regional supplier.",
  },
  {
    id: "press",
    title: "Press release, March 2024",
    text: "The company announced a second plant near Hamburg. Construction starts in 2025.",
  },
];

const answer =
  "The Bremen plant opened in 2019. It employs about 150 people. The company is expanding in northern Germany. The Hamburg plant will be the largest oat-drink plant in Europe.";

const result = await labelAnswer({ answer, sources, model });

// Print the answer with a coloured mark per sentence, then the evidence.
const STYLE = {
  sourced: ["\x1b[34m", "●"],
  interpreted: ["\x1b[33m", "◆"],
  reasoning: ["\x1b[31m", "○"],
  none: ["", ""],
};
const reset = "\x1b[0m";
const titles = new Map(sources.map((s) => [s.id, s.title]));

console.log();
for (const claim of result.claims) {
  const [color, mark] = STYLE[claim.label];
  console.log(`${color}${mark}${reset} ${claim.text}`);
  console.log(`  ${color}${claim.label}${claim.conflict ? ", contradicted" : ""}${reset}`);
  for (const evidence of claim.evidence) {
    console.log(`  “${evidence.quote}” — ${titles.get(evidence.sourceId)}`);
  }
}
const { sourced, interpreted, reasoning } = result.summary;
console.log(
  `\n${sourced} sourced · ${interpreted} interpreted · ${reasoning} AI reasoning (${result.model})\n`,
);
