# @wherefromtech/mcp

MCP server for [Wherefrom](https://wherefrom.tech). Gives any MCP client a `label_answer` tool that
labels every sentence of an answer as **sourced**, **interpreted** or **AI reasoning**, with the
quote behind it, checked only against the sources you pass.

```json
{
  "mcpServers": {
    "wherefrom": {
      "command": "npx",
      "args": ["-y", "@wherefromtech/mcp"],
      "env": {
        "WHEREFROM_MODEL": "openai/gpt-4.1-mini",
        "OPENROUTER_API_KEY": "your key"
      }
    }
  }
}
```

| Variable                                                    | Meaning                                                                       |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `WHEREFROM_MODEL`                                           | Model id (required)                                                           |
| `WHEREFROM_PROVIDER`                                        | `openrouter` (default), `openai`, `anthropic`, `ollama`, `lmstudio`, `custom` |
| `WHEREFROM_BASE_URL`                                        | Server URL for `custom` or non-default local servers                          |
| `OPENROUTER_API_KEY`, `OPENAI_API_KEY`, `ANTHROPIC_API_KEY` | Key for the chosen provider                                                   |

MIT licensed. No telemetry.
