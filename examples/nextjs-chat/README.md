# Chat over documents with Next.js

A small Next.js app that answers questions about a set of docs and shows where each sentence of
the answer comes from. It's the whole pattern in three steps, in
[`app/api/ask/route.ts`](./app/api/ask/route.ts):

1. **Retrieve** the passages that match the question (here with Wherefrom's own BM25 index; use
   your vector store if you have one).
2. **Answer** with any OpenAI-compatible model.
3. **Label** the answer against the documents it was built from with `labelAnswer`, and render it
   with `<ProvenanceText>`.

```sh
cp .env.example .env.local   # add your key, or point it at Ollama
npm install
npm run dev
```

Then open http://localhost:3000 and try one of the suggested questions.

The docs it answers from are in [`lib/docs.ts`](./lib/docs.ts). Swap in your own.

[Open in StackBlitz](https://stackblitz.com/github/wherefromtech/wherefrom/tree/main/examples/nextjs-chat)
