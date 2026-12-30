import { describe, expect, it } from "vitest";
import { chunkSource, chunkSources } from "../src/chunk";

describe("chunkSource", () => {
  const text =
    "One is first. Two is second. Three is third. Four is fourth.\n\nA new paragraph starts. It goes on.";

  it("groups up to three sentences and never crosses a blank line", () => {
    const passages = chunkSource({ id: "doc", text });
    expect(passages.map((p) => p.text)).toEqual([
      "One is first. Two is second. Three is third.",
      "Four is fourth.",
      "A new paragraph starts. It goes on.",
    ]);
  });

  it("numbers passage ids per source and keeps offsets into the source", () => {
    const passages = chunkSource({ id: "doc", text });
    expect(passages.map((p) => p.id)).toEqual(["doc#p0", "doc#p1", "doc#p2"]);
    for (const passage of passages) {
      expect(passage.sourceId).toBe("doc");
      expect(text.slice(passage.start, passage.end)).toBe(passage.text);
    }
  });

  it("starts a new passage when the character limit is reached", () => {
    const long = `${"word ".repeat(60).trim()}. Short one. Another short one.`;
    const passages = chunkSource({ id: "d", text: long }, { maxChars: 200 });
    expect(passages).toHaveLength(2);
    expect(passages[1]?.text).toBe("Short one. Another short one.");
  });

  it("returns no passages for an empty source", () => {
    expect(chunkSource({ id: "empty", text: "" })).toEqual([]);
  });
});

describe("chunkSources", () => {
  it("rejects duplicate and empty source ids", () => {
    expect(() =>
      chunkSources([
        { id: "a", text: "One." },
        { id: "a", text: "Two." },
      ]),
    ).toThrow(/share the id "a"/);
    expect(() => chunkSources([{ id: "", text: "One." }])).toThrow(/non-empty string id/);
  });

  it("chunks every source in order", () => {
    const passages = chunkSources([
      { id: "a", text: "Alpha fact." },
      { id: "b", text: "Beta fact." },
    ]);
    expect(passages.map((p) => p.id)).toEqual(["a#p0", "b#p0"]);
  });
});

it("cuts code in a source into lines, so it doesn't become one oversized passage", () => {
  const code = Array.from({ length: 60 }, (_, i) => `const value${i} = compute(${i});`).join("\n");
  const text = `Intro.\n\n\`\`\`js\n${code}\n\`\`\``;
  const passages = chunkSource({ id: "docs", text });
  expect(Math.max(...passages.map((p) => p.text.length))).toBeLessThan(400);
  for (const p of passages) expect(text.slice(p.start, p.end)).toBe(p.text);
});
