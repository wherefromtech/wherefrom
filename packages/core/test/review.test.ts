import { describe, expect, it } from "vitest";
import {
  addReview,
  type Claim,
  labelAnswer,
  latestReview,
  type ModelAdapter,
  type ProvenanceResult,
  parseProvenanceResult,
  type Review,
  reviewedLabel,
  reviewsToCase,
  verifiedSources,
} from "../src";

const claim = (
  id: string,
  text: string,
  start: number,
  label: Claim["label"],
  sourceId?: string,
): Claim => ({
  id,
  start,
  end: start + text.length,
  text,
  label,
  evidence: sourceId ? [{ sourceId, passageId: `${sourceId}#p0`, quote: text.slice(0, 10) }] : [],
  confidence: 0.8,
});

const answer = "The plant opened in 2019. It runs on solar power.";
const result: ProvenanceResult = {
  answer,
  claims: [
    claim("c1", "The plant opened in 2019.", 0, "sourced", "plant"),
    claim("c2", "It runs on solar power.", 26, "reasoning"),
  ],
  summary: { sourced: 1, interpreted: 0, reasoning: 1, none: 0 },
  model: "test",
  version: "0.0.0",
};

const review = (patch: Partial<Review>): Review => ({
  claimId: "c1",
  verdict: "confirmed",
  reviewer: { id: "ana", name: "Ana" },
  at: "2026-12-03T09:00:00.000Z",
  ...patch,
});

describe("addReview", () => {
  it("adds a review without changing the original result", () => {
    const reviewed = addReview(result, review({}));
    expect(reviewed.reviews).toHaveLength(1);
    expect(result.reviews).toBeUndefined();
  });

  it("keeps one review per reviewer and sentence, the newest", () => {
    let reviewed = addReview(result, review({}));
    reviewed = addReview(reviewed, review({ verdict: "rejected", at: "2026-12-03T10:00:00.000Z" }));
    reviewed = addReview(reviewed, review({ reviewer: { id: "ben" } }));
    expect(reviewed.reviews).toHaveLength(2);
    expect(reviewed.reviews?.find((r) => r.reviewer.id === "ana")?.verdict).toBe("rejected");
  });

  it("refuses a review for a sentence that isn't in the result", () => {
    expect(() => addReview(result, review({ claimId: "c9" }))).toThrow(/no sentence with id "c9"/);
  });

  it("refuses a correction without the right label", () => {
    expect(() => addReview(result, review({ verdict: "corrected" }))).toThrow(
      /needs the right label/,
    );
  });
});

describe("latestReview and reviewedLabel", () => {
  it("picks the most recent review of a sentence across reviewers", () => {
    const reviewed = addReview(
      addReview(result, review({ at: "2026-12-01T09:00:00.000Z" })),
      review({ reviewer: { id: "ben" }, verdict: "corrected", label: "interpreted" }),
    );
    const latest = latestReview(reviewed, "c1");
    expect(latest?.reviewer.id).toBe("ben");
    expect(reviewedLabel(reviewed.claims[0] as Claim, latest)).toBe("interpreted");
  });

  it("keeps the model's label for confirmed, rejected and unreviewed sentences", () => {
    const c = result.claims[0] as Claim;
    expect(reviewedLabel(c, undefined)).toBe("sourced");
    expect(reviewedLabel(c, review({ verdict: "rejected" }))).toBe("sourced");
  });
});

describe("parseProvenanceResult with reviews", () => {
  it("accepts saved reviews", () => {
    const saved = JSON.stringify(addReview(result, review({})));
    expect(parseProvenanceResult(saved).reviews).toHaveLength(1);
  });

  it("names the broken review", () => {
    const broken = { ...result, reviews: [{ ...review({}), at: "yesterday" }] };
    expect(() => parseProvenanceResult(broken)).toThrow(/review 0: at must be an ISO date/);
  });
});

describe("reviewsToCase", () => {
  it("turns confirmed and corrected sentences into gold labels and skips rejected ones", () => {
    const reviewed = addReview(
      addReview(result, review({})),
      review({ claimId: "c2", verdict: "corrected", label: "none" }),
    );
    const testCase = reviewsToCase(
      reviewed,
      [{ id: "plant", text: "The plant opened in 2019." }],
      "r-1",
    );
    expect(testCase?.checked).toBe(true);
    expect(testCase?.gold).toEqual([
      { text: "The plant opened in 2019.", label: "sourced", sources: ["plant"] },
      { text: "It runs on solar power.", label: "none", sources: [] },
    ]);
    const rejectedOnly = addReview(result, review({ verdict: "rejected" }));
    expect(reviewsToCase(rejectedOnly, [], "r-2")).toBeUndefined();
  });
});

describe("verifiedSources", () => {
  it("turns confirmed sentences into sources named after the reviewer", () => {
    const reviewed = addReview(result, review({ note: "Checked against the operator's report." }));
    const [source] = verifiedSources(reviewed);
    expect(source?.title).toBe("Confirmed by Ana, 2026-12-03");
    expect(source?.text).toBe("The plant opened in 2019. Checked against the operator's report.");
    expect(source?.id).toMatch(/^verified:[0-9a-f]{8}$/);
  });

  it("collapses the same confirmation found in several results", () => {
    const reviewed = addReview(result, review({}));
    expect(verifiedSources([reviewed, reviewed])).toHaveLength(1);
  });

  it("lets a later answer that repeats a confirmed sentence count as sourced", async () => {
    const sources = verifiedSources(addReview(result, review({})));
    const id = sources[0]?.id as string;
    const model: ModelAdapter = {
      name: "stub",
      async complete() {
        return {
          claims: [
            {
              id: "c0",
              label: "sourced",
              evidence: [{ passageId: `${id}#p0`, quote: "The plant opened in 2019." }],
              rationale: "Confirmed by an expert.",
              confidence: 0.9,
            },
          ],
        };
      },
    };
    const next = await labelAnswer({ answer: "The plant opened in 2019.", sources, model });
    expect(next.claims[0]?.label).toBe("sourced");
    expect(next.claims[0]?.evidence[0]?.sourceId).toBe(id);
  });
});
