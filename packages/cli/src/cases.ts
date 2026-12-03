import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import type { EvalCase } from "./metrics";

/** Reads test cases from a JSONL file or every .jsonl file in a folder, in name order. */
export function loadCases(path: string): EvalCase[] {
  const files = statSync(path).isDirectory()
    ? readdirSync(path)
        .filter((name) => name.endsWith(".jsonl"))
        .sort()
        .map((name) => join(path, name))
    : [path];

  const cases: EvalCase[] = [];
  for (const file of files) {
    const lines = readFileSync(file, "utf8").split("\n");
    lines.forEach((line, index) => {
      if (!line.trim()) return;
      try {
        cases.push(JSON.parse(line) as EvalCase);
      } catch (error) {
        throw new Error(`${file}:${index + 1}: not valid JSON (${(error as Error).message})`);
      }
    });
  }
  return cases;
}

/** The first cases whose claims add up to at least `claims`, for a cheap check in CI. */
export function subset(cases: EvalCase[], claims: number): EvalCase[] {
  const picked: EvalCase[] = [];
  let total = 0;
  for (const c of cases) {
    if (total >= claims) break;
    picked.push(c);
    total += c.gold.length;
  }
  return picked;
}
