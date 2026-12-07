import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, access, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { processDocumentDeletions } from "../src/process-document-deletions.js";

test("deletion worker removes both the original and backup PDF copies", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "turni-delete-backup-"));
  const primary = path.join(root, "primary");
  const backup = path.join(root, "backup-volume");
  const storageKey = "00000000-0000-4000-8000-000000000001.pdf";
  await Promise.all([mkdir(primary), mkdir(backup)]);
  await Promise.all([
    writeFile(path.join(primary, storageKey), "%PDF-primary"),
    writeFile(path.join(backup, storageKey), "%PDF-backup")
  ]);
  let jobReturned = false;
  const client = {
    async query(sql) {
      if (sql.includes("SELECT id, document_id, storage_key FROM document_deletion_jobs")) {
        if (jobReturned) return { rowCount: 0, rows: [] };
        jobReturned = true;
        return { rowCount: 1, rows: [{ id: "job-id", document_id: "doc-id", storage_key: storageKey }] };
      }
      return { rowCount: 1, rows: [] };
    },
    release() {}
  };
  const pool = { connect: async () => client };
  try {
    assert.equal(await processDocumentDeletions({ pool, storageDir: primary, backupDir: backup, limit: 2 }), 1);
    await assert.rejects(access(path.join(primary, storageKey)), { code: "ENOENT" });
    await assert.rejects(access(path.join(backup, storageKey)), { code: "ENOENT" });
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
