import { describe, expect, it } from "vitest";
import { aiSdk, anthropic, openaiCompatible, WherefromError } from "../src/index";

type Captured = { url: string; init: RequestInit };

function fakeFetch(status: number, body: unknown) {
  const captured: Captured[] = [];
  const fetch = async (url: string, init: RequestInit) => {
    captured.push({ url, init });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  };
  return { fetch, captured };
}

const messages = [
  { role: "system" as const, content: "rules" },
  { role: "user" as const, content: "claims" },
];
const schema = { type: "object" };

describe("openaiCompatible", () => {
  it("posts a chat completion with a strict JSON schema and parses the reply", async () => {
    const { fetch, captured } = fakeFetch(200, {
      choices: [{ message: { content: '{"claims":[]}' } }],
    });
    const model = openaiCompatible({
      baseURL: "https://openrouter.ai/api/v1/",
      apiKey: "sk-test",
      model: "some/model",
      fetch,
    });
    expect(model.name).toBe("openai-compatible:some/model");
    expect(await model.complete(messages, schema)).toEqual({ claims: [] });

    const request = captured[0] as Captured;
    expect(request.url).toBe("https://openrouter.ai/api/v1/chat/completions");
    const headers = request.init.headers as Record<string, string>;
    expect(headers.authorization).toBe("Bearer sk-test");
    const body = JSON.parse(request.init.body as string);
    expect(body.response_format.type).toBe("json_schema");
    expect(body.response_format.json_schema.strict).toBe(true);
    expect(body.temperature).toBe(0);
  });

  it("works without a key for local servers and with json_object mode", async () => {
    const { fetch, captured } = fakeFetch(200, {
      choices: [{ message: { content: '```json\n{"claims":[]}\n```' } }],
    });
    const model = openaiCompatible({
      baseURL: "http://localhost:11434/v1",
      model: "llama",
      responseFormat: "json_object",
      fetch,
    });
    expect(await model.complete(messages, schema)).toEqual({ claims: [] });
    const headers = captured[0]?.init.headers as Record<string, string>;
    expect(headers.authorization).toBeUndefined();
    expect(JSON.parse(captured[0]?.init.body as string).response_format).toEqual({
      type: "json_object",
    });
  });

  it("sends no response_format in none mode and puts the schema in the system message", async () => {
    const { fetch, captured } = fakeFetch(200, {
      choices: [{ message: { content: '<think>Let me see.</think>\n{"claims":[]}' } }],
    });
    const model = openaiCompatible({
      baseURL: "http://localhost:1234/v1",
      model: "local",
      responseFormat: "none",
      fetch,
    });
    expect(await model.complete(messages, schema)).toEqual({ claims: [] });
    const body = JSON.parse(captured[0]?.init.body as string);
    expect(body.response_format).toBeUndefined();
    expect(body.messages).toHaveLength(2);
    expect(body.messages[0].content).toContain("rules");
    expect(body.messages[0].content).toContain(JSON.stringify(schema));
    expect(body.messages[1].content).toBe("claims");
  });

  it("leaves the messages alone in json_schema mode", async () => {
    const { fetch, captured } = fakeFetch(200, { choices: [{ message: { content: "{}" } }] });
    await openaiCompatible({ baseURL: "https://x", model: "m", fetch }).complete(messages, schema);
    expect(JSON.parse(captured[0]?.init.body as string).messages).toEqual(messages);
  });

  it("raises a WherefromError on HTTP errors and on non-JSON replies", async () => {
    const failing = openaiCompatible({
      baseURL: "https://x",
      model: "m",
      fetch: fakeFetch(401, "invalid key").fetch,
    });
    await expect(failing.complete(messages, schema)).rejects.toMatchObject({
      code: "model_request_failed",
    });

    const garbled = openaiCompatible({
      baseURL: "https://x",
      model: "m",
      fetch: fakeFetch(200, { choices: [{ message: { content: "no json here" } }] }).fetch,
    });
    await expect(garbled.complete(messages, schema)).rejects.toBeInstanceOf(WherefromError);
  });
});

describe("anthropic", () => {
  it("forces a tool call, moves system messages to the system field and returns the tool input", async () => {
    const { fetch, captured } = fakeFetch(200, {
      content: [{ type: "tool_use", name: "record_labels", input: { claims: [] } }],
    });
    const model = anthropic({ apiKey: "key", model: "model-id", fetch });
    expect(await model.complete(messages, schema)).toEqual({ claims: [] });

    const request = captured[0] as Captured;
    expect(request.url).toBe("https://api.anthropic.com/v1/messages");
    const body = JSON.parse(request.init.body as string);
    expect(body.system).toBe("rules");
    expect(body.messages).toEqual([{ role: "user", content: "claims" }]);
    expect(body.tool_choice).toEqual({ type: "tool", name: "record_labels" });
    expect(body.tools[0].input_schema).toEqual(schema);
    const headers = request.init.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("key");
    expect(headers["anthropic-dangerous-direct-browser-access"]).toBeUndefined();
  });

  it("adds the browser header only when asked to", async () => {
    const { fetch, captured } = fakeFetch(200, {
      content: [{ type: "tool_use", input: { claims: [] } }],
    });
    await anthropic({ apiKey: "k", model: "m", fetch, dangerouslyAllowBrowser: true }).complete(
      messages,
      schema,
    );
    const headers = captured[0]?.init.headers as Record<string, string>;
    expect(headers["anthropic-dangerous-direct-browser-access"]).toBe("true");
  });

  it("raises a WherefromError when no tool call comes back", async () => {
    const model = anthropic({
      apiKey: "k",
      model: "m",
      fetch: fakeFetch(200, { content: [{ type: "text" }] }).fetch,
    });
    await expect(model.complete(messages, schema)).rejects.toMatchObject({
      code: "model_bad_output",
    });
  });
});

describe("aiSdk", () => {
  it("asks generateText for structured output", async () => {
    const seen: Record<string, unknown>[] = [];
    const model = aiSdk({
      model: { modelId: "gpt-test" },
      generateText: async (options: Record<string, unknown>) => {
        seen.push(options);
        return { output: { claims: [] } };
      },
      Output: { object: (o: unknown) => ({ output: o }) },
      jsonSchema: (s) => ({ wrapped: s }),
    });
    expect(await model.complete(messages, schema)).toEqual({ claims: [] });
    expect(seen[0]?.output).toEqual({ output: { schema: { wrapped: schema } } });
    expect(seen[0]?.messages).toEqual([{ role: "user", content: "rules\n\nclaims" }]);
  });

  it("still takes generateObject, for AI SDK 5", async () => {
    const seen: Record<string, unknown>[] = [];
    const model = aiSdk({
      model: { modelId: "gpt-test" },
      generateObject: async (options: Record<string, unknown>) => {
        seen.push(options);
        return { object: { claims: [] } };
      },
      jsonSchema: (s) => ({ wrapped: s }),
    });
    expect(model.name).toBe("ai-sdk:gpt-test");
    expect(await model.complete(messages, schema)).toEqual({ claims: [] });
    expect(seen[0]?.schema).toEqual({ wrapped: schema });
    // System text travels at the start of the first user message, which every AI SDK version accepts.
    expect(seen[0]?.messages).toEqual([{ role: "user", content: "rules\n\nclaims" }]);
  });
});

describe("output limit", () => {
  it("says so when an OpenAI-compatible reply is cut off", async () => {
    const model = openaiCompatible({
      baseURL: "http://x",
      model: "m",
      fetch: async () =>
        new Response(
          JSON.stringify({ choices: [{ finish_reason: "length", message: { content: '{"cla' } }] }),
        ),
    });
    await expect(model.complete([], {})).rejects.toThrow(/cut off/);
  });

  it("says so when an Anthropic reply is cut off", async () => {
    const model = anthropic({
      apiKey: "k",
      model: "m",
      fetch: async () => new Response(JSON.stringify({ stop_reason: "max_tokens", content: [] })),
    });
    await expect(model.complete([], {})).rejects.toThrow(/cut off/);
  });
});
