# @wherefromtech/core

## 0.1.0

### Minor Changes

- [`d243f6f`](https://github.com/wherefromtech/wherefrom/commit/d243f6f0ab253837f454ab4222ff0bcdbdc841a3) - Expert review, first version: experts confirm, reject or correct a label in the component (`reviewer`, `onReview`); reviews are stored in the result (`addReview`, `latestReview`, `reviewedLabel`), become eval cases (`reviewsToCase`) and can be fed back in as verified sources (`verifiedSources`).

- [`d243f6f`](https://github.com/wherefromtech/wherefrom/commit/d243f6f0ab253837f454ab4222ff0bcdbdc841a3) - First public release: label every sentence of an AI answer as sourced, interpreted or AI reasoning, render it with a React component, measure accuracy with the CLI, and use it from agents through the MCP server.

### Patch Changes

- [#10](https://github.com/wherefromtech/wherefrom/pull/10) [`268d897`](https://github.com/wherefromtech/wherefrom/commit/268d89745046f4b4a1144761eab439be6b6e2a75) - Local models through LM Studio work again: the CLI no longer sends a `json_object` response format to LM Studio, which rejects it. For servers without schema support (`responseFormat: "json_object"` or `"none"`), the JSON Schema is now spelled out in the system message, and thinking blocks in a reply are ignored when reading the JSON.
