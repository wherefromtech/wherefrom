import react from "@astrojs/react";
import { defineConfig } from "astro/config";

export default defineConfig({
  site: "https://wherefrom.tech",
  integrations: [react()],
  output: "static",
  trailingSlash: "ignore",
  build: { format: "directory" },
});
