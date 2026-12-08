import pg from "pg";
import { readFile } from "node:fs/promises";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL non configurato");

const sqlFiles = [
  new URL("../../../infra/schema.sql", import.meta.url),
  new URL("../../../infra/migrations/004_user_ownership.sql", import.meta.url),
  new URL("../../../infra/migrations/005_account_scoped_entities.sql", import.meta.url),
  new URL("../../../infra/migrations/006_audit_events.sql", import.meta.url),
  new URL("../../../infra/migrations/007_document_deletion_queue.sql", import.meta.url)
];

const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
const client = await pool.connect();
try {
  await client.query("BEGIN");
  for (const file of sqlFiles) {
    const sql = await readFile(file, "utf8");
    await client.query(sql);
    process.stdout.write("Applicato: " + file.pathname.split("/").slice(-2).join("/") + "\n");
  }
  await client.query("COMMIT");
  process.stdout.write("Database Turni GPG inizializzato correttamente.\n");
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  process.stderr.write("Inizializzazione database non riuscita: " + error.message + "\n");
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
