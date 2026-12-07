import { Router } from "express";
import { createSessionToken, hashSessionToken, parseCookie, sessionCookie, clearSessionCookie, verifyPassword, hashPassword, requireUser } from "./auth-security.js";
import { writeAuditEvent } from "./audit-log.js";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 8;
const MAX_TRACKED_IPS = 10_000;
const attempts = new Map();
const DUMMY_PASSWORD_HASH = await hashPassword("dummy-credential-check-never-valid");

function limited(ip) {
  const now = Date.now();
  const entry = attempts.get(ip);
  if (!entry || entry.until <= now) {
    if (attempts.size >= MAX_TRACKED_IPS) {
      for (const [trackedIp, tracked] of attempts) {
        if (tracked.until <= now) attempts.delete(trackedIp);
      }
      // Bound memory even if an attacker rotates source IPs during the window.
      if (attempts.size >= MAX_TRACKED_IPS) attempts.delete(attempts.keys().next().value);
    }
    attempts.set(ip, { count: 1, until: now + WINDOW_MS });
    return false;
  }
  entry.count += 1;
  return entry.count > MAX_ATTEMPTS;
}

export function createAuthRouter({ pool, config }) {
  const router = Router();
  const secure = process.env.NODE_ENV === "production";
  const allowedOrigins = config.webOrigin.split(",").map(x => x.trim());

  router.post("/login", async (req, res, next) => {
    try {
      const origin = req.get("origin");
      if (!origin || !allowedOrigins.includes(origin)) return res.status(403).json({ error: "Origine non autorizzata" });
      if (limited(req.ip)) return res.status(429).json({ error: "Troppi tentativi. Riprova più tardi." });
      const email = String(req.body?.email ?? "").trim().toLowerCase();
      const password = req.body?.password;
      if (!email || typeof password !== "string" || password.length > 256) {
        return res.status(401).json({ error: "Credenziali non valide" });
      }
      const result = await pool.query(
        "SELECT id, email, display_name, password_hash FROM app_users WHERE email = $1 AND status = 'active'",
        [email]
      );
      const user = result.rows[0];
      // A fixed-cost dummy verification reduces account-enumeration timing differences.
      let valid = false;
      if (user) {
        valid = await verifyPassword(password, user.password_hash);
      } else {
        await verifyPassword(password, DUMMY_PASSWORD_HASH);
      }
      if (!valid) return res.status(401).json({ error: "Credenziali non valide" });
      const token = createSessionToken();
      const tokenHash = hashSessionToken(token);
      await pool.query(
        "INSERT INTO auth_sessions (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '8 hours')",
        [user.id, tokenHash]
      );
      res.set("Set-Cookie", sessionCookie(token, { secure }));
      return res.json({ user: { id: user.id, email: user.email, displayName: user.display_name } });
    } catch (error) { next(error); }
  });

  router.post("/logout", async (req, res, next) => {
    try {
      const origin = req.get("origin");
      if (!origin || !allowedOrigins.includes(origin)) return res.status(403).json({ error: "Origine non autorizzata" });
      const token = parseCookie(req.get("cookie"), "turni_session");
      if (token) await pool.query("UPDATE auth_sessions SET revoked_at = now() WHERE token_hash = $1 AND revoked_at IS NULL", [hashSessionToken(token)]);
      res.set("Set-Cookie", clearSessionCookie({ secure }));
      return res.status(204).end();
    } catch (error) { next(error); }
  });

  router.post("/logout-all", requireUser(pool), async (req, res, next) => {
    const origin = req.get("origin");
    if (!origin || !allowedOrigins.includes(origin)) return res.status(403).json({ error: "Origine non autorizzata" });
    let client;
    try {
      client = await pool.connect();
      await client.query("BEGIN");
      const revoked = await client.query(
        "UPDATE auth_sessions SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL AND expires_at > now()",
        [req.user.id]
      );
      await writeAuditEvent(client, {
        actorUserId: req.user.id,
        eventType: "auth.sessions_revoked",
        entityType: "app_user",
        entityId: req.user.id,
        metadata: { revokedSessions: revoked.rowCount }
      });
      await client.query("COMMIT");
      res.set("Set-Cookie", clearSessionCookie({ secure }));
      return res.status(204).end();
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      next(error);
    } finally {
      client?.release();
    }
  });

  router.get("/me", async (req, res, next) => {
    try {
      const token = parseCookie(req.get("cookie"), "turni_session");
      if (!token || token.length > 256) return res.status(401).json({ error: "Sessione richiesta" });
      const result = await pool.query(
        `SELECT u.id, u.email, u.display_name FROM auth_sessions s JOIN app_users u ON u.id=s.user_id
         WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND u.status='active'`,
        [hashSessionToken(token)]
      );
      if (!result.rowCount) return res.status(401).json({ error: "Sessione non valida o scaduta" });
      const u = result.rows[0];
      return res.json({ user: { id: u.id, email: u.email, displayName: u.display_name } });
    } catch (error) { next(error); }
  });
  return router;
}
