import { describe, expect, it } from "vitest";
import { germanNumber, readQuantities, unsupportedNumbers } from "../src/numbers";
import type { Label, Passage } from "../src/types";
import { missingNumbers, validateClaim } from "../src/validate";

const values = (text: string) =>
  readQuantities(text).numbers.map((n) => [n.token, ...n.values].join("="));

describe("reading numbers", () => {
  it("reads scales in English and German", () => {
    expect(values("1.2 million, 3 bn, €10k")).toEqual([
      "1.2 million=1200000",
      "3 bn=3000000000",
      "10k=10000",
    ]);
    expect(values("1,2 Mio. Euro und 4 Milliarden")).toEqual([
      "1,2 Mio.=1200000",
      "4 Milliarden=4000000000",
    ]);
    expect(values("2 Billionen Euro")).toEqual(["2 Billionen=2000000000000"]);
    expect(values("within 5 m of it")).toEqual(["5=5"]);
  });

  it("reads spelled-out English numbers", () => {
    expect(values("nine out of ten")).toEqual(["nine=9", "ten=10"]);
    expect(values("a hundred and twenty staff")).toEqual(["a hundred and twenty=120"]);
    expect(values("twenty-one towns, two and a half years")).toEqual([
      "twenty-one=21",
      "two and a half=2.5",
    ]);
    expect(values("three hundred thousand and four or five")).toEqual([
      "three hundred thousand and four=300004",
      "five=5",
    ]);
    expect(values("two million people")).toEqual(["two million=2000000"]);
    expect(values("bread and butter, and two")).toEqual(["two=2"]);
  });

  it("reads spelled-out German numbers", () => {
    expect(germanNumber("einundzwanzig")).toBe(21);
    expect(germanNumber("hundertzwanzig")).toBe(120);
    expect(germanNumber("zweitausenddreihundert")).toBe(2300);
    expect(germanNumber("zweieinhalb")).toBe(2.5);
    expect(germanNumber("anderthalb")).toBe(1.5);
    for (const word of ["Hund", "Hundertschaft", "Bundesrat", "und", "Tausendfüßler", "achten"]) {
      expect(germanNumber(word)).toBeUndefined();
    }
    expect(values("vier Tage, zwei Millionen Euro")).toEqual(["vier=4", "zwei Millionen=2000000"]);
  });

  it("doesn't read articles, pronouns or citation markers as numbers", () => {
    expect(
      values("One of the towns joined a league [1], see [2, 3] and [the docs](https://x.io/v2)."),
    ).toEqual([]);
    expect(values("Ein Verbund von einem der Orte")).toEqual([]);
  });

  it("reads dates in the common formats as the same day", () => {
    const day = { y: 2018, m: 5, d: 25 };
    for (const text of [
      "2018-05-25",
      "25.05.2018",
      "25 May 2018",
      "May 25, 2018",
      "25. Mai 2018",
      "the 25th of May 2018",
    ]) {
      expect(readQuantities(text).dates[0]?.options, text).toEqual([day]);
      expect(readQuantities(text).numbers, text).toEqual([]);
    }
    expect(readQuantities("05/06/2018").dates[0]?.options).toHaveLength(2);
    expect(readQuantities("You may 5 times").dates.length).toBeLessThan(2);
    expect(readQuantities("Version 2.4 and 1.2.3").dates).toEqual([]);
  });
});

/** Checks a claim the model called sourced against one passage and the quote it gave. */
function check(claim: string, passage: string, quote = passage, label: Label = "sourced") {
  const p: Passage = { id: "s#p0", sourceId: "s", start: 0, end: passage.length, text: passage };
  return validateClaim({
    claim: { id: "c0", start: 0, end: claim.length, text: claim },
    judgement: {
      id: "c0",
      label,
      evidence: [{ passageId: "s#p0", quote }],
      conflict: false,
      rationale: "",
      confidence: 0.95,
    },
    passages: new Map([[p.id, p]]),
  }).label;
}

describe("numbers that are right stay sourced", () => {
  it.each([
    ["Quoting took 4 days.", "Quoting used to take us four days."],
    ["9 out of 10 use it.", "Nine out of ten colleagues use it."],
    ["Es dauerte 21 Tage.", "Das hat einundzwanzig Tage gedauert."],
    ["Revenue was 1,200,000 euros.", "Revenue was 1.2 million euros."],
    ["Revenue was 1.2 million euros.", "Der Umsatz lag bei 1,2 Mio. Euro."],
    ["Revenue was 1.2 million euros.", "Revenue (million €): 1.2"],
    ["It applied from 2018-05-25.", "It has applied since 25 May 2018."],
    ["It applied from May 2018.", "It has applied since 25 May 2018."],
    ["Seit dem 25. Mai 2018 gilt sie.", "It has applied since 25 May 2018."],
    ["It costs €49 [1].", "The plan costs 49 euros a month."],
    [
      "Both plants run around the clock, and the two are linked.",
      "The plants run around the clock and are linked.",
    ],
  ])("%s ← %s", (claim, passage) => {
    expect(check(claim, passage)).toBe("sourced");
  });
});

describe("numbers that are wrong are weakened", () => {
  it.each([
    ["Quoting took five days.", "Quoting used to take us four days."],
    ["Quoting took 5 days.", "Quoting used to take us four days."],
    ["Revenue was 1.2 billion euros.", "Revenue was 1.2 million euros."],
    ["Der Umsatz lag bei 1,2 Mrd. Euro.", "Der Umsatz lag bei 1,2 Mio. Euro."],
    ["It applied from 25 June 2018.", "It has applied since 25 May 2018."],
    ["It applied from 2018-05-26.", "It has applied since 25 May 2018."],
    ["It was adopted in June.", "It was adopted on 25 May 2018."],
    ["It has a hundred and twenty staff.", "It has 90 staff."],
  ])("%s ← %s", (claim, passage) => {
    expect(check(claim, passage)).toBe("interpreted");
  });

  it("catches a year swapped with another one in the same sentence", () => {
    const passage =
      "The stone figure was set up in 1404 and replaced a wooden one that burned in 1366.";
    const quote = "The stone figure was set up in 1404";
    expect(check("The stone figure was set up in 1366.", passage, quote)).toBe("interpreted");
    expect(check("The stone figure was set up in 1404.", passage, quote)).toBe("sourced");
    expect(check("The wooden figure burned in 1366.", passage, "replaced a wooden one")).toBe(
      "sourced",
    );
  });
});

describe("missingNumbers and unsupportedNumbers", () => {
  it("name what doesn't match", () => {
    expect(
      missingNumbers("Four towns and 12 ships in 1350.", ["Four towns had 11 ships in 1350."]),
    ).toEqual(["12"]);
    expect(
      unsupportedNumbers("On 3 June it sold two million.", {
        quotes: "On 3 May it sold three million.",
        sentences: "On 3 May it sold three million.",
        passages: "On 3 May it sold three million.",
      }),
    ).toEqual(["3 June", "two million"]);
  });
});
