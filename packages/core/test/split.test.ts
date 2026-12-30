import { describe, expect, it } from "vitest";
import { isCheckable, splitAnswer, splitSentences } from "../src/split";

const texts = (input: string, language?: "en" | "de") =>
  splitSentences(input, language ? { language } : {}).map((s) => s.text);

describe("splitSentences", () => {
  it("splits plain sentences", () => {
    expect(texts("The plant opened in 2019. It has 120 staff! Is it big? Not really.")).toEqual([
      "The plant opened in 2019.",
      "It has 120 staff!",
      "Is it big?",
      "Not really.",
    ]);
  });

  it("keeps offsets that point back into the original text", () => {
    const input = "  First sentence here.   Second one follows.\n\nThird after a break.  ";
    for (const segment of splitSentences(input)) {
      expect(input.slice(segment.start, segment.end)).toBe(segment.text);
    }
    expect(splitSentences(input)).toHaveLength(3);
  });

  it("does not split decimals, versions, URLs or emails", () => {
    expect(
      texts(
        "Growth was 3.5 percent in v2.1.4 according to example.com and info@example.org today.",
      ),
    ).toEqual([
      "Growth was 3.5 percent in v2.1.4 according to example.com and info@example.org today.",
    ]);
  });

  it("does not split English abbreviations and initials", () => {
    expect(
      texts(
        "Dr. Smith met J. R. Doe at Acme Inc. in March. They talked, e.g. about costs vs. benefits.",
      ),
    ).toEqual([
      "Dr. Smith met J. R. Doe at Acme Inc. in March.",
      "They talked, e.g. about costs vs. benefits.",
    ]);
  });

  it("keeps U.S. and similar dotted abbreviations inside the sentence", () => {
    expect(texts("U.S. officials said it was fine. Nothing else changed.")).toEqual([
      "U.S. officials said it was fine.",
      "Nothing else changed.",
    ]);
  });

  it("splits after etc. when a new sentence starts", () => {
    expect(texts("They sell apples, pears, etc. The shop opens at nine.")).toEqual([
      "They sell apples, pears, etc.",
      "The shop opens at nine.",
    ]);
  });

  it("keeps numbered references together", () => {
    expect(texts("See Fig. 3 and No. 12 for details. Done.")).toEqual([
      "See Fig. 3 and No. 12 for details.",
      "Done.",
    ]);
  });

  it("handles German abbreviations", () => {
    expect(
      texts(
        "Das Werk liegt z. B. in Bremen bzw. in der Nähe. Es kostete ca. 5 Mio. Euro, vgl. S. 12 des Berichts. Danach kam nichts.",
        "de",
      ),
    ).toEqual([
      "Das Werk liegt z. B. in Bremen bzw. in der Nähe.",
      "Es kostete ca. 5 Mio. Euro, vgl. S. 12 des Berichts.",
      "Danach kam nichts.",
    ]);
  });

  it("handles z.B. and d.h. written without spaces", () => {
    expect(
      texts("Viele Länder, z.B. Kroatien, d.h. vor allem Küstenregionen. Ende.", "de"),
    ).toEqual(["Viele Länder, z.B. Kroatien, d.h. vor allem Küstenregionen.", "Ende."]);
  });

  it("keeps German ordinal dates together", () => {
    expect(
      texts(
        "Das Werk wurde am 3. Mai 2019 eröffnet. Im 19. Jahrhundert stand dort eine Mühle.",
        "de",
      ),
    ).toEqual([
      "Das Werk wurde am 3. Mai 2019 eröffnet.",
      "Im 19. Jahrhundert stand dort eine Mühle.",
    ]);
  });

  it("still splits after a year at the end of a German sentence", () => {
    expect(texts("Das Werk öffnete 2019. Danach wuchs es schnell.", "de")).toEqual([
      "Das Werk öffnete 2019.",
      "Danach wuchs es schnell.",
    ]);
  });

  it("treats bullet and numbered list items as their own units", () => {
    const input = [
      "Key facts:",
      "- Opened in 2019",
      "- 120 staff",
      "1. First step is planning. Then building.",
      "2) Second step",
      "* Third bullet",
    ].join("\n");
    expect(texts(input)).toEqual([
      "Key facts:",
      "Opened in 2019",
      "120 staff",
      "First step is planning.",
      "Then building.",
      "Second step",
      "Third bullet",
    ]);
  });

  it("excludes list markers from the segment offsets", () => {
    const input = "Intro.\n- Opened in 2019\n  1. Nested item";
    const segments = splitSentences(input);
    expect(segments.map((s) => s.text)).toEqual(["Intro.", "Opened in 2019", "Nested item"]);
    for (const segment of segments) {
      expect(input.slice(segment.start, segment.end)).toBe(segment.text);
    }
  });

  it("joins soft-wrapped lines of one paragraph", () => {
    expect(texts("This sentence is wrapped\nacross two lines. And this is next.")).toEqual([
      "This sentence is wrapped\nacross two lines.",
      "And this is next.",
    ]);
  });

  it("separates paragraphs even without final punctuation", () => {
    expect(texts("A heading without a dot\n\nThe body starts here.")).toEqual([
      "A heading without a dot",
      "The body starts here.",
    ]);
  });

  it("strips markdown heading markers", () => {
    expect(texts("## Results\nRevenue grew 12 percent.")).toEqual([
      "Results",
      "Revenue grew 12 percent.",
    ]);
  });

  it("keeps closing quotes and brackets with their sentence", () => {
    expect(texts('He said "it works." Then he left. (That was all.) Fine.')).toEqual([
      'He said "it works."',
      "Then he left.",
      "(That was all.)",
      "Fine.",
    ]);
  });

  it("handles ellipses and repeated punctuation", () => {
    expect(texts("Wait... then it worked. Really?! Yes.")).toEqual([
      "Wait... then it worked.",
      "Really?!",
      "Yes.",
    ]);
  });

  it("returns nothing for empty or whitespace-only text", () => {
    expect(splitSentences("")).toEqual([]);
    expect(splitSentences("   \n\n  ")).toEqual([]);
  });
});

describe("isCheckable", () => {
  it("marks questions, lead-ins and pleasantries as not checkable", () => {
    expect(isCheckable("Is the plant big?")).toBe(false);
    expect(isCheckable("Here is what I found:")).toBe(false);
    expect(isCheckable("Here is a short overview.")).toBe(false);
    expect(isCheckable("I hope this helps!")).toBe(false);
    expect(isCheckable("Hier ist eine kurze Übersicht.")).toBe(false);
    expect(isCheckable("Results")).toBe(false);
  });

  it("keeps statements, short numeric facts and summaries checkable", () => {
    expect(isCheckable("The plant opened in 2019.")).toBe(true);
    expect(isCheckable("120 staff")).toBe(true);
    expect(isCheckable("In short, the plant is a mid-sized site.")).toBe(true);
    expect(isCheckable("Here are 3 sites that opened in 2019.")).toBe(true);
  });
});

describe("splitAnswer", () => {
  it("gives every claim a stable id and a checkable flag", () => {
    const claims = splitAnswer(
      "Here is a short overview. The plant opened in 2019. Any questions?",
    );
    expect(claims.map(({ id, checkable }) => ({ id, checkable }))).toEqual([
      { id: "c0", checkable: false },
      { id: "c1", checkable: true },
      { id: "c2", checkable: false },
    ]);
  });
});

describe("isCheckable, German sign-offs", () => {
  it("treats sign-offs as nothing to check", () => {
    expect(isCheckable("Viel Spaß beim Entdecken!")).toBe(false);
  });
});

describe("Markdown answers", () => {
  const answer = `## Pricing overview

Our plan costs **€49 per month**. It includes:

- Unlimited users
- 10 GB storage
- Extras

| Plan | Price |
| --- | ---: |
| Basic | €19 |
| Pro | €49 |

\`\`\`js
const x = fetch("/api"); // call the API.
\`\`\`

### Revenue up 12% in 2024
That's all.`;
  const claims = splitAnswer(answer);

  it("labels table rows and short list items, and skips headings, headers and code", () => {
    expect(claims.filter((c) => c.checkable).map((c) => c.text)).toEqual([
      "Our plan costs **€49 per month**.",
      "Unlimited users",
      "10 GB storage",
      "| Basic | €19 |",
      "| Pro | €49 |",
      "Revenue up 12% in 2024",
    ]);
    expect(claims.filter((c) => c.text.includes("fetch"))).toHaveLength(1);
  });

  it("keeps offsets pointing into the answer", () => {
    for (const c of claims) expect(answer.slice(c.start, c.end)).toBe(c.text);
  });

  it("copes with a table without outer pipes and an unclosed code block, as while streaming", () => {
    expect(splitAnswer("Plan | Price\n--- | ---\nBasic | €19").map((c) => c.checkable)).toEqual([
      false,
      true,
    ]);
    expect(splitAnswer("It works like this.\n```js\nlet a = 1;").map((c) => c.checkable)).toEqual([
      true,
      false,
    ]);
    expect(splitAnswer("Use a | b here.\nIt is fine.")).toHaveLength(2);
  });
});
