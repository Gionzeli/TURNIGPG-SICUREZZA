import { defineConfig } from "vite";

export default defineConfig({
  optimizeDeps: {
    // The SDK stays external so its worker URL remains intact. Its
    // CommonJS clipper-lib dependency must be pre-bundled for browser ESM.
    include: ["clipper-lib"],
    exclude: ["@paddleocr/paddleocr-js"]
  },
  worker: {
    format: "es"
  }
});
