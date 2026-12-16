import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

test("gli allegati restano separati tra account e i backup sono vincolati all'UID", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:8000/", { waitUntil: "domcontentloaded" });
    const result = await page.evaluate(async () => {
      const store = await import("/src/storage/skill-document-store.mjs");
      const source = new File(["PDF sample for browser test"], "porto-armi.pdf", { type: "application/pdf" });
      await store.saveSkillDocument("account-a", "same-document-id", source);
      const savedA = await store.getSkillDocument("account-a", "same-document-id");
      const visibleToB = await store.getSkillDocument("account-b", "same-document-id");
      const exported = await store.exportSkillDocuments("account-a", ["same-document-id"]);
      let crossAccountRestoreBlocked = false;
      try { await store.restoreSkillDocuments("account-b", exported); }
      catch (error) { crossAccountRestoreBlocked = /altro account/.test(error.message); }
      await store.deleteSkillDocument("account-a", "same-document-id");
      const missingA = await store.getSkillDocument("account-a", "same-document-id");
      const stillMissingB = await store.getSkillDocument("account-b", "same-document-id");
      await store.restoreSkillDocuments("account-a", exported);
      const restoredA = await store.getSkillDocument("account-a", "same-document-id");
      const restoredText = await restoredA.blob.text();
      await store.deleteSkillDocument("account-a", "same-document-id");
      return {
        savedName: savedA.name,
        savedText: await savedA.blob.text(),
        isolatedFromB: visibleToB === undefined,
        crossAccountRestoreBlocked,
        missingAfterDelete: missingA === undefined,
        otherAccountStillIsolated: stillMissingB === undefined,
        restoredText
      };
    });
    assert.equal(result.savedName, "porto-armi.pdf");
    assert.equal(result.savedText, "PDF sample for browser test");
    assert.equal(result.isolatedFromB, true);
    assert.equal(result.crossAccountRestoreBlocked, true);
    assert.equal(result.missingAfterDelete, true);
    assert.equal(result.otherAccountStillIsolated, true);
    assert.equal(result.restoredText, "PDF sample for browser test");
  } finally {
    await browser.close();
  }
});
