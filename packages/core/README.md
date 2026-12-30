# @wherefromtech/core

Label every sentence of an AI answer as **sourced**, **interpreted** or **AI reasoning**, each
linked to the source passage behind it. Model-agnostic, no dependencies, no telemetry.

```sh
npm install @wherefromtech/core
```

The full pipeline is one call:

```ts
import { labelAnswer, openaiCompatible } from "@wherefromtech/core";

const result = await labelAnswer({
  answer,
  sources: [{ id: "report", title: "Annual report", text: reportText }],
  model: openaiCompatible({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey,
    model: "openai/gpt-4.1-mini",
  }),
});
```

Adapters: `openaiCompatible` (OpenAI, OpenRouter, Ollama, LM Studio), `anthropic` and `aiSdk`.
Short sources are sent to the model whole; longer ones are searched by keywords, or by your own
search with `options.retrieve`. The building blocks are exported too: `splitSentences`, `chunkSources`, `Bm25Index`,
`findCandidates`, `validateClaim`, `parseProvenanceResult` and `toRuns`.

Docs: [wherefrom.tech](https://wherefrom.tech) · Code: [github.com/wherefromtech/wherefrom](https://github.com/wherefromtech/wherefrom) · MIT
