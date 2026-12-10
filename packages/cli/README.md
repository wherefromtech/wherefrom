# @wherefromtech/cli

Command line for [Wherefrom](https://wherefrom.tech): label an AI answer by where each sentence
comes from, and measure label accuracy against a hand-checked test set.

```sh
# Label one answer against its sources
npx @wherefromtech/cli label --model openai/gpt-4.1-mini --answer answer.txt --source report.txt

# Measure accuracy (reads OPENROUTER_API_KEY from the environment or a .env file)
npx @wherefromtech/cli eval --model openai/gpt-4.1-mini --cases eval/cases

# Local models
npx @wherefromtech/cli eval --provider ollama --model qwen3:8b
```

Run `npx @wherefromtech/cli --help` for every option. Installed in a project, the command is simply `wherefrom`. MIT licensed.
