import { defineConfig } from "vite";

// Keep the demo bundle out of `dist/`, which holds the published library build.
export default defineConfig({
  build: {
    outDir: "../dist-demo",
    emptyOutDir: true,
  },
});