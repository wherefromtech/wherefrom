---
"@wherefromtech/core": patch
"@wherefromtech/cli": patch
---

Local models through LM Studio work again: the CLI no longer sends a `json_object` response format to LM Studio, which rejects it. For servers without schema support (`responseFormat: "json_object"` or `"none"`), the JSON Schema is now spelled out in the system message, and thinking blocks in a reply are ignored when reading the JSON.
