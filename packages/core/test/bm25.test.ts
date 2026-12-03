import { describe, expect, it } from "vitest";
import { Bm25Index } from "../src/bm25";
import { chunkSources } from "../src/chunk";
import { normalize, stem, tokenize } from "../src/tokenize";

describe("tokenize", () => {
  it("normalises case and diacritics, drops stopwords and keeps numbers whole", () => {
    // "Müller" → "muller" → stemmed to "mull"; the same happens to "Mueller" in a passage.
    expect(tokenize("The Müller plant opened in 2019 with 3.5 percent growth")).toEqual([
      "mull",
      "plant",
      "open",
      "2019",
      "3.5",
      "percent",
      "growth",
    ]);
  });

  it("maps ß to ss", () => {
    expect(normalize("Straße")).toBe("strasse");
  });

  it("stems English and German endings the same way for claims and passages", () => {
    expect(stem("opening")).toBe(stem("opened"));
    expect(stem("factories")).toBe("factory");
    expect(stem("eröffnungen".normalize("NFKD").replace(/\p{M}/gu, ""))).toBe(stem("eroffnung"));
  });
});

describe("Bm25Index", () => {
  const passages = chunkSources([
    {
      id: "plant",
      text: "The Bremen plant opened in 2019 with 120 staff. It produces oat drinks.",
    },
    {
      id: "finance",
      text: "Revenue grew 12 percent in 2023. Costs fell slightly.\n\nThe company plans a second plant.",
    },
    {
      id: "werk",
      text: "Das Werk in Bremen wurde 2019 eröffnet. Dort arbeiten 120 Menschen.",
    },
  ]);
  const index = new Bm25Index(passages);

  it("ranks the passage that states the claim first", () => {
    const [best] = index.search("When did the Bremen plant open?", 3);
    expect(best?.passage.id).toBe("plant#p0");
  });

  it("matches numbers", () => {
    const [best] = index.search("revenue up 12 percent", 3);
    expect(best?.passage.sourceId).toBe("finance");
  });

  it("finds German passages for German claims", () => {
    const [best] = index.search("Das Werk in Bremen hat 120 Menschen.", 3);
    expect(best?.passage.sourceId).toBe("werk");
  });

  it("leaves out passages that share no terms", () => {
    expect(index.search("quantum chromodynamics", 5)).toEqual([]);
  });

  it("respects topK and returns scores in descending order", () => {
    const results = index.search("plant 2019 Bremen", 2);
    expect(results).toHaveLength(2);
    expect((results[0]?.score ?? 0) >= (results[1]?.score ?? 0)).toBe(true);
  });

  it("is deterministic", () => {
    const a = index.search("plant 2019", 5).map((r) => r.passage.id);
    const b = new Bm25Index(passages).search("plant 2019", 5).map((r) => r.passage.id);
    expect(a).toEqual(b);
  });

  it("handles an empty index and an empty query", () => {
    expect(new Bm25Index([]).search("anything")).toEqual([]);
    expect(index.search("the of and")).toEqual([]);
  });
});
