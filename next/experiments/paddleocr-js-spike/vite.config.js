import { defineConfig } from "vite";

export default defineConfig({
  optimizeDeps: {
    // Pre-bundle CommonJS/UMD dependencies used by the SDK as browser ESM.
    // Keep the SDK itself external so its worker URL remains intact.
    include: ["clipper-lib", "@techstark/opencv-js"],
    exclude: ["@paddleocr/paddleocr-js"]
  },
  worker: {
    format: "es"
  }
});
