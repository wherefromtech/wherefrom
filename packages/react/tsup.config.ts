import { copyFileSync } from "node:fs";
import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm", "cjs"],
  dts: true,
  sourcemap: true,
  clean: true,
  target: "es2022",
  external: ["react", "react/jsx-runtime", "@wherefromtech/core"],
  esbuildOptions(options) {
    options.jsx = "automatic";
  },
  // Ship the stylesheet as-is; done here rather than with `cp` so the build runs on Windows too.
  onSuccess: async () => copyFileSync("src/styles.css", "dist/styles.css"),
});
