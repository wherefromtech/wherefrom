#!/usr/bin/env node
// Runs the published eval several times for one model and saves each run to eval/results/.
//
//   node eval/run.mjs --provider openrouter --model <model-id> --name <short-name>
//   node eval/run.mjs --provider ollama --model <model-name> --name <short-name> --runs 2
//
// Any other flag (--base-url, --api-key, --subset) is passed through to `wherefrom eval`.
// Keys come from your .env file or environment, never from this script.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = fileURLToPath(new URL("..", import.meta.url));
const { values } = parseArgs({
  options: {
    provider: { type: "string", default: "openrouter" },
    model: { type: "string" },
    name: { type: "string" },
    runs: { type: "string", default: "2" },
    "base-url": { type: "string" },
    "api-key": { type: "string" },
    subset: { type: "string" },
  },
});

if (!values.model || !values.name || !/^[a-z0-9-]+$/.test(values.name)) {
  console.error(
    "Usage: node eval/run.mjs --provider <provider> --model <model-id> --name <short-name> [--runs 2]",
  );
  console.error("The name is used in file names: lowercase letters, digits and dashes only.");
  process.exit(2);
}

const cli = join(root, "packages/cli/dist/cli.js");
if (!existsSync(cli)) {
  console.error("Build first: pnpm build");
  process.exit(2);
}

const checked = JSON.parse(readFileSync(join(root, "eval/checked.json"), "utf8"));
if (checked.length < 12) {
  console.warn(
    `Note: ${12 - checked.length} of 12 cases haven't been confirmed by a person yet (pnpm review).`,
  );
  console.warn("Fine for a trial run; confirm them all before publishing results.\n");
}

const runs = Number(values.runs);
const passThrough = ["base-url", "api-key", "subset"].flatMap((flag) =>
  values[flag] ? [`--${flag}`, values[flag]] : [],
);

for (let run = 1; run <= runs; run++) {
  const out = join(root, "eval/results", `${values.name}-run${run}`);
  console.log(`\nRun ${run} of ${runs}: ${values.provider} ${values.model}`);
  const result = spawnSync(
    process.execPath,
    [
      cli,
      "eval",
      "--provider",
      values.provider,
      "--model",
      values.model,
      "--cases",
      join(root, "eval/cases"),
      "--out",
      `${out}.json`,
      "--markdown",
      `${out}.md`,
      ...passThrough,
    ],
    { stdio: "inherit", cwd: root },
  );
  if (result.status !== 0) {
    console.error(`Run ${run} failed. Results so far are in eval/results/.`);
    process.exit(result.status ?? 1);
  }
}

console.log(`\nDone. Rebuild the site to see the results: pnpm build:site`);
