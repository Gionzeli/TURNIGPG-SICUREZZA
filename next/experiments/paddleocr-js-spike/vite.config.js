import { defineConfig } from "vite";

export default defineConfig({
  optimizeDeps: {
    exclude: ["@paddleocr/paddleocr-js"]
  },
  worker: {
    format: "es"
  }
});
