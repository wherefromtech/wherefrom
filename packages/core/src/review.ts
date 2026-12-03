import type { Claim, Label, ProvenanceResult, Review, Source } from "./types";

const VERDICTS = new Set<Review["verdict"]>(["confirmed", "rejected", "corrected"]);
const LABELS = new Set<Label>(["sourced", "interpreted", "reasoning", "none"]);

/** What's wrong with a review, or undefined when it's fine. */
export function reviewProblem(review: unknown, result?: ProvenanceResult): string | undefined {
  if (typeof review !== "object" || review === null) return "not an object";
  const r = review as Partial<Review>;
  if (typeof r.claimId !== "string" || !r.claimId) return "claimId must be a string";
  if (!VERDICTS.has(r.verdict as Review["verdict"])) {
    return "verdict must be confirmed, rejected or corrected";
  }
  if (r.verdict === "corrected" && !LABELS.has(r.label as Label)) {
    return "a corrected review needs the right label";
  }
  if (typeof r.reviewer?.id !== "string" || !r.reviewer.id) return "reviewer.id must be a string";
  if (typeof r.at !== "string" || Number.isNaN(Date.parse(r.at))) return "at must be an ISO date";
  if (result && !result.claims.some((c) => c.id === r.claimId)) {
    return `no sentence with id "${r.claimId}" in this result`;
  }
  return undefined;
}

/**
 * Returns a copy of the result with the review added. Each reviewer has one review per
 * sentence: a newer review by the same reviewer replaces their older one.
 */
export function addReview(result: ProvenanceResult, review: Review): ProvenanceResult {
  const problem = reviewProblem(review, result);
  if (problem) throw new Error(`Wherefrom: not a valid review (${problem}).`);
  const others = (result.reviews ?? []).filter(
    (r) => !(r.claimId === review.claimId && r.reviewer.id === review.reviewer.id),
  );
  return { ...result, reviews: [...others, review] };
}

/** The most recent review of a sentence, if it has one. */
export function latestReview(result: ProvenanceResult, claimId: string): Review | undefined {
  let latest: Review | undefined;
  for (const review of result.reviews ?? []) {
    if (review.claimId !== claimId) continue;
    if (!latest || Date.parse(review.at) >= Date.parse(latest.at)) latest = review;
  }
  return latest;
}

/**
 * The label a sentence should be counted and shown with once reviewed: the corrected label
 * when an expert changed it, otherwise the model's label.
 */
export function reviewedLabel(claim: Claim, review: Review | undefined): Label {
  return review?.verdict === "corrected" && review.label ? review.label : claim.label;
}

/** A test case in the format `wherefrom eval` reads, built from reviewed sentences. */
export type ReviewCase = {
  id: string;
  checked: true;
  answer: string;
  sources: Source[];
  gold: { text: string; label: Label; sources: string[] }[];
};

/**
 * Turns the confirmed and corrected sentences of a result into a test case, so expert
 * reviews measure how well Wherefrom labels your own documents:
 * `wherefrom eval --cases reviews.jsonl`. Rejected sentences are left out, since the right
 * label isn't known. Returns undefined when no sentence qualifies.
 */
export function reviewsToCase(
  result: ProvenanceResult,
  sources: Source[],
  id: string,
): ReviewCase | undefined {
  const gold: ReviewCase["gold"] = [];
  for (const claim of result.claims) {
    const review = latestReview(result, claim.id);
    if (!review || review.verdict === "rejected") continue;
    const label = reviewedLabel(claim, review);
    const cited = [...new Set(claim.evidence.map((e) => e.sourceId))];
    const keepsEvidence = label === "sourced" || label === "interpreted";
    gold.push({ text: claim.text, label, sources: keepsEvidence ? cited : [] });
  }
  if (gold.length === 0) return undefined;
  return { id, checked: true, answer: result.answer, sources, gold };
}

/**
 * Confirmed sentences, from one result or many, as sources an app can keep in its own
 * "verified" collection and pass to `labelAnswer` next time, so a later answer that repeats them is labelled sourced with
 * the expert's confirmation as its evidence. Corrected sentences count only when corrected
 * to `sourced`.
 *
 * The source text is the sentence plus the reviewer's note. Its title names who confirmed
 * it and when, so the evidence card shows that instead of a document title.
 */
export function verifiedSources(results: ProvenanceResult | ProvenanceResult[]): Source[] {
  const out = new Map<string, Source>();
  for (const result of Array.isArray(results) ? results : [results]) {
    for (const source of verifiedFrom(result)) out.set(source.id, source);
  }
  return [...out.values()];
}

function verifiedFrom(result: ProvenanceResult): Source[] {
  const out: Source[] = [];
  for (const claim of result.claims) {
    const review = latestReview(result, claim.id);
    if (!review) continue;
    const verified =
      review.verdict === "confirmed" ||
      (review.verdict === "corrected" && review.label === "sourced");
    if (!verified || claim.label === "none") continue;
    const who = review.reviewer.name ?? review.reviewer.id;
    out.push({
      // Derived from the sentence and reviewer, so the same confirmation found in several
      // results collapses into one source instead of tripping the duplicate-id check.
      id: `verified:${hash(`${review.reviewer.id}\n${claim.text}`)}`,
      title: `Confirmed by ${who}, ${review.at.slice(0, 10)}`,
      text: review.note ? `${claim.text} ${review.note}` : claim.text,
    });
  }
  return out;
}

/** FNV-1a, 32 bit, as hex: short, stable ids without a crypto dependency. */
function hash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, "0");
}
