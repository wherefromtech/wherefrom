import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { labelAnswer, type ModelAdapter, type ProvenanceResult } from "@wherefromtech/core";
import { z } from "zod";

export const SERVER_NAME = "wherefrom";

const LABEL_NAMES = {
  sourced: "sourced",
  interpreted: "interpreted",
  reasoning: "AI reasoning",
  none: "nothing to check",
} as const;

/** A short, readable summary for the model calling the tool; the full result follows as JSON. */
export function summarizeResult(result: ProvenanceResult): string {
  const lines = result.claims
    .filter((c) => c.label !== "none")
    .map((c) => {
      const mark = c.conflict
        ? `${LABEL_NAMES[c.label]}, contradicted by a source`
        : LABEL_NAMES[c.label];
      const quote = c.evidence[0] ? ` — "${c.evidence[0].quote}" (${c.evidence[0].sourceId})` : "";
      return `- [${mark}] ${c.text}${quote}`;
    });
  const { sourced, interpreted, reasoning } = result.summary;
  return [
    `${sourced} sourced, ${interpreted} interpreted, ${reasoning} AI reasoning (model: ${result.model}).`,
    ...lines,
  ].join("\n");
}

/** Builds the MCP server with its one tool. The model comes from the environment, set by the client. */
export function createServer(getModel: () => ModelAdapter, version = "0.0.0"): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version });

  server.registerTool(
    "label_answer",
    {
      title: "Label an AI answer by its sources",
      description:
        "Labels every sentence of an answer as sourced (a source states it), interpreted (follows from the sources but isn't stated) or AI reasoning (no source supports it, or a source contradicts it), with the supporting quote. Checks only against the sources given; it is not a fact-checker.",
      inputSchema: {
        answer: z.string().min(1).describe("The answer text to label."),
        sources: z
          .array(
            z.object({
              id: z.string().min(1).describe("Unique id for this source."),
              title: z.string().optional(),
              url: z.string().optional(),
              text: z.string().describe("The full text the answer was built from."),
            }),
          )
          .min(1)
          .describe("The documents the answer was built from."),
        language: z.enum(["en", "de", "auto"]).optional().describe("Default: auto."),
      },
    },
    async ({ answer, sources, language }) => {
      try {
        const result = await labelAnswer({
          answer,
          sources: sources.map((s) => ({
            id: s.id,
            text: s.text,
            ...(s.title ? { title: s.title } : {}),
            ...(s.url ? { url: s.url } : {}),
          })),
          model: getModel(),
          options: { language: language ?? "auto" },
        });
        return {
          content: [
            { type: "text", text: summarizeResult(result) },
            { type: "text", text: JSON.stringify(result) },
          ],
        };
      } catch (error) {
        return {
          isError: true,
          content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }],
        };
      }
    },
  );

  return server;
}
