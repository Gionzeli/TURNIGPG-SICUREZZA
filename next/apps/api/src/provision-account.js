import "dotenv/config";
import pg from "pg";
import { hashPassword } from "./auth-security.js";

export function normalizeAccountInput(input) {
  const email = typeof input?.email === "string" ? input.email.trim().toLowerCase() : "";
  const displayName = typeof input?.displayName === "string" ? input.displayName.trim() : "";
  const password = input?.password;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    throw new Error("Indirizzo email non valido");
  }
  if (displayName.length < 2 || displayName.length > 120) {
    throw new Error("Il nome visualizzato deve contenere da 2 a 120 caratteri");
  }
  if (typeof password !== "string" || password.length < 12 || password.length > 256) {
    throw new Error("La password deve contenere da 12 a 256 caratteri");
  }
  return { email, displayName, password };
}

export async function provisionAccount({ pool, input }) {
  const account = normalizeAccountInput(input);
  const passwordHash = await hashPassword(account.password);
  try {
    const result = await pool.query(
      `INSERT INTO app_users (email, password_hash, display_name, status)
       VALUES ($1, $2, $3, 'active')
       RETURNING id, email, display_name, status, created_at`,
      [account.email, passwordHash, account.displayName]
    );
    return result.rows[0];
  } catch (error) {
    if (error?.code === "23505") throw new Error("Esiste già un account con questa email");
    throw error;
  }
}

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error("DATABASE_URL non configurato");
  }
  let raw = "";
  for await (const chunk of process.stdin) {
    raw += chunk;
    if (raw.length > 8192) throw new Error("Input troppo grande");
  }
  let input;
  try { input = JSON.parse(raw); } catch { throw new Error("Inviare un oggetto JSON tramite stdin"); }
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  try {
    const user = await provisionAccount({ pool, input });
    process.stdout.write(JSON.stringify({
      id: user.id,
      email: user.email,
      displayName: user.display_name,
      status: user.status
    }) + "\\n");
  } finally {
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) {
  main().catch(error => {
    process.stderr.write(error.message + "\\n");
    process.exitCode = 1;
  });
}
