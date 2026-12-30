import { WherefromError } from "./errors";
import type { ChatMessage, JsonSchema, ModelAdapter } from "./types";
import { safeJson } from "./validate";

type FetchLike = (input: string, init: RequestInit) => Promise<Response>;

export type OpenAICompatibleOptions = {
  /** e.g. `https://openrouter.ai/api/v1`, `http://localhost:11434/v1` (Ollama), `http://localhost:1234/v1` (LM Studio). */
  baseURL: string;
  /** Not needed for local servers. */
  apiKey?: string;
  model: string;
  /**
   * How to ask for JSON. `json_schema` (default) enforces the schema where the server supports
   * it; use `json_object` or `none` for servers that don't. With those two, the schema is added
   * to the system message instead, so the model still knows the shape to return.
   */
  responseFormat?: "json_schema" | "json_object" | "none";
  temperature?: number;
  headers?: Record<string, string>;
  fetch?: FetchLike;
};

/** Any server that speaks the OpenAI chat completions API: OpenRouter, OpenAI, Ollama, LM Studio, vLLM. */
export function openaiCompatible(options: OpenAICompatibleOptions): ModelAdapter {
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  const url = `${options.baseURL.replace(/\/+$/, "")}/chat/completions`;
  const format = options.responseFormat ?? "json_schema";

  return {
    name: `openai-compatible:${options.model}`,
    async complete(messages: ChatMessage[], schema: JsonSchema): Promise<unknown> {
      const body: Record<string, unknown> = {
        model: options.model,
        messages: format === "json_schema" ? messages : withSchemaInstruction(messages, schema),
        temperature: options.temperature ?? 0,
      };
      if (format === "json_schema") {
        body.response_format = {
          type: "json_schema",
          json_schema: { name: "wherefrom_labels", strict: true, schema },
        };
      } else if (format === "json_object") {
        body.response_format = { type: "json_object" };
      }

      const response = await doFetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(options.apiKey ? { authorization: `Bearer ${options.apiKey}` } : {}),
          ...options.headers,
        },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        throw new WherefromError(
          `Model request failed with ${response.status}: ${await readError(response)}`,
          "model_request_failed",
        );
      }
      const data = (await response.json()) as {
        choices?: { finish_reason?: string; message?: { content?: unknown } }[];
      };
      if (data.choices?.[0]?.finish_reason === "length") throw truncated();
      const content = data.choices?.[0]?.message?.content;
      if (typeof content !== "string") {
        throw new WherefromError("The model returned no message content.", "model_bad_output");
      }
      const parsed = safeJson(content);
      if (parsed === undefined) {
        throw new WherefromError("The model's reply wasn't valid JSON.", "model_bad_output");
      }
      return parsed;
    },
  };
}

export type AnthropicOptions = {
  apiKey: string;
  model: string;
  baseURL?: string;
  /** Output limit per call. Default 8192. */
  maxTokens?: number;
  temperature?: number;
  /**
   * Set to true only when calling from a browser with the user's own key, such as a
   * bring-your-own-key playground. Never ship your own key to a browser.
   */
  dangerouslyAllowBrowser?: boolean;
  fetch?: FetchLike;
};

/** Anthropic's Messages API. Uses a forced tool call so the reply always matches the schema. */
export function anthropic(options: AnthropicOptions): ModelAdapter {
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  const url = `${(options.baseURL ?? "https://api.anthropic.com").replace(/\/+$/, "")}/v1/messages`;

  return {
    name: `anthropic:${options.model}`,
    async complete(messages: ChatMessage[], schema: JsonSchema): Promise<unknown> {
      const system = messages
        .filter((m) => m.role === "system")
        .map((m) => m.content)
        .join("\n\n");
      const turns = messages
        .filter((m) => m.role !== "system")
        .map((m) => ({ role: m.role, content: m.content }));

      const response = await doFetch(url, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-api-key": options.apiKey,
          "anthropic-version": "2023-06-01",
          ...(options.dangerouslyAllowBrowser
            ? { "anthropic-dangerous-direct-browser-access": "true" }
            : {}),
        },
        body: JSON.stringify({
          model: options.model,
          max_tokens: options.maxTokens ?? 8192,
          temperature: options.temperature ?? 0,
          system,
          messages: turns,
          tools: [
            {
              name: "record_labels",
              description: "Record the label for every claim.",
              input_schema: schema,
            },
          ],
          tool_choice: { type: "tool", name: "record_labels" },
        }),
      });
      if (!response.ok) {
        throw new WherefromError(
          `Model request failed with ${response.status}: ${await readError(response)}`,
          "model_request_failed",
        );
      }
      const data = (await response.json()) as {
        stop_reason?: string;
        content?: { type: string; name?: string; input?: unknown }[];
      };
      if (data.stop_reason === "max_tokens") throw truncated();
      const call = data.content?.find((block) => block.type === "tool_use");
      if (!call || call.input === undefined) {
        throw new WherefromError("The model returned no labels.", "model_bad_output");
      }
      return call.input;
    },
  };
}

type AiSdkBase = {
  /** A model from any AI SDK provider, e.g. `openai("gpt-4.1-mini")`. */
  // biome-ignore lint/suspicious/noExplicitAny: the AI SDK's model type isn't imported on purpose.
  model: any;
  /** `jsonSchema` from the `ai` package. */
  jsonSchema: (schema: JsonSchema) => unknown;
};

/** The parts of the Vercel AI SDK this adapter needs, passed in so Wherefrom doesn't depend on it. */
export type AiSdkOptions = AiSdkBase &
  (
    | {
        /** `generateText` from the `ai` package, version 6 or newer. */
        // biome-ignore lint/suspicious/noExplicitAny: see above.
        generateText: (options: any) => Promise<{ output: unknown }>;
        /** `Output` from the `ai` package. */
        // biome-ignore lint/suspicious/noExplicitAny: see above.
        Output: { object: (options: any) => unknown };
        generateObject?: undefined;
      }
    | {
        /**
         * `generateObject` from the `ai` package. Only for version 5: later versions deprecate
         * it, so pass `generateText` and `Output` there.
         */
        // biome-ignore lint/suspicious/noExplicitAny: see above.
        generateObject: (options: any) => Promise<{ object: unknown }>;
        generateText?: undefined;
        Output?: undefined;
      }
  );

/**
 * Pass-through for the Vercel AI SDK:
 * `aiSdk({ model: openai("gpt-4.1-mini"), generateText, Output, jsonSchema })`.
 */
export function aiSdk(options: AiSdkOptions): ModelAdapter {
  const id =
    typeof options.model === "object" && options.model && "modelId" in options.model
      ? String(options.model.modelId)
      : "model";
  return {
    name: `ai-sdk:${id}`,
    async complete(messages: ChatMessage[], schema: JsonSchema): Promise<unknown> {
      // AI SDK versions differ in where system text goes (`system`, then `instructions`), so it
      // travels at the start of the first user message, which every version accepts.
      const system = messages
        .filter((m) => m.role === "system")
        .map((m) => m.content)
        .join("\n\n");
      const rest = messages.filter((m) => m.role !== "system");
      const first = rest.findIndex((m) => m.role === "user");
      const merged = rest.map((m, i) =>
        i === first && system ? { role: m.role, content: `${system}\n\n${m.content}` } : m,
      );
      const call = { model: options.model, messages: merged, temperature: 0 };
      if (options.generateText) {
        const { output } = await options.generateText({
          ...call,
          output: options.Output.object({ schema: options.jsonSchema(schema) }),
        });
        return output;
      }
      const { object } = await options.generateObject({
        ...call,
        schema: options.jsonSchema(schema),
      });
      return object;
    },
  };
}

/** For servers without schema support: spell the schema out in the system message. */
function withSchemaInstruction(messages: ChatMessage[], schema: JsonSchema): ChatMessage[] {
  const instruction = `Reply with one JSON object and nothing else, no code fence and no text around it. It must match this JSON Schema:\n${JSON.stringify(schema)}`;
  const index = messages.findIndex((m) => m.role === "system");
  if (index === -1) return [{ role: "system", content: instruction }, ...messages];
  return messages.map((m, i) =>
    i === index ? { ...m, content: `${m.content}\n\n${instruction}` } : m,
  );
}

function truncated(): WherefromError {
  return new WherefromError(
    "The model's reply was cut off at its output limit. Lower `maxClaimsPerCall` or raise the model's max tokens.",
    "model_bad_output",
  );
}

async function readError(response: Response): Promise<string> {
  try {
    const text = await response.text();
    return text.slice(0, 300) || response.statusText;
  } catch {
    return response.statusText;
  }
}
