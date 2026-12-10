# Evaluation set

The test set behind Wherefrom's published accuracy numbers.

| File            | What it is                                                                              |
| --------------- | --------------------------------------------------------------------------------------- |
| `drafts.json`   | The cases as written: sources, answer sentences and a gold label per sentence           |
| `review.mjs`    | The review tool: `pnpm review`, then open the address it prints                         |
| `build.mjs`     | Builds `cases/*.jsonl` from the drafts and checks every gold sentence splits as written |
| `cases/*.jsonl` | One test case per line, read by `wherefrom eval`                                        |
| `checked.json`  | Ids of cases whose gold labels a person has confirmed                                   |
| `results/`      | Reports written by `wherefrom eval --out`                                               |

## The cases

Twelve cases, 122 claims, across four topics: Hanseatic history, the GDPR, the docs of a
fictional backup tool called Tidewater, and Bremen city history in German. Each answer mixes
sentences a source states directly, sentences that follow from the sources, invented or
contradicted sentences, and sentences with nothing to check.

Every source text was written for this repo and is MIT-licensed with it, so the set can be
reused freely. Wherefrom judges support by the given sources, not truth, so the sources only
need to be internally consistent.

## Gold labels

Labels follow the definitions in the main README. A sentence a passage contradicts is labelled
`reasoning`, with the contradicting source listed. A case counts as checked once a person has
confirmed every label in it and its id is added to `checked.json`. Results always say how many
cases are still unchecked.

## Checking the gold labels

```sh
pnpm review
```

Opens a page on your own computer with one case at a time, its sources beside it and the words
each sentence shares with them highlighted. Use the arrow keys to move, `1` to `4` to set a label,
`A` to `C` to tick the sources that support (or contradict) the sentence, and `Enter` to mark the
case checked. Every change is saved to `drafts.json` and `checked.json` as you go. Run
`node eval/build.mjs` afterwards.

## Running it

```sh
pnpm build
node eval/build.mjs
node eval/run.mjs --provider openrouter --model <model-id> --name <short-name>
```

`eval/run.mjs` runs the whole set twice (change with `--runs`) and writes
`eval/results/<short-name>-run1.json` and `-run2.json`, plus a Markdown table for each. Every
result records the date, provider, model, Wherefrom version and judge prompt version. The
accuracy page groups runs of the same model and shows each run's numbers next to the average.

For a single run with your own options, call the CLI directly:
`npx @wherefromtech/cli eval --provider openrouter --model <model-id> --out eval/results/<name>.json`.

## Publishing results

1. **Confirm the gold labels.** Run `pnpm review` and go through all twelve cases until each is
   marked checked (about 45 minutes). Results published before that say how many cases were
   unchecked, but the numbers shouldn't go on the site until every label has been confirmed.
2. **Rebuild the cases:** `node eval/build.mjs`.
3. **Put your key in `.env`** at the repo root (copy `.env.example`). Don't pass it on the
   command line or commit it.
4. **Run a hosted model** through OpenRouter:

   ```sh
   node eval/run.mjs --provider openrouter --model <model-id> --name <short-name>
   ```

5. **Run a local model.** With Ollama, pull the model first (`ollama pull <model>`); with
   LM Studio, load it and start the local server. Then:

   ```sh
   node eval/run.mjs --provider ollama --model <model> --name <short-name>
   node eval/run.mjs --provider lmstudio --model <model> --name <short-name>
   ```

   Add `--base-url http://host:port/v1` if your server isn't on the default port. Local models
   are asked for plain JSON rather than a strict schema, which small models follow more reliably.
6. **If scores are weak**, tune the judge prompt in `packages/core/src/prompts/`, bump its
   version, and run again. Only publish runs made with the prompt that ships.
7. **Commit `eval/results/`.** The site reads every JSON file there at build time.
8. **Relabel the gallery with the same model**, so the examples show what the library really
   does:

   ```sh
   pnpm --filter @wherefromtech/site gallery --provider openrouter --model <model-id>
   ```

   The gallery script takes `--provider ollama`, `lmstudio` or `custom` with `--base-url` too.
