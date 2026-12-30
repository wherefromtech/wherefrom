# @wherefromtech/cli

## 0.2.0

### Minor Changes

- [#13](https://github.com/wherefromtech/wherefrom/pull/13) [`14846ac`](https://github.com/wherefromtech/wherefrom/commit/14846ac6232362d3464886bd19b6aa79c7e2e4bf) - Wherefrom now holds up on the answers real apps produce.
  
  - **The model is always asked.** Sources up to 12,000 characters are sent whole (`sendWholeUnder`), so an answer in another language than its sources is no longer labelled AI reasoning just because they share no words. For longer sources, `retrieve` lets an app plug in its own search.
  - **Better number and date checks.** Spelled-out numbers, scales ("1.2 million", "1,2 Mio.") and dates are compared by value, in English and German, against the quoted evidence rather than the whole passage. "Five days" against "four days" and "billion" against "million" are now caught; "4 days" against "four days" is no longer a false alarm.
  - **Markdown answers.** `ProvenanceText` shows headings, lists, tables, code and links formatted. Each table row and list item gets one label; headings, code blocks and table headers get none. Pass `format="text"` for the old behaviour.
  - **Streaming chats.** `ProvenanceText` takes the plain `answer` and a `checking` state until the `result` is there. New example: `examples/nextjs-ai-sdk`.
  - **Current Vercel AI SDK.** `aiSdk` takes `generateText` and `Output`, since the SDK deprecates `generateObject`. The old form still works.

### Patch Changes

- Updated dependencies [[`14846ac`](https://github.com/wherefromtech/wherefrom/commit/14846ac6232362d3464886bd19b6aa79c7e2e4bf)]:
  - @wherefromtech/core@0.2.0

## 0.1.0

### Minor Changes

- [`d243f6f`](https://github.com/wherefromtech/wherefrom/commit/d243f6f0ab253837f454ab4222ff0bcdbdc841a3) - First public release: label every sentence of an AI answer as sourced, interpreted or AI reasoning, render it with a React component, measure accuracy with the CLI, and use it from agents through the MCP server.

### Patch Changes

- [#10](https://github.com/wherefromtech/wherefrom/pull/10) [`268d897`](https://github.com/wherefromtech/wherefrom/commit/268d89745046f4b4a1144761eab439be6b6e2a75) - Local models through LM Studio work again: the CLI no longer sends a `json_object` response format to LM Studio, which rejects it. For servers without schema support (`responseFormat: "json_object"` or `"none"`), the JSON Schema is now spelled out in the system message, and thinking blocks in a reply are ignored when reading the JSON.
- Updated dependencies [[`d243f6f`](https://github.com/wherefromtech/wherefrom/commit/d243f6f0ab253837f454ab4222ff0bcdbdc841a3), [`d243f6f`](https://github.com/wherefromtech/wherefrom/commit/d243f6f0ab253837f454ab4222ff0bcdbdc841a3), [`268d897`](https://github.com/wherefromtech/wherefrom/commit/268d89745046f4b4a1144761eab439be6b6e2a75)]:
  - @wherefromtech/core@0.1.0
