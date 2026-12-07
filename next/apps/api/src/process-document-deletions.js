import "dotenv/config";
import pg from "pg";
import { createPdfStorage } from "./document-storage.js";
import { config } from "./config.js";

const STORAGE_KEY_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.pdf$/i;

export async function processDocumentDeletions({ pool, storageDir, backupDir = null, backupStorageDir = null, storage = null, storageProvider = "local", supabaseUrl, supabaseServiceRoleKey, supabaseStorageBucket, limit = 25 }) {\n  const pdfStorage = storage ?? createPdfStorage({ storageProvider, storageDir, backupStorageDir: backupStorageDir ?? backupDir, supabaseUrl, supabaseServiceRoleKey, supabaseStorageBucket });
  let processed = 0;
  for (let index = 0; index < limit; index += 1) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query(
        `SELECT id, document_id, storage_key FROM document_deletion_jobs
         ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1`
      );
      if (!result.rowCount) {
        await client.query("COMMIT");
        break;
      }
      const job = result.rows[0];
      if (!STORAGE_KEY_PATTERN.test(job.storage_key)) {
        await client.query(
          "UPDATE document_deletion_jobs SET attempts = attempts + 1, last_error_code = 'INVALID_STORAGE_KEY', updated_at = now() WHERE id = $1",
          [job.id]
        );
        await client.query("COMMIT");
        processed += 1;
        continue;
      }
      let storageError = null;
      try { await pdfStorage.remove(job.storage_key); } catch (error) { storageError = error; }
      if (storageError) {
        await client.query(
          "UPDATE document_deletion_jobs SET attempts = attempts + 1, last_error_code = $2, updated_at = now() WHERE id = $1",
          [job.id, /^[A-Z0-9_]+$/.test(storageError.code ?? "") ? storageError.code : "STORAGE_ERROR"]
        );
        await client.query("COMMIT");
        processed += 1;
        continue;
      }
      await client.query(
        "DELETE FROM source_documents WHERE id = $1 AND status = 'deleting'",
        [job.document_id]
      );
      await client.query("DELETE FROM document_deletion_jobs WHERE id = $1", [job.id]);
      await client.query("COMMIT");
      processed += 1;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }
  return processed;
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  if (!config.databaseUrl) throw new Error("DATABASE_URL non configurato");
  const pool = new pg.Pool({ connectionString: config.databaseUrl });
  try {
    const processed = await processDocumentDeletions({ pool, ...config });
    process.stdout.write(`Operazioni di cancellazione elaborate: ${processed}\\n`);
  } finally {
    await pool.end();
  }
}
