import { readFileSync } from "node:fs";
import { defineConfig } from "vitest/config";

const core = JSON.parse(
  readFileSync(new URL("./packages/core/package.json", import.meta.url), "utf8"),
);

export default defineConfig({
  define: {
    __WHEREFROM_VERSION__: JSON.stringify(core.version),
  },
  test: {
    include: ["packages/*/test/**/*.test.ts", "packages/*/test/**/*.test.tsx"],
    environment: "node",
  },
});
