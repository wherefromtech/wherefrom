# wherefrom

Command line for [Wherefrom](https://wherefrom.tech): label an AI answer by where each sentence
comes from, and measure label accuracy against a hand-checked test set.

```sh
# Label one answer against its sources
npx wherefrom label --model openai/gpt-4.1-mini --answer answer.txt --source report.txt

# Measure accuracy (reads OPENROUTER_API_KEY from the environment or a .env file)
npx wherefrom eval --model openai/gpt-4.1-mini --cases eval/cases

# Local models
npx wherefrom eval --provider ollama --model qwen3:8b
```

Run `npx wherefrom --help` for every option. MIT licensed.
