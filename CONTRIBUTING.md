# Contributing to Wherefrom

Thanks for helping. Issues, questions and pull requests are all welcome.

## Before you start

- **Questions and ideas** go to [Discussions](https://github.com/wherefromtech/wherefrom/discussions).
- **Bugs** go to [Issues](https://github.com/wherefromtech/wherefrom/issues), with a minimal answer and
  sources that reproduce the problem.
- For anything bigger than a small fix, open an issue first so we can agree on the approach.

Response times vary: this is maintained alongside other work, usually with one review slot a week.

## Setup

```sh
pnpm install
pnpm verify
```

`pnpm verify` runs lint, build, package checks, typecheck, tests and the site build, the same steps as CI. A pull request needs it green.

## Pull requests

1. Keep one topic per pull request.
2. Add or update tests for behaviour you change.
3. Add a changeset if a published package changes: `pnpm changeset`. Maintainers release as
   described in [RELEASING.md](./RELEASING.md).
4. Describe what changed and how you tested it.

## Labels and prompts

Label definitions and judge prompts decide what users see, so changes there need evidence: run
`npx @wherefromtech/cli eval` before and after, and paste both results into the pull request. A prompt change
is at least a minor version bump.

## Code of conduct

Everyone taking part agrees to the [code of conduct](./CODE_OF_CONDUCT.md).
