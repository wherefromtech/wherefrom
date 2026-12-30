# Streaming chat with the Vercel AI SDK

The answer streams to the reader as usual. When it's complete, Wherefrom checks it against the
documents and the labels appear in place. It takes one extra model call per answer, and the
reader never waits for it.

Two files hold the whole pattern:

- [`app/api/chat/route.ts`](./app/api/chat/route.ts) streams the answer with `streamText`, runs
  `labelAnswer` on the finished text and sends the result after it as a data part.
- [`app/page.tsx`](./app/page.tsx) shows the message with one `<ProvenanceText>` for all three
  stages: `answer` while it streams, `checking` while it's being checked, `result` once the labels
  are there.

```sh
cp .env.example .env.local   # add your key, or point it at Ollama
npm install
npm run dev
```

Then open http://localhost:3000 and try one of the suggested questions. The docs it answers from
are in [`lib/docs.ts`](./lib/docs.ts). Swap in your own.

Needs AI SDK 7 and Node 22. Not using the AI SDK? See
[`examples/nextjs-chat`](../nextjs-chat).
