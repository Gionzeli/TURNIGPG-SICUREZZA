import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright";

test("gli allegati restano separati tra account, i backup sono vincolati all'UID e i vecchi file restano recuperabili", async () => {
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

      const legacyDb = await new Promise((resolve, reject) => {
        const request = indexedDB.open("turnigpg-private-documents-v1", 1);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains("documents")) request.result.createObjectStore("documents", { keyPath: "id" });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const legacyBlob = new Blob(["legacy document"], { type: "application/pdf" });
      await new Promise((resolve, reject) => {
        const tx = legacyDb.transaction("documents", "readwrite");
        tx.objectStore("documents").put({
          id: "legacy-shared-doc", name: "vecchio-decreto.pdf", type: "application/pdf",
          size: legacyBlob.size, blob: legacyBlob
        });
        tx.oncomplete = resolve;
        tx.onerror = () => reject(tx.error);
      });
      legacyDb.close();
      const legacyNotVisibleBeforeRecovery = await store.getSkillDocument("account-a", "legacy-shared-doc");
      const legacyVisibleToOtherAccount = await store.getSkillDocument("account-b", "legacy-shared-doc");
      const recovered = await store.recoverLegacySkillDocument("account-a", "legacy-shared-doc");
      const recoveredDocument = await store.getSkillDocument("account-a", "legacy-shared-doc");
      const legacyExport = await store.exportSkillDocuments("account-a", ["legacy-shared-doc"]);
      const legacyStillPresent = await store.getLegacySkillDocumentForRecovery?.("legacy-shared-doc");
      return {
        savedName: savedA.name,
        savedText: await savedA.blob.text(),
        isolatedFromB: visibleToB == null,
        crossAccountRestoreBlocked,
        missingAfterDelete: missingA == null,
        otherAccountStillIsolated: stillMissingB == null,
        restoredText,
        legacyNotVisibleBeforeRecovery: legacyNotVisibleBeforeRecovery == null,
        legacyNotVisibleToOtherAccount: legacyVisibleToOtherAccount == null,
        recoveryStatus: recovered.status,
        recoveredText: await recoveredDocument?.blob?.text(),
        legacyBackupOwner: legacyExport[0]?.ownerId,
        legacyPreserved: legacyStillPresent?.legacySharedStore === true
      };
    });
    assert.equal(result.savedName, "porto-armi.pdf");
    assert.equal(result.savedText, "PDF sample for browser test");
    assert.equal(result.isolatedFromB, true);
    assert.equal(result.crossAccountRestoreBlocked, true);
    assert.equal(result.missingAfterDelete, true);
    assert.equal(result.otherAccountStillIsolated, true);
    assert.equal(result.restoredText, "PDF sample for browser test");
    assert.equal(result.legacyNotVisibleBeforeRecovery, true);
    assert.equal(result.legacyNotVisibleToOtherAccount, true);
    assert.equal(result.recoveryStatus, "recovered");
    assert.equal(result.recoveredText, "legacy document");
    assert.equal(result.legacyBackupOwner, "account-a");
    assert.equal(result.legacyPreserved, true);
  } finally {
    await browser.close();
  }
});

test("il ripristino non sovrascrive collisioni e il rollback rimuove soltanto gli allegati creati", async () => {
  const browser = await chromium.launch({ headless: true });
  try {
    const page = await browser.newPage();
    await page.goto("http://127.0.0.1:8000/", { waitUntil: "domcontentloaded" });
    const result = await page.evaluate(async () => {
      const store = await import("/src/storage/skill-document-store.mjs");
      const toBackup = async (id, text) => {
        const bytes = new TextEncoder().encode(text);
        let binary = "";
        for (const byte of bytes) binary += String.fromCharCode(byte);
        return { id, ownerId: "restore-safety", name: id + ".pdf", type: "application/pdf", size: bytes.length, data: btoa(binary) };
      };
      await store.saveSkillDocument("restore-safety", "collision", new File(["original"], "collision.pdf", { type: "application/pdf" }));
      let collisionRejected = false;
      try { await store.restoreSkillDocuments("restore-safety", [await toBackup("collision", "different")]); }
      catch (error) { collisionRejected = /nessun documento è stato sovrascritto/.test(error.message); }
      const original = await store.getSkillDocument("restore-safety", "collision");
      const inserted = await store.restoreSkillDocuments("restore-safety", [await toBackup("new-attachment", "new bytes")]);
      const insertedRecord = await store.getSkillDocument("restore-safety", "new-attachment");
      const removed = await store.removeRestoredSkillDocuments("restore-safety", inserted.created);
      const afterRollback = await store.getSkillDocument("restore-safety", "new-attachment");
      const retained = await store.restoreSkillDocuments("restore-safety", [await toBackup("keep-attachment", "keep bytes")]);
      const keepResult = await store.removeRestoredSkillDocuments("restore-safety", retained.created, ["keep-attachment"]);
      const kept = await store.getSkillDocument("restore-safety", "keep-attachment");
      await store.deleteSkillDocument("restore-safety", "collision");
      await store.deleteSkillDocument("restore-safety", "keep-attachment");
      return {
        collisionRejected,
        originalText: await original.blob.text(),
        insertedCreated: inserted.created.length,
        insertedText: await insertedRecord.blob.text(),
        removed,
        removedAfterRollback: afterRollback == null,
        keepResult,
        keptText: await kept.blob.text()
      };
    });
    assert.equal(result.collisionRejected, true);
    assert.equal(result.originalText, "original");
    assert.equal(result.insertedCreated, 1);
    assert.equal(result.insertedText, "new bytes");
    assert.equal(result.removed, 1);
    assert.equal(result.removedAfterRollback, true);
    assert.equal(result.keepResult, 0);
    assert.equal(result.keptText, "keep bytes");
  } finally {
    await browser.close();
  }
});
