---
"@wherefromtech/core": minor
"@wherefromtech/react": minor
"@wherefromtech/cli": minor
"@wherefromtech/mcp": minor
---

Wherefrom now holds up on the answers real apps produce.

- **The model is always asked.** Sources up to 12,000 characters are sent whole (`sendWholeUnder`), so an answer in another language than its sources is no longer labelled AI reasoning just because they share no words. For longer sources, `retrieve` lets an app plug in its own search.
- **Better number and date checks.** Spelled-out numbers, scales ("1.2 million", "1,2 Mio.") and dates are compared by value, in English and German, against the quoted evidence rather than the whole passage. "Five days" against "four days" and "billion" against "million" are now caught; "4 days" against "four days" is no longer a false alarm.
- **Markdown answers.** `ProvenanceText` shows headings, lists, tables, code and links formatted. Each table row and list item gets one label; headings, code blocks and table headers get none. Pass `format="text"` for the old behaviour.
- **Streaming chats.** `ProvenanceText` takes the plain `answer` and a `checking` state until the `result` is there. New example: `examples/nextjs-ai-sdk`.
- **Current Vercel AI SDK.** `aiSdk` takes `generateText` and `Output`, since the SDK deprecates `generateObject`. The old form still works.
