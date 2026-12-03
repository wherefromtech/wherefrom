import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { ModelAdapter } from "@wherefromtech/core";
import { describe, expect, it } from "vitest";
import { createServer } from "../src/tool";

const model: ModelAdapter = {
  name: "fake:model",
  async complete() {
    return {
      claims: [
        {
          id: "c0",
          label: "sourced",
          evidence: [{ passageId: "report#p0", quote: "opened in 2019" }],
          conflict: false,
          rationale: "Stated.",
          confidence: 0.9,
        },
      ],
    };
  },
};

async function connect(getModel: () => ModelAdapter) {
  const server = createServer(getModel);
  const client = new Client({ name: "test", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return client;
}

describe("MCP server", () => {
  it("lists the label_answer tool", async () => {
    const client = await connect(() => model);
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toEqual(["label_answer"]);
  });

  it("labels an answer and returns a summary plus the JSON result", async () => {
    const client = await connect(() => model);
    const response = await client.callTool({
      name: "label_answer",
      arguments: {
        answer: "The plant opened in 2019.",
        sources: [{ id: "report", text: "The plant opened in 2019 with 120 staff." }],
      },
    });
    const content = response.content as { type: string; text: string }[];
    expect(content[0]?.text).toContain("1 sourced");
    expect(content[0]?.text).toContain('"opened in 2019" (report)');
    expect(JSON.parse(content[1]?.text ?? "{}").claims[0].label).toBe("sourced");
  });

  it("reports configuration problems as a tool error", async () => {
    const client = await connect(() => {
      throw new Error("Set WHEREFROM_MODEL in the MCP server's environment.");
    });
    const response = await client.callTool({
      name: "label_answer",
      arguments: {
        answer: "The plant opened in 2019.",
        sources: [{ id: "r", text: "x y z plant" }],
      },
    });
    expect(response.isError).toBe(true);
  });
});
