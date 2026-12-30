---

name: wherefrom
description: Add sentence-level provenance labels to an app that shows AI answers built from documents (RAG, chat over files, search answers). Use when the user wants readers to see which sentences of an AI answer come from the sources, which are interpretations, and which are AI reasoning, with the supporting quote. Uses the open-source Wherefrom library (@wherefromtech/core, @wherefromtech/react).
---

# Add Wherefrom provenance labels

Wherefrom labels every sentence of an AI answer as `sourced`, `interpreted`, `reasoning` (AI
reasoning) or `none`, checked only against the sources the answer was built from, and renders the
result with a React component. Docs: https://wherefrom.tech/docs

## 1. Find the two things Wherefrom needs

Read the codebase and locate:

- **Where the final answer text is produced** (after streaming finishes, if it streams).
- **The source texts that answer was built from**: the retrieved chunks or documents passed into
  the prompt. You need their text, plus a stable id and ideally a title and URL.

If the app doesn't keep the retrieved sources next to the answer, change it so it does. Without
the sources there is nothing to check against. Ask the user before changing how retrieval works.

## 2. Install

```sh
npm install @wherefromtech/core          # server side
npm install @wherefromtech/react         # only if the UI is React
```

## 3. Label on the server

Call `labelAnswer` where the answer and its sources are both available, on the server, never in
the browser with the app's own key. Reuse the model provider the app already uses:

```ts
import { labelAnswer, openaiCompatible } from "@wherefromtech/core";

const provenance = await labelAnswer({
  answer,
  sources: retrieved.map((doc) => ({ id: doc.id, title: doc.title, url: doc.url, text: doc.text })),
  model: openaiCompatible({
    baseURL: process.env.LLM_BASE_URL,
    apiKey: process.env.LLM_API_KEY,
    model: "...",
  }),
});
```

Adapters: `openaiCompatible` (OpenAI, OpenRouter, Ollama, LM Studio, vLLM), `anthropic`, and
`aiSdk({ model, generateText, Output, jsonSchema })` for apps on the Vercel AI SDK (version 6 or newer). A small, cheap model
is usually enough. Use the same environment variables the app already has for its keys.

The result is plain JSON. Store it next to the answer (a JSON column or field) so it never has to
be recomputed, and send it to the client with the answer.

## 4. Render it

React:

```tsx
import { ProvenanceText } from "@wherefromtech/react";
import "@wherefromtech/react/styles.css";

<ProvenanceText result={provenance} sources={sources} locale="en" />;
```

Replace the component that currently prints the answer text. Pass `sources` with `id`, `title`
and `url` so the cards can link to them. Use `locale="de"` for German UIs. Theme with the
`--wf-*` CSS variables to match the app's design.

If the answer streams, render the same component from the start: pass `answer` while it arrives,
`checking` while `labelAnswer` runs, and `result` once it's there. Markdown is formatted by the
component, so it also replaces the app's Markdown renderer for these answers.

Other frameworks: use `toRuns(result)` from `@wherefromtech/core` to get the answer as labelled runs
and render them with the app's own markup. Keep a visible label or icon per sentence, not colour
alone.

## 5. Check your work

- Add a test that calls `labelAnswer` with a fake model adapter (`{ name, complete }` returning a
  fixed `{ claims: [...] }`) and asserts the stored result and the rendered labels.
- Run the app and confirm that hovering, tapping or tabbing to a sentence opens its card.
- Never ship the provider key to the browser.

## Rules

- Labels describe support by the given sources, not truth. Don't describe them to users as
  fact-checking.
- Don't hide or block answers based on labels; show them as guidance with the quotes.
- If labelling fails (network, key), still show the answer without labels and log the error.
