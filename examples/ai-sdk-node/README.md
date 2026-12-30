# Wherefrom with the Vercel AI SDK

Labels an AI answer through the AI SDK's `generateText` and prints it in the terminal, with a
coloured mark per sentence and the quote behind each label.

```sh
cp .env.example .env     # add your OpenRouter key
npm install
npm start
```

Using another AI SDK provider? Swap the model, keep the rest:

```js
import { openai } from "@ai-sdk/openai";
const model = aiSdk({ model: openai("gpt-4.1-mini"), generateText, Output, jsonSchema });
```

[Open in StackBlitz](https://stackblitz.com/github/wherefromtech/wherefrom/tree/main/examples/ai-sdk-node)
