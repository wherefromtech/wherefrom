import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/server.ts", "src/tool.ts"],
  format: ["esm"],
  dts: { entry: "src/tool.ts" },
  clean: true,
  target: "node20",
});
