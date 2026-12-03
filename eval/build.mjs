// Builds eval/cases/*.jsonl from eval/drafts.json and checks that every gold sentence is
// exactly one sentence as the splitter sees it. Run with: node eval/build.mjs
// (after `pnpm build`, because it uses the built @wherefromtech/core).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { splitAnswer } from "../packages/core/dist/index.js";

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, "cases");
mkdirSync(outDir, { recursive: true });

const { sources, cases } = JSON.parse(readFileSync(join(here, "drafts.json"), "utf8"));
const checkedFile = join(here, "checked.json");
const checked = new Set(
  existsSync(checkedFile) ? JSON.parse(readFileSync(checkedFile, "utf8")) : [],
);

/** Joins sentences into the answer text: a space between sentences, a new line before list items. */
export function joinAnswer(sentences) {
  let answer = "";
  for (const { text } of sentences) {
    if (answer === "") answer = text;
    else answer += text.startsWith("- ") ? `\n${text}` : ` ${text}`;
  }
  return answer;
}

const byTopic = new Map();
let problems = 0;
let claims = 0;
const counts = {};

for (const draft of cases) {
  const answer = joinAnswer(draft.sentences);
  const gold = draft.sentences.map(({ text, label, sources: ids }) => ({
    text: text.replace(/^- /, ""),
    label,
    ...(ids?.length ? { sources: ids } : {}),
  }));

  const split = splitAnswer(answer, { language: draft.language }).map((c) => c.text);
  const expected = gold.map((g) => g.text);
  if (JSON.stringify(split) !== JSON.stringify(expected)) {
    problems++;
    console.error(`✗ ${draft.id}: the splitter cuts this answer differently.`);
    console.error("  expected:", expected);
    console.error("  got:     ", split);
  }

  for (const g of gold) {
    counts[g.label] = (counts[g.label] ?? 0) + 1;
    for (const id of g.sources ?? []) {
      if (!draft.sources.includes(id)) {
        problems++;
        console.error(
          `✗ ${draft.id}: source "${id}" isn't one of this case's sources ("${g.text}")`,
        );
      }
    }
  }

  claims += gold.length;
  const testCase = {
    id: draft.id,
    topic: draft.topic,
    language: draft.language,
    checked: checked.has(draft.id),
    answer,
    sources: draft.sources.map((id) => sources[id]),
    gold,
  };
  const file = draft.id.split("-")[0];
  if (!byTopic.has(file)) byTopic.set(file, []);
  byTopic.get(file).push(JSON.stringify(testCase));
}

for (const [file, lines] of byTopic) {
  writeFileSync(join(outDir, `${file}.jsonl`), `${lines.join("\n")}\n`);
}

console.log(`${cases.length} cases, ${claims} claims, ${checked.size} checked`, counts);
if (problems > 0) {
  console.error(`${problems} problem(s) found.`);
  process.exit(1);
}
