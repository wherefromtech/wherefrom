#!/usr/bin/env node
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname } from "node:path";
import { parseArgs } from "node:util";
import { labelAnswer, PROMPT_VERSION, type ProvenanceResult, VERSION } from "@wherefromtech/core";
import { loadCases, subset } from "./cases";
import { type ClaimOutcome, matchCase, score, toMarkdown } from "./metrics";
import { createModel, type Provider } from "./models";

const HELP = `wherefrom — see where every sentence of an AI answer comes from

Usage:
  wherefrom eval  [options]            Measure label accuracy against a hand-checked test set
  wherefrom label [options]            Label one answer and print the result as JSON

Model options (both commands):
  --provider <name>   openrouter (default), openai, anthropic, ollama, lmstudio, custom
  --model <id>        Model id, e.g. openai/gpt-4.1-mini on OpenRouter
  --base-url <url>    Server URL for custom or non-default local servers
  --api-key <key>     Otherwise read from OPENROUTER_API_KEY, OPENAI_API_KEY or ANTHROPIC_API_KEY

eval options:
  --cases <path>      JSONL file or folder of JSONL files (default: eval/cases)
  --subset <n>        Only the first cases adding up to at least n claims
  --out <file>        Write the full report and every outcome as JSON
  --markdown <file>   Write the results table as Markdown
  --min-macro-f1 <x>  Exit with code 1 if macro-F1 is below x (for CI)

label options:
  --answer <file>     Text file with the answer
  --source <file>     Text file with a source; repeat for several sources

  --version           Print the version

A .env file in the current folder is read if present.`;

async function main(argv: string[]): Promise<number> {
  if (existsSync(".env") && typeof process.loadEnvFile === "function") process.loadEnvFile(".env");

  const [command, ...rest] = argv;
  if (command === "--version" || command === "-v") {
    const pkg = createRequire(import.meta.url)("../package.json") as { version: string };
    console.log(pkg.version);
    return 0;
  }
  if (!command || command === "--help" || command === "-h" || command === "help") {
    console.log(HELP);
    return 0;
  }

  const { values } = parseArgs({
    args: rest,
    options: {
      provider: { type: "string", default: "openrouter" },
      model: { type: "string" },
      "base-url": { type: "string" },
      "api-key": { type: "string" },
      cases: { type: "string", default: "eval/cases" },
      subset: { type: "string" },
      out: { type: "string" },
      markdown: { type: "string" },
      "min-macro-f1": { type: "string" },
      answer: { type: "string" },
      source: { type: "string", multiple: true },
    },
    allowPositionals: false,
  });

  if (!values.model) {
    console.error("Missing --model. Run `wherefrom --help` for usage.");
    return 2;
  }
  const model = createModel({
    provider: values.provider as Provider,
    model: values.model,
    ...(values["base-url"] ? { baseURL: values["base-url"] } : {}),
    ...(values["api-key"] ? { apiKey: values["api-key"] } : {}),
  });

  if (command === "label") {
    if (!values.answer || !values.source?.length) {
      console.error("label needs --answer <file> and at least one --source <file>.");
      return 2;
    }
    const answer = readFileSync(values.answer, "utf8");
    const sources = values.source.map((file) => ({
      id: basename(file),
      title: basename(file),
      text: readFileSync(file, "utf8"),
    }));
    const result = await labelAnswer({ answer, sources, model });
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }

  if (command !== "eval") {
    console.error(`Unknown command "${command}". Run \`wherefrom --help\`.`);
    return 2;
  }

  const min = values["min-macro-f1"];
  if (min !== undefined && !(Number(min) >= 0 && Number(min) <= 1)) {
    console.error("--min-macro-f1 needs a number between 0 and 1.");
    return 2;
  }

  let cases = loadCases(values.cases);
  if (values.subset) {
    const claims = Number(values.subset);
    if (!Number.isInteger(claims) || claims < 1) {
      console.error("--subset needs a whole number of claims, e.g. --subset 40.");
      return 2;
    }
    cases = subset(cases, claims);
  }
  if (cases.length === 0) {
    console.error(`No cases found in ${values.cases}.`);
    return 2;
  }

  const outcomes: ClaimOutcome[] = [];
  const results: Record<string, ProvenanceResult> = {};
  for (const [i, testCase] of cases.entries()) {
    process.stderr.write(`[${i + 1}/${cases.length}] ${testCase.id} … `);
    const started = Date.now();
    const result = await labelAnswer({
      answer: testCase.answer,
      sources: testCase.sources,
      model,
      options: { language: testCase.language ?? "auto" },
    });
    results[testCase.id] = result;
    const caseOutcomes = matchCase(testCase, result);
    outcomes.push(...caseOutcomes);
    const right = caseOutcomes.filter((o) => o.gold === o.predicted).length;
    process.stderr.write(`${right}/${caseOutcomes.length} right (${Date.now() - started} ms)\n`);
  }

  const report = score(model.name, cases, outcomes);
  report.run = {
    date: new Date().toISOString(),
    provider: values.provider,
    model: values.model,
    wherefrom: VERSION,
    prompt: PROMPT_VERSION,
  };
  const markdown = toMarkdown(report);
  console.log(`\n${markdown}\n`);

  if (values.out) {
    mkdirSync(dirname(values.out), { recursive: true });
    writeFileSync(values.out, `${JSON.stringify({ report, outcomes, results }, null, 2)}\n`);
  }
  if (values.markdown) {
    mkdirSync(dirname(values.markdown), { recursive: true });
    writeFileSync(values.markdown, `${markdown}\n`);
  }

  if (min !== undefined && report.macroF1 < Number(min)) {
    console.error(`Macro-F1 ${report.macroF1.toFixed(3)} is below the minimum of ${min}.`);
    return 1;
  }
  return 0;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  },
);
