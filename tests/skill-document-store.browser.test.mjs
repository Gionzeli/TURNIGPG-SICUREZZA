import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

test("IndexedDB stores, exports, restores and deletes private GPG scans", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:8000/", { waitUntil: "domcontentloaded" });
    const result = await page.evaluate(async () => {
      const store = await import("/src/storage/skill-document-store.mjs");
      const source = new File(["PDF sample for browser test"], "porto-armi.pdf", { type: "application/pdf" });
      await store.saveSkillDocument("browser-test-doc", source);
      const saved = await store.getSkillDocument("browser-test-doc");
      const exported = await store.exportSkillDocuments(["browser-test-doc"]);
      await store.deleteSkillDocument("browser-test-doc");
      const restored = await store.restoreSkillDocuments(exported);
      const reopened = await store.getSkillDocument("browser-test-doc");
      const restoredText = await reopened.blob.text();
      await store.deleteSkillDocument("browser-test-doc");
      return {
        savedName: saved.name,
        savedText: await saved.blob.text(),
        exportedCount: exported.length,
        restoredCount: restored.length,
        restoredText,
        missingAfterDelete: await store.getSkillDocument("browser-test-doc")
      };
    });
    assert.equal(result.savedName, "porto-armi.pdf");
    assert.equal(result.savedText, "PDF sample for browser test");
    assert.equal(result.exportedCount, 1);
    assert.equal(result.restoredCount, 1);
    assert.equal(result.restoredText, "PDF sample for browser test");
    assert.equal(result.missingAfterDelete, undefined);
  } finally {
    await browser.close();
  }
});
