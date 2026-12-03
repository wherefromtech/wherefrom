import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const run = promisify(execFile);
const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));

/**
 * A stand-in for an OpenAI-compatible server: labels every claim in the prompt as
 * "reasoning", so the whole pipeline runs end to end without a real model.
 */
let server: Server;
let baseURL = "";

beforeAll(async () => {
  server = createServer((req, res) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk;
    });
    req.on("end", () => {
      const prompt: string = JSON.parse(body).messages[1].content;
      const ids = [...prompt.matchAll(/^\[(c\d+)\]/gm)].map((m) => m[1]);
      const claims = ids.map((id) => ({
        id,
        label: "reasoning",
        evidence: [],
        conflict: false,
        rationale: "stub",
        confidence: 0.5,
      }));
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ claims }) } }] }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseURL = `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1`;
});

afterAll(() => server?.close());

describe.skipIf(!existsSync(cli))("wherefrom CLI", () => {
  it("prints help", async () => {
    const { stdout } = await run("node", [cli, "--help"]);
    expect(stdout).toContain("wherefrom eval");
  });

  it("runs an eval end to end and writes the report", async () => {
    const dir = mkdtempSync(join(tmpdir(), "wherefrom-"));
    const cases = join(dir, "cases.jsonl");
    writeFileSync(
      cases,
      `${JSON.stringify({
        id: "t1",
        topic: "test",
        checked: true,
        answer: "Hello there. The plant opened in 2019. It is on the moon.",
        sources: [{ id: "s", text: "The plant opened in 2019 in Bremen." }],
        gold: [
          { text: "Hello there.", label: "none" },
          { text: "The plant opened in 2019.", label: "sourced", sources: ["s"] },
          { text: "It is on the moon.", label: "reasoning" },
        ],
      })}\n`,
    );
    const out = join(dir, "report.json");
    const { stdout } = await run("node", [
      cli,
      "eval",
      "--provider",
      "custom",
      "--base-url",
      baseURL,
      "--model",
      "stub",
      "--cases",
      cases,
      "--out",
      out,
    ]);
    expect(stdout).toContain("**Macro-F1:**");
    const report = JSON.parse(readFileSync(out, "utf8")).report;
    expect(report.claims).toBe(3);
    // none and reasoning are right, sourced is wrong with a stub that says "reasoning" to everything.
    expect(report.accuracy).toBeCloseTo(2 / 3, 5);
    // Every report records what it was run with, so published numbers can be reproduced.
    expect(report.run).toMatchObject({ provider: "custom", model: "stub", prompt: "judge-v1" });
    expect(report.run.wherefrom).toMatch(/^\d+\.\d+\.\d+/);
    expect(Number.isNaN(Date.parse(report.run.date))).toBe(false);
  });

  it("fails with exit code 1 below --min-macro-f1", async () => {
    const dir = mkdtempSync(join(tmpdir(), "wherefrom-"));
    const cases = join(dir, "cases.jsonl");
    writeFileSync(
      cases,
      `${JSON.stringify({
        id: "t2",
        topic: "test",
        checked: true,
        answer: "The plant opened in 2019.",
        sources: [{ id: "s", text: "The plant opened in 2019." }],
        gold: [{ text: "The plant opened in 2019.", label: "sourced" }],
      })}\n`,
    );
    await expect(
      run("node", [
        cli,
        "eval",
        "--provider",
        "custom",
        "--base-url",
        baseURL,
        "--model",
        "stub",
        "--cases",
        cases,
        "--min-macro-f1",
        "0.75",
      ]),
    ).rejects.toMatchObject({ code: 1 });
  });
});
