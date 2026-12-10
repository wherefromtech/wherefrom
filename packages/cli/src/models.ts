import { anthropic, type ModelAdapter, openaiCompatible } from "@wherefromtech/core";

export type Provider = "openrouter" | "openai" | "anthropic" | "ollama" | "lmstudio" | "custom";

const DEFAULTS: Record<
  Exclude<Provider, "custom" | "anthropic">,
  { baseURL: string; env?: string }
> = {
  openrouter: { baseURL: "https://openrouter.ai/api/v1", env: "OPENROUTER_API_KEY" },
  openai: { baseURL: "https://api.openai.com/v1", env: "OPENAI_API_KEY" },
  ollama: { baseURL: "http://localhost:11434/v1" },
  lmstudio: { baseURL: "http://localhost:1234/v1" },
};

export type ModelFlags = {
  provider: Provider;
  model: string;
  baseURL?: string;
  apiKey?: string;
};

export function createModel(flags: ModelFlags, env: NodeJS.ProcessEnv = process.env): ModelAdapter {
  if (flags.provider === "anthropic") {
    const apiKey = flags.apiKey ?? env.ANTHROPIC_API_KEY;
    if (!apiKey) throw new Error("Set ANTHROPIC_API_KEY or pass --api-key.");
    return anthropic({ apiKey, model: flags.model });
  }
  if (flags.provider === "custom") {
    if (!flags.baseURL) throw new Error("--provider custom needs --base-url.");
    return openaiCompatible({
      baseURL: flags.baseURL,
      model: flags.model,
      ...(flags.apiKey ? { apiKey: flags.apiKey } : {}),
    });
  }
  const defaults = DEFAULTS[flags.provider];
  if (!defaults) throw new Error(`Unknown provider "${flags.provider}".`);
  const apiKey = flags.apiKey ?? (defaults.env ? env[defaults.env] : undefined);
  if (defaults.env && !apiKey) throw new Error(`Set ${defaults.env} or pass --api-key.`);
  // Ollama follows a JSON object request more reliably than a strict schema. LM Studio accepts
  // neither `json_object` nor every strict schema, so it gets the schema in the prompt only.
  const responseFormat =
    flags.provider === "ollama"
      ? "json_object"
      : flags.provider === "lmstudio"
        ? "none"
        : undefined;
  return openaiCompatible({
    baseURL: flags.baseURL ?? defaults.baseURL,
    model: flags.model,
    ...(apiKey ? { apiKey } : {}),
    ...(responseFormat ? { responseFormat } : {}),
    ...(flags.provider === "openrouter"
      ? { headers: { "HTTP-Referer": "https://wherefrom.tech", "X-Title": "Wherefrom CLI" } }
      : {}),
  });
}
