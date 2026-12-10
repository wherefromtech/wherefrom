#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createModel, type Provider } from "@wherefromtech/cli";
import { VERSION } from "@wherefromtech/core";
import { createServer } from "./tool";

/**
 * Configuration comes from the environment the MCP client sets:
 *   WHEREFROM_MODEL     model id (required)
 *   WHEREFROM_PROVIDER  openrouter (default), openai, anthropic, ollama, lmstudio, custom
 *   WHEREFROM_BASE_URL  for custom or non-default local servers
 *   OPENROUTER_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY
 */
const getModel = () => {
  const model = process.env.WHEREFROM_MODEL;
  if (!model) throw new Error("Set WHEREFROM_MODEL in the MCP server's environment.");
  return createModel({
    provider: (process.env.WHEREFROM_PROVIDER ?? "openrouter") as Provider,
    model,
    ...(process.env.WHEREFROM_BASE_URL ? { baseURL: process.env.WHEREFROM_BASE_URL } : {}),
  });
};

const server = createServer(getModel, VERSION);
await server.connect(new StdioServerTransport());
