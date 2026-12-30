import { describe, expect, it } from "vitest";
import { numberReadings } from "../src/numbers";
import {
  locateQuote,
  locateQuoteRange,
  missingNumbers,
  parseJudgements,
  quoteContext,
  safeJson,
} from "../src/validate";

describe("locateQuote", () => {
  const passage = "The plant opened in 2019 with 120 staff.\nIt makes “oat drinks” – mostly.";

  it("finds exact quotes and returns the passage's own characters", () => {
    expect(locateQuote(passage, "opened in 2019")).toBe("opened in 2019");
  });

  it("tolerates case, whitespace, curly quotes and dashes", () => {
    expect(locateQuote(passage, "THE PLANT  opened")).toBe("The plant opened");
    expect(locateQuote(passage, "120 staff. It makes")).toBe("120 staff.\nIt makes");
    expect(locateQuote(passage, '"oat drinks" - mostly')).toBe("“oat drinks” – mostly");
  });

  it("rejects quotes that aren't in the passage, and trivially short ones", () => {
    expect(locateQuote(passage, "opened in 2018")).toBeUndefined();
    expect(locateQuote(passage, "in")).toBeUndefined();
  });
});

describe("numbers", () => {
  it("reads English and German number formats", () => {
    expect(numberReadings("1,000")).toContain("1000");
    expect(numberReadings("1.000")).toContain("1000");
    expect(numberReadings("3,5")).toContain("3.5");
    expect(numberReadings("12.500,75")).toContain("12500.75");
    expect(numberReadings("3.5")).not.toContain("35");
  });

  it("lists numbers in the claim that no passage contains", () => {
    expect(
      missingNumbers("Opened in 2019 with 150 staff.", ["opened in 2019 with 120 staff"]),
    ).toEqual(["150"]);
    expect(missingNumbers("Revenue was 1,000 euros.", ["Umsatz: 1.000 Euro"])).toEqual([]);
    expect(missingNumbers("Growth was 3,5 percent.", ["growth of 3.5%"])).toEqual([]);
  });
});

describe("parseJudgements", () => {
  it("drops malformed entries and fills defaults", () => {
    expect(
      parseJudgements({
        claims: [
          { id: "c1", label: "sourced", evidence: [{ passageId: "p", quote: "q" }, { bad: 1 }] },
          { label: "sourced" },
          { id: "c2", label: "unknown-label", confidence: "high" },
        ],
      }),
    ).toEqual([
      {
        id: "c1",
        label: "sourced",
        evidence: [{ passageId: "p", quote: "q" }],
        conflict: false,
        rationale: "",
        confidence: 0.5,
      },
      {
        id: "c2",
        label: "reasoning",
        evidence: [],
        conflict: false,
        rationale: "",
        confidence: 0.5,
      },
    ]);
  });

  it("accepts JSON strings, including fenced ones", () => {
    expect(parseJudgements('```json\n{"claims":[{"id":"c1","label":"none"}]}\n```')).toHaveLength(
      1,
    );
    expect(safeJson('Sure! {"a": 1} Done.')).toEqual({ a: 1 });
    expect(safeJson("nope")).toBeUndefined();
    expect(safeJson('<think>maybe {"x": 2}</think>{"a": 1}')).toEqual({ a: 1 });
  });
});

describe("quoteContext", () => {
  const passage =
    "Lübeck was founded in 1143. It became the leading city of the league. Trade grew.";

  it("returns the rest of the sentence around the quote", () => {
    const range = locateQuoteRange(passage, "the leading city") as { start: number; end: number };
    expect(quoteContext(passage, range)).toEqual({
      before: "It became ",
      after: " of the league.",
    });
  });

  it("is empty on a side where the quote reaches the sentence edge", () => {
    const range = locateQuoteRange(passage, "Lübeck was founded in 1143.") as {
      start: number;
      end: number;
    };
    expect(quoteContext(passage, range)).toEqual({ before: "", after: "" });
  });

  it("shortens very long context with an ellipsis", () => {
    const long = `${"word ".repeat(80)}target here ${"tail ".repeat(80)}end.`;
    const range = locateQuoteRange(long, "target here") as { start: number; end: number };
    const context = quoteContext(long, range);
    expect(context.before.startsWith("…")).toBe(true);
    expect(context.after.endsWith("…")).toBe(true);
    expect(context.before.length).toBeLessThanOrEqual(162);
  });
});
