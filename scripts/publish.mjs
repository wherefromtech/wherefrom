#!/usr/bin/env node
// Publishes every package whose current version isn't on npm yet.
//
// The same script runs on a maintainer's machine for the very first release (npm needs a
// package to exist before trusted publishing can be set up) and in the release workflow for
// every release after that, where npm authenticates through GitHub's OIDC token. In CI it
// skips packages that don't exist on npm yet instead of failing.
//
// Each package is packed with pnpm, which turns `workspace:^` into real version ranges, and
// the tarball is published with npm, which handles trusted publishing and provenance.
//
//   node scripts/publish.mjs             publish what's missing
//   node scripts/publish.mjs --dry-run   show what would be published
//   node scripts/publish.mjs --tag       also create a git tag per published package

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
// On Windows, npm and pnpm are .cmd files, which Node only starts through a shell.
const windows = process.platform === "win32";
const quote = (arg) => (/\s/.test(arg) ? `"${arg}"` : arg);
// Dependency order: a package is published after the packages it depends on.
const packages = ["core", "react", "cli", "mcp"];
const dryRun = process.argv.includes("--dry-run");
const tag = process.argv.includes("--tag");

function run(cmd, args, options = {}) {
  const shell = windows && (cmd === "npm" || cmd === "pnpm");
  return execFileSync(cmd, shell ? args.map(quote) : args, {
    shell,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
    ...options,
  });
}

function exists(name) {
  try {
    run("npm", ["view", name, "name"], { stdio: "pipe" });
    return true;
  } catch {
    return false;
  }
}

function isPublished(name, version) {
  try {
    return (
      run("npm", ["view", `${name}@${version}`, "version"], { stdio: "pipe" }).trim() === version
    );
  } catch {
    return false; // npm answers 404 for a name or version that doesn't exist yet
  }
}

const out = mkdtempSync(join(tmpdir(), "wherefrom-publish-"));
const published = [];

try {
  for (const dir of packages) {
    const cwd = join(root, "packages", dir);
    const {
      name,
      version,
      private: isPrivate,
    } = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
    if (isPrivate) continue;
    if (isPublished(name, version)) {
      console.log(`${name}@${version} is already on npm, skipping`);
      continue;
    }
    // npm only allows trusted publishing for packages that already exist, so CI can't make
    // the very first release. It's published by hand once; see RELEASING.md.
    if (process.env.CI && !exists(name)) {
      console.log(`${name} isn't on npm yet; publish the first release by hand (RELEASING.md)`);
      continue;
    }

    const tarball = run("pnpm", ["pack", "--pack-destination", out], { cwd })
      .trim()
      .split("\n")
      .at(-1);
    const manifest = run("tar", ["-xOzf", tarball, "package/package.json"]);
    if (manifest.includes("workspace:")) {
      throw new Error(`${name}: the packed package.json still contains "workspace:" ranges.`);
    }

    console.log(`${dryRun ? "Would publish" : "Publishing"} ${name}@${version}`);
    run("npm", ["publish", tarball, "--access", "public", ...(dryRun ? ["--dry-run"] : [])], {
      stdio: "inherit",
    });
    published.push(`${name}@${version}`);
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}

if (tag && !dryRun) {
  for (const id of published) run("git", ["tag", id]);
}

console.log(published.length ? `Done: ${published.join(", ")}` : "Nothing to publish.");
