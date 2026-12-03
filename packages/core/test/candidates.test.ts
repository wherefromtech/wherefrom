import { describe, expect, it } from "vitest";
import { findCandidates, VERSION } from "../src/index";

describe("findCandidates", () => {
  const sources = [
    {
      id: "report",
      title: "Plant report",
      text: "The Bremen plant opened in 2019 with 120 staff. It produces oat drinks for northern Germany.",
    },
    {
      id: "news",
      text: "In 2023 the company announced a second plant near Hamburg.",
    },
  ];
  const answer =
    "Here is a short overview. The Bremen plant opened in 2019. A second plant near Hamburg was announced in 2023. Want more detail?";

  it("splits the answer and finds passages only for checkable claims", () => {
    const results = findCandidates(answer, sources);
    expect(results.map((r) => r.claim.text)).toEqual([
      "Here is a short overview.",
      "The Bremen plant opened in 2019.",
      "A second plant near Hamburg was announced in 2023.",
      "Want more detail?",
    ]);
    expect(results[0]?.candidates).toEqual([]);
    expect(results[1]?.candidates[0]?.passage.sourceId).toBe("report");
    expect(results[2]?.candidates[0]?.passage.sourceId).toBe("news");
    expect(results[3]?.candidates).toEqual([]);
  });

  it("keeps claim offsets pointing into the answer", () => {
    for (const { claim } of findCandidates(answer, sources)) {
      expect(answer.slice(claim.start, claim.end)).toBe(claim.text);
    }
  });
});

describe("VERSION", () => {
  it("is a semver string", () => {
    expect(VERSION).toMatch(/^\d+\.\d+\.\d+/);
  });
});
