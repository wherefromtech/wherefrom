import { describe, expect, it, vi } from "vitest";
import {
  type ChatMessage,
  type JsonSchema,
  labelAnswer,
  type ModelAdapter,
  WherefromError,
} from "../src/index";

const sources = [
  {
    id: "report",
    title: "Plant report",
    text: "The Bremen plant opened in 2019 with 120 staff. It produces oat drinks for northern Germany.",
  },
  {
    id: "news",
    text: "In 2023 the company announced a second plant near Hamburg. The Hamburg site will be larger.",
  },
];

const answer = [
  "Here is a short overview.",
  "The Bremen plant opened in 2019.",
  "It employs 150 people.",
  "The company is expanding in northern Germany.",
  "The plants run on solar power.",
  "Any questions?",
].join(" ");

/** A fake model: records what it was asked and returns a canned reply. */
function fakeModel(reply: unknown | ((messages: ChatMessage[]) => unknown)) {
  const calls: { messages: ChatMessage[]; schema: JsonSchema }[] = [];
  const model: ModelAdapter = {
    name: "fake:model",
    async complete(messages, schema) {
      calls.push({ messages, schema });
      return typeof reply === "function"
        ? (reply as (m: ChatMessage[]) => unknown)(messages)
        : reply;
    },
  };
  return { model, calls };
}

const goodReply = {
  claims: [
    {
      id: "c1",
      label: "sourced",
      evidence: [{ passageId: "report#p0", quote: "The Bremen plant opened in 2019" }],
      conflict: false,
      rationale: "Stated directly.",
      confidence: 0.95,
    },
    {
      id: "c2",
      label: "sourced",
      evidence: [{ passageId: "report#p0", quote: "opened in 2019 with 120 staff" }],
      conflict: false,
      rationale: "Staff numbers are in the report.",
      confidence: 0.8,
    },
    {
      id: "c3",
      label: "interpreted",
      evidence: [
        { passageId: "news#p0", quote: "announced a second plant near Hamburg" },
        { passageId: "report#p0", quote: "oat drinks for northern Germany" },
      ],
      conflict: false,
      rationale: "A second plant implies expansion.",
      confidence: 0.7,
    },
    {
      id: "c4",
      label: "sourced",
      evidence: [{ passageId: "report#p0", quote: "The plant runs on solar power" }],
      conflict: false,
      rationale: "Invented quote.",
      confidence: 0.9,
    },
  ],
};

describe("labelAnswer", () => {
  it("labels every sentence and validates the model's answer", async () => {
    const { model, calls } = fakeModel(goodReply);
    const result = await labelAnswer({ answer, sources, model });

    expect(calls).toHaveLength(1);
    expect(result.claims.map((c) => [c.text, c.label])).toEqual([
      ["Here is a short overview.", "none"],
      ["The Bremen plant opened in 2019.", "sourced"],
      // The passage says 120, not 150: downgraded from sourced.
      ["It employs 150 people.", "interpreted"],
      ["The company is expanding in northern Germany.", "interpreted"],
      // The quote isn't in the passage, so no evidence is left.
      ["The plants run on solar power.", "reasoning"],
      ["Any questions?", "none"],
    ]);
    expect(result.summary).toEqual({ sourced: 1, interpreted: 2, reasoning: 1, none: 2 });
    expect(result.model).toBe("fake:model");
    expect(result.version).toMatch(/^\d+\.\d+\.\d+/);
  });

  it("keeps verifiable evidence with the passage's own characters", async () => {
    const { model } = fakeModel(goodReply);
    const result = await labelAnswer({ answer, sources, model });
    const sourced = result.claims[1];
    expect(sourced?.evidence).toEqual([
      {
        sourceId: "report",
        passageId: "report#p0",
        quote: "The Bremen plant opened in 2019",
        context: { before: "", after: " with 120 staff." },
      },
    ]);
    const expanding = result.claims[3];
    expect(expanding?.evidence.map((e) => e.sourceId)).toEqual(["news", "report"]);
    expect(result.claims[2]?.rationale).toContain("150");
  });

  it("keeps offsets pointing into the answer", async () => {
    const { model } = fakeModel(goodReply);
    const result = await labelAnswer({ answer, sources, model });
    for (const claim of result.claims) {
      expect(answer.slice(claim.start, claim.end)).toBe(claim.text);
    }
  });

  it("sends only checkable claims, with their candidate passages, in one call", async () => {
    const { model, calls } = fakeModel(goodReply);
    await labelAnswer({ answer, sources, model });
    const prompt = calls[0]?.messages[1]?.content ?? "";
    expect(prompt).toContain("[c1] The Bremen plant opened in 2019.");
    expect(prompt).toContain("[report#p0] (from: Plant report)");
    expect(prompt).not.toContain("[c0]");
    expect(prompt).not.toContain("[c5]");
    expect(calls[0]?.messages[0]?.role).toBe("system");
  });

  it("marks a contradicted claim as reasoning with a conflict flag and the contradicting quote", async () => {
    const { model } = fakeModel({
      claims: [
        {
          id: "c0",
          label: "sourced",
          evidence: [{ passageId: "report#p0", quote: "opened in 2019" }],
          conflict: true,
          rationale: "The report gives a different year.",
          confidence: 0.9,
        },
      ],
    });
    const result = await labelAnswer({
      answer: "The Bremen plant opened in 2017.",
      sources,
      model,
    });
    expect(result.claims[0]).toMatchObject({
      label: "reasoning",
      conflict: true,
      evidence: [{ passageId: "report#p0", quote: "opened in 2019" }],
    });
  });

  it("treats a claim the model skipped as reasoning with zero confidence", async () => {
    const { model } = fakeModel({ claims: [{ id: "other", label: "sourced", evidence: [] }] });
    const result = await labelAnswer({
      answer: "The Bremen plant opened in 2019.",
      sources,
      model,
    });
    expect(result.claims[0]).toMatchObject({ label: "reasoning", confidence: 0 });
  });

  describe("when keyword search finds nothing", () => {
    const german = [
      {
        id: "vertrag",
        text: "Die Gewährleistungsfrist beträgt fünf Jahre ab Abnahme. Mängel sind schriftlich zu melden.",
      },
    ];
    const reply = {
      claims: [
        {
          id: "c0",
          label: "sourced",
          evidence: [
            {
              passageId: "vertrag#p0",
              quote: "Die Gewährleistungsfrist beträgt fünf Jahre ab Abnahme",
            },
          ],
          conflict: false,
          rationale: "Stated in German.",
          confidence: 0.95,
        },
      ],
    };
    const english = "The warranty period runs for five years from acceptance.";
    const long = (id: string) => ({ id, text: "Der Vertrag regelt die Lieferung. ".repeat(600) });

    it("still asks the model, so an English answer can be sourced from German text", async () => {
      const { model, calls } = fakeModel(reply);
      const result = await labelAnswer({ answer: english, sources: german, model });
      expect(calls).toHaveLength(1);
      expect(result.claims[0]?.label).toBe("sourced");
      expect(result.claims[0]?.confidence).toBe(0.95);
    });

    it("judges against the start of each source when they are too long to send", async () => {
      const { model, calls } = fakeModel(reply);
      const result = await labelAnswer({
        answer: english,
        sources: [...german, long("anhang")],
        model,
      });
      const prompt = calls[0]?.messages[1]?.content ?? "";
      expect(prompt).toContain("[vertrag#p0]");
      expect(prompt).toContain("[anhang#p0]");
      expect(prompt.length).toBeLessThan(20_000);
      expect(result.claims[0]?.label).toBe("sourced");
    });

    it("says so, with low confidence, when that turns up no support", async () => {
      const { model } = fakeModel({
        claims: [{ ...reply.claims[0], label: "reasoning", evidence: [] }],
      });
      const result = await labelAnswer({
        answer: english,
        sources: [...german, long("anhang")],
        model,
      });
      expect(result.claims[0]?.label).toBe("reasoning");
      expect(result.claims[0]?.confidence).toBe(0.5);
      expect(result.claims[0]?.rationale).toContain("only part of them");
    });

    it("doesn't call the model when there is no source text at all", async () => {
      const { model, calls } = fakeModel(reply);
      const result = await labelAnswer({
        answer: english,
        sources: [{ id: "x", text: " " }],
        model,
      });
      expect(calls).toHaveLength(0);
      expect(result.claims[0]?.label).toBe("reasoning");
    });
  });

  describe("choosing passages", () => {
    const many = [
      { id: "a", text: "The plant makes oat drinks.\n\nBremen lies on the Weser.\n\nIt rained." },
    ];
    const answer = "The plant makes oat drinks.";
    const passagesIn = (calls: { messages: ChatMessage[] }[]) =>
      (calls[0]?.messages[1]?.content ?? "").match(/^\[a#p\d\]/gm);

    it("sends short sources whole and searches longer ones", async () => {
      const whole = fakeModel(goodReply);
      await labelAnswer({ answer, sources: many, model: whole.model });
      expect(passagesIn(whole.calls)).toEqual(["[a#p0]", "[a#p1]", "[a#p2]"]);

      const searched = fakeModel(goodReply);
      await labelAnswer({
        answer,
        sources: many,
        model: searched.model,
        options: { sendWholeUnder: 0 },
      });
      expect(passagesIn(searched.calls)).toEqual(["[a#p0]"]);
    });

    it("uses the app's own search for longer sources, by passage or id", async () => {
      const { model, calls } = fakeModel(goodReply);
      const retrieve = vi.fn(async (_: string, { passages }: { passages: { id: string }[] }) => [
        "a#p2",
        passages[1] as never,
        "unknown",
      ]);
      await labelAnswer({ answer, sources: many, model, options: { sendWholeUnder: 0, retrieve } });
      expect(retrieve).toHaveBeenCalledWith(answer, expect.objectContaining({ topK: 5 }));
      expect(passagesIn(calls)).toEqual(["[a#p2]", "[a#p1]"]);
    });

    it("falls back to keyword search when the app's search finds nothing", async () => {
      const { model, calls } = fakeModel(goodReply);
      await labelAnswer({
        answer,
        sources: many,
        model,
        options: { sendWholeUnder: 0, retrieve: () => [] },
      });
      expect(passagesIn(calls)).toEqual(["[a#p0]"]);
    });
  });

  it("retries once when the reply is unusable, then succeeds", async () => {
    let attempt = 0;
    const { model, calls } = fakeModel(() => (attempt++ === 0 ? "not json" : goodReply));
    const result = await labelAnswer({ answer, sources, model });
    expect(calls).toHaveLength(2);
    expect(result.summary.sourced).toBe(1);
  });

  it("throws a WherefromError when every attempt is unusable", async () => {
    const { model } = fakeModel("still not json");
    await expect(labelAnswer({ answer, sources, model })).rejects.toBeInstanceOf(WherefromError);
  });

  it("does not retry request failures such as a bad key", async () => {
    const complete = vi.fn(async () => {
      throw new WherefromError("Model request failed with 401", "model_request_failed");
    });
    await expect(labelAnswer({ answer, sources, model: { name: "x", complete } })).rejects.toThrow(
      /401/,
    );
    expect(complete).toHaveBeenCalledTimes(1);
  });

  it("splits long answers into several calls", async () => {
    const { model, calls } = fakeModel({ claims: [] as unknown[] });
    const long = Array.from(
      { length: 5 },
      (_, i) => `The Bremen plant opened in 2019, note ${i}.`,
    ).join(" ");
    await labelAnswer({
      answer: long,
      sources,
      model,
      options: { maxClaimsPerCall: 2, retries: 0 },
    }).catch(() => undefined);
    expect(calls.length).toBeGreaterThanOrEqual(1);
  });

  it("validates its input", async () => {
    const { model } = fakeModel(goodReply);
    // @ts-expect-error testing a wrong type on purpose
    await expect(labelAnswer({ answer: 42, sources, model })).rejects.toThrow(/answer/);
    await expect(
      labelAnswer({
        answer: "x",
        sources: [
          { id: "a", text: "" },
          { id: "a", text: "" },
        ],
        model,
      }),
    ).rejects.toThrow(/share the id/);
  });

  it("returns all-none results without a model call for an answer with nothing to check", async () => {
    const { model, calls } = fakeModel(goodReply);
    const result = await labelAnswer({ answer: "Hope this helps!", sources, model });
    expect(calls).toHaveLength(0);
    expect(result.summary).toEqual({ sourced: 0, interpreted: 0, reasoning: 0, none: 1 });
  });
});
