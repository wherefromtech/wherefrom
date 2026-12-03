# Changesets

Every pull request that changes a published package adds a changeset:

```sh
pnpm changeset
```

Pick the packages, the bump (patch, minor or major) and write one line for the changelog.
When the pull request is merged, the release workflow collects the changesets into a
"Version packages" pull request. Merging that one publishes to npm.

Prompt changes in `packages/core/prompts/` are always at least a minor bump, because they
can change labels.
