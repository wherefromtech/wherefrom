<p>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="brand/logo-on-dark.svg">
    <img src="brand/logo.svg" alt="Wherefrom" height="44">
  </picture>
</p>

**See where every sentence of an AI answer comes from.**

[![CI](https://github.com/wherefromtech/wherefrom/actions/workflows/ci.yml/badge.svg)](https://github.com/wherefromtech/wherefrom/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@wherefromtech/core.svg)](https://www.npmjs.com/package/@wherefromtech/core)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

Wherefrom checks an AI answer against the sources it was built from and labels every sentence,
linked to the passage behind it:

| Label              | Meaning                                                                                                           |
| ------------------ | ----------------------------------------------------------------------------------------------------------------- |
| ● **Sourced**      | A source passage states it directly. Paraphrase is fine; numbers and dates must match.                            |
| ◆ **Interpreted**  | Follows from one or more passages but isn't stated: a combination, generalisation or conclusion.                  |
| ○ **AI reasoning** | No passage supports it: model knowledge or invention. Contradicted sentences get this label plus a conflict flag. |
| _None_             | Nothing to check: greetings, transitions, questions.                                                              |

<p><img src="docs/media/demo.gif" alt="An AI answer with every sentence marked; hovering a sentence opens a card with the quote from its source" width="860"></p>

**[Live examples](https://wherefrom.tech/gallery)** · **[Playground](https://wherefrom.tech/playground)** · **[Docs](https://wherefrom.tech/docs)** · **[Accuracy](https://wherefrom.tech/eval)**

## Quickstart

```sh
npm install @wherefromtech/core @wherefromtech/react
```

```ts
import { labelAnswer, openaiCompatible } from "@wherefromtech/core";

const result = await labelAnswer({
  answer: "The Bremen plant opened in 2019. It runs on solar power.",
  sources: [
    {
      id: "report",
      title: "Plant report",
      text: "The Bremen plant opened in 2019 with 120 staff.",
    },
  ],
  model: openaiCompatible({
    baseURL: "https://openrouter.ai/api/v1",
    apiKey: process.env.OPENROUTER_API_KEY,
    model: "openai/gpt-4.1-mini",
  }),
});
// result.claims → [{ text: "The Bremen plant opened in 2019.", label: "sourced", evidence: [...] }, ...]
```

```tsx
import { ProvenanceText } from "@wherefromtech/react";
import "@wherefromtech/react/styles.css";

<ProvenanceText result={result} sources={sources} />;
```

## Examples

| Example                                              | What it shows                                                                                                                                                                                            |
| ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`examples/nextjs-ai-sdk`](./examples/nextjs-ai-sdk) | Streaming chat with the Vercel AI SDK: the answer streams as usual, then the labels appear. [Open in StackBlitz](https://stackblitz.com/github/wherefromtech/wherefrom/tree/main/examples/nextjs-ai-sdk) |
| [`examples/nextjs-chat`](./examples/nextjs-chat)     | Chat over documents in Next.js: retrieve, answer, label, render. [Open in StackBlitz](https://stackblitz.com/github/wherefromtech/wherefrom/tree/main/examples/nextjs-chat)                              |
| [`examples/ai-sdk-node`](./examples/ai-sdk-node)     | Labelling through the Vercel AI SDK, printed in the terminal. [Open in StackBlitz](https://stackblitz.com/github/wherefromtech/wherefrom/tree/main/examples/ai-sdk-node)                                 |

## How it works

1. **Split** the answer into sentences and list items, keeping character offsets.
2. **Find** the best passages in your sources for each sentence with BM25 keyword ranking. No embeddings, no extra service.
3. **Judge** every sentence in one call to the model you choose.
4. **Verify** in code: quotes must appear in their passage, and numbers in a sourced sentence must match, or the label is weakened.
5. **Show** the answer with a mark per sentence and a card with the quote and its source.

## What it is, and what it isn't

- **Bring your own model.** Any OpenAI-compatible API (OpenRouter, OpenAI, Ollama, LM Studio), Anthropic, or the Vercel AI SDK.
- **Checks against your sources only.** It judges whether the sources you pass in support a sentence, not whether it is true. It is not a fact-checker and doesn't search the web. See [evaluation limits](https://wherefrom.tech/limits).
- **Measured.** A published test set of 122 sentences in English and German, and `npx @wherefromtech/cli eval` to score any model on it. Published results live on [wherefrom.tech/eval](https://wherefrom.tech/eval).
- **Plain JSON out.** Store the result next to the answer and render it later without another model call.
- **Expert review.** Experts can confirm, reject or correct each label. Reviews stay in the JSON, become test cases for your own documents, and confirmed sentences can be fed back in as sources. First version; see the [roadmap](https://wherefrom.tech/roadmap#review).
- **Accessible.** Labels never rely on colour alone; everything works by keyboard and screen reader. English and German built in.
- **No telemetry, no hosted service, no account.**

## Accuracy

Results per model are published on [wherefrom.tech/eval](https://wherefrom.tech/eval), scored against the
test set in [`eval/`](./eval). To reproduce them:

```sh
pnpm install && pnpm build && node eval/build.mjs
npx @wherefromtech/cli eval --model <model-id> --out eval/results/<name>.json
```

## Packages

| Package                                           | What it does                                                                        |
| ------------------------------------------------- | ----------------------------------------------------------------------------------- |
| [`@wherefromtech/core`](./packages/core)          | `labelAnswer`, model adapters, splitter, retrieval and validation. No dependencies. |
| [`@wherefromtech/react`](./packages/react)        | `<ProvenanceText>` component and `useProvenance` hook                               |
| [`@wherefromtech/cli`](./packages/cli)            | CLI: `npx @wherefromtech/cli eval` and `npx @wherefromtech/cli label`               |
| [`@wherefromtech/mcp`](./packages/mcp)            | MCP server with a `label_answer` tool                                               |
| [`skills/wherefrom`](./skills/wherefrom/SKILL.md) | Agent skill: `npx skills add wherefromtech/wherefrom`                               |

## Development

The packages run on Node 20 or newer. Working on the repo needs Node 22 and pnpm 10.

```sh
pnpm install
pnpm verify      # lint, build, package checks, typecheck, test, site build: the same steps CI runs
pnpm --filter @wherefromtech/site dev   # the docs site on localhost
```

See [CONTRIBUTING.md](./CONTRIBUTING.md) for how to propose changes.

## Where it came from

Wherefrom grew out of a provenance system that Aleksandar Boskovski first built as a personal
project. Heavily adapted versions of it run in production in three products:
[Alchemyst](https://alchemyst.one), for food R&D and regulatory research;
[Vitayo](https://vitayo.tech), a health and fitness coach; and [Benetiq](https://benetiq.com), for
German tax and benefit rules. Wherefrom is its standalone, model-agnostic, open-source version.

## License

The code is [MIT](./LICENSE) © Aleksandar Boskovski. The Wherefrom name and logo aren't part of
the licence; see [TRADEMARKS.md](./TRADEMARKS.md) for how to refer to the project.
