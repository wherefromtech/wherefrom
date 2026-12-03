import { describe, expect, it } from "vitest";
import { type ProvenanceResult, parseProvenanceResult, toRuns } from "../src/index";

const result: ProvenanceResult = {
  answer: "Hi. The plant opened in 2019. It is big.",
  claims: [
    { id: "c0", start: 0, end: 3, text: "Hi.", label: "none", evidence: [], confidence: 1 },
    {
      id: "c1",
      start: 4,
      end: 29,
      text: "The plant opened in 2019.",
      label: "sourced",
      evidence: [{ sourceId: "r", passageId: "r#p0", quote: "opened in 2019" }],
      confidence: 0.9,
    },
    {
      id: "c2",
      start: 30,
      end: 40,
      text: "It is big.",
      label: "interpreted",
      evidence: [],
      confidence: 0.6,
    },
  ],
  summary: { sourced: 1, interpreted: 1, reasoning: 0, none: 1 },
  model: "fake",
  version: "0.1.0",
};

describe("parseProvenanceResult", () => {
  it("accepts a valid result, as an object or a JSON string", () => {
    expect(parseProvenanceResult(result)).toBe(result);
    expect(parseProvenanceResult(JSON.stringify(result)).claims).toHaveLength(3);
  });

  it("rejects results with bad labels or offsets", () => {
    expect(() =>
      parseProvenanceResult({ ...result, claims: [{ ...result.claims[0], label: "x" }] }),
    ).toThrow(/unknown label/);
    expect(() =>
      parseProvenanceResult({ ...result, claims: [{ ...result.claims[0], end: 999 }] }),
    ).toThrow(/outside the answer/);
    expect(() => parseProvenanceResult(null)).toThrow(/not an object/);
  });
});

describe("toRuns", () => {
  it("rebuilds the whole answer from labelled runs and the text between them", () => {
    const runs = toRuns(result);
    expect(runs.map((r) => r.text).join("")).toBe(result.answer);
    expect(runs.map((r) => r.kind)).toEqual(["claim", "text", "claim", "text", "claim"]);
  });
});
