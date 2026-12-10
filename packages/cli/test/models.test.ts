import { afterEach, describe, expect, it, vi } from "vitest";
import { createModel } from "../src/models";

const messages = [
  { role: "system" as const, content: "rules" },
  { role: "user" as const, content: "claims" },
];

function captureBody() {
  const bodies: Record<string, unknown>[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(init.body as string));
    return new Response(JSON.stringify({ choices: [{ message: { content: "{}" } }] }));
  });
  return bodies;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("createModel", () => {
  it("sends LM Studio no response_format, with the schema in the prompt", async () => {
    const bodies = captureBody();
    await createModel({ provider: "lmstudio", model: "local" }).complete(messages, {
      type: "object",
    });
    expect(bodies[0]?.response_format).toBeUndefined();
    expect(JSON.stringify(bodies[0]?.messages)).toContain("JSON Schema");
  });

  it("sends Ollama a json_object request", async () => {
    const bodies = captureBody();
    await createModel({ provider: "ollama", model: "llama" }).complete(messages, {
      type: "object",
    });
    expect(bodies[0]?.response_format).toEqual({ type: "json_object" });
  });

  it("sends hosted providers a strict JSON schema", async () => {
    const bodies = captureBody();
    await createModel({ provider: "openrouter", model: "m" }, { OPENROUTER_API_KEY: "k" }).complete(
      messages,
      { type: "object" },
    );
    expect(bodies[0]?.response_format).toMatchObject({ type: "json_schema" });
  });
});
