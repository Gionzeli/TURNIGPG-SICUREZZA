import { defineConfig } from "vite";

export default defineConfig({
  // Publish this experiment under the repository Pages URL without
  // changing routes or assets used by the main Turni GPG PWA.
  base: "/TURNIGPG-SICUREZZA/ocr-prova/",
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
