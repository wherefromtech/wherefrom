# Releasing

Releases go to npm through GitHub Actions with npm trusted publishing: no npm token is stored
in the repository. npm only lets you set up a trusted publisher for a package that already
exists, so the very first release is published from a maintainer's machine. Every release after
that is automatic.

The packages are `@wherefromtech/core`, `@wherefromtech/react`, `@wherefromtech/cli` and
`@wherefromtech/mcp`. The CLI's command is `wherefrom`.

## First release (once)

1. **npm:** sign in at [npmjs.com](https://www.npmjs.com), turn on two-factor authentication,
   and create the organization `wherefromtech` (free for public packages).
2. **GitHub:** create the organization `wherefromtech` and the repository `wherefrom`, then
   push `main`. Under **Settings → Actions → General → Workflow permissions**, select **Read
   and write permissions** and tick **Allow GitHub Actions to create and approve pull
   requests**, so the release workflow can open its version pull request.
3. **Version:** the push starts the release workflow, which opens a pull request called
   **chore: version packages**. It sets every package to 0.1.0 and writes the changelogs.
   Merge it. The workflow then notes that the packages aren't on npm yet; that's expected.
4. **Publish by hand:** pull `main`, then on your machine with Node 22.14 or newer:

   ```sh
   npm install -g npm@latest   # trusted publishing and session login need npm 11.5.1+
   npm login
   pnpm install
   pnpm build
   node scripts/publish.mjs --dry-run   # check what will go out
   node scripts/publish.mjs             # publish; npm asks for your 2FA code
   ```

5. **Trusted publishing:** for each of the four packages on npmjs.com, open **Settings →
   Trusted publishing**, add **GitHub Actions** and enter:
   - Organization or user: `wherefromtech`
   - Repository: `wherefrom`
   - Workflow filename: `release.yml`
   - Allow `npm publish`: on (the workflow publishes directly)

   The `npm trust` command can set up all four in one go instead.

## Every release after that

1. Add a changeset in the pull request that changes a package: `pnpm changeset`.
2. When it's merged, the release workflow opens or updates the **chore: version packages**
   pull request.
3. Merging that pull request publishes every package whose new version isn't on npm yet, with
   provenance, and pushes a git tag per package.

`node scripts/publish.mjs` skips versions that are already on npm, so running it twice is safe.
