import type { ProvenanceResult } from "@wherefromtech/core";
import { describe, expect, it } from "vitest";
import { type EvalCase, matchCase, score, toMarkdown } from "../src/metrics";

const testCase: EvalCase = {
  id: "case-1",
  topic: "test",
  checked: true,
  answer: "A. B. C. D.",
  sources: [{ id: "s1", text: "x" }],
  gold: [
    { text: "Alpha is one.", label: "sourced", sources: ["s1"] },
    { text: "Beta is two.", label: "interpreted", sources: ["s1"] },
    { text: "Gamma is three.", label: "reasoning" },
    { text: "Hello there.", label: "none" },
  ],
};

const claim = (
  text: string,
  label: ProvenanceResult["claims"][number]["label"],
  sourceIds: string[] = [],
) => ({
  id: text,
  start: 0,
  end: 0,
  text,
  label,
  evidence: sourceIds.map((sourceId) => ({ sourceId, passageId: `${sourceId}#p0`, quote: "q" })),
  confidence: 1,
});

const result: ProvenanceResult = {
  answer: "",
  claims: [
    claim("Alpha is one.", "sourced", ["s1"]),
    claim("Beta is two.", "sourced", ["s1", "s2"]),
    claim("Gamma is three.", "reasoning"),
    claim("Hello there.", "none"),
  ],
  summary: { sourced: 2, interpreted: 0, reasoning: 1, none: 1 },
  model: "fake",
  version: "0.0.0",
};

describe("eval metrics", () => {
  const outcomes = matchCase(testCase, result);
  const report = score("fake", [testCase], outcomes);

  it("matches gold sentences to predictions by text", () => {
    expect(outcomes.map((o) => o.predicted)).toEqual(["sourced", "sourced", "reasoning", "none"]);
  });

  it("computes per-label precision, recall and F1", () => {
    const sourced = report.perLabel.find((s) => s.label === "sourced");
    expect(sourced).toMatchObject({ support: 1, precision: 0.5, recall: 1 });
    const interpreted = report.perLabel.find((s) => s.label === "interpreted");
    expect(interpreted).toMatchObject({ support: 1, precision: 0, recall: 0, f1: 0 });
    expect(report.accuracy).toBe(0.75);
  });

  it("averages F1 over the labels present in the gold set", () => {
    // sourced 0.667, interpreted 0, reasoning 1, none 1
    expect(report.macroF1).toBeCloseTo((2 / 3 + 0 + 1 + 1) / 4, 5);
  });

  it("measures citation precision against the gold sources", () => {
    // Cited: s1 (right), s1 (right), s2 (wrong) → 2 of 3
    expect(report.citationPrecision).toBeCloseTo(2 / 3, 5);
  });

  it("counts gold sentences the splitter didn't produce as misses", () => {
    const missing = matchCase(
      { ...testCase, gold: [{ text: "Not there.", label: "sourced" }] },
      result,
    );
    expect(missing[0]?.predicted).toBe("missing");
    expect(score("fake", [testCase], missing).unmatched).toBe(1);
  });

  it("renders a Markdown table", () => {
    const md = toMarkdown(report);
    expect(md).toContain("| Sourced | 1 | 50.0% | 100.0% | 0.67 |");
    expect(md).toContain("**Macro-F1:** 0.67");
  });
});
