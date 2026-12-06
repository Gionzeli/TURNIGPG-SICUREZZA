import test from "node:test";
import assert from "node:assert/strict";
import request from "supertest";
import express from "express";
import { createAuthRouter } from "../src/auth-routes.js";
import { hashPassword, hashSessionToken } from "../src/auth-security.js";

test("login issues opaque cookie, /me resolves it and logout revokes it", async () => {
  const passwordHash = await hashPassword("UnaPasswordMoltoLunga!2026");
  const sessions = new Map();
  const user = { id: "u-1", email: "test@example.com", display_name: "Utente Test", password_hash: passwordHash };
  const pool = {
    async query(sql, params) {
      if (sql.includes("FROM app_users WHERE email")) return { rowCount: 1, rows: [user] };
      if (sql.includes("INSERT INTO auth_sessions")) {
        sessions.set(params[1], { user_id: params[0], expires: Date.now() + 8 * 3600000, revoked: false });
        return { rowCount: 1, rows: [] };
      }
      if (sql.includes("FROM auth_sessions s JOIN app_users")) {
        const session = sessions.get(params[0]);
        if (!session || session.revoked || session.expires <= Date.now()) return { rowCount: 0, rows: [] };
        return { rowCount: 1, rows: [{ id: user.id, email: user.email, display_name: user.display_name }] };
      }
      if (sql.includes("UPDATE auth_sessions SET revoked_at")) {
        const session = sessions.get(params[0]); if (session) session.revoked = true;
        return { rowCount: session ? 1 : 0, rows: [] };
      }
      throw new Error("Unexpected SQL in auth test");
    }
  };
  const app = express(); app.use(express.json());
  app.use("/api/auth", createAuthRouter({ pool, config: { webOrigin: "http://localhost:3000" } }));
  const login = await request(app).post("/api/auth/login").set("Origin", "http://localhost:3000")
    .send({ email: "TEST@example.com", password: "UnaPasswordMoltoLunga!2026" }).expect(200);
  assert.equal(login.body.user.email, user.email);
  const cookie = login.headers["set-cookie"][0].split(";")[0];
  const token = decodeURIComponent(cookie.split("=")[1]);
  assert.ok(sessions.has(hashSessionToken(token)));
  await request(app).get("/api/auth/me").set("Cookie", cookie).expect(200);
  await request(app).post("/api/auth/logout").set("Origin", "http://localhost:3000").set("Cookie", cookie).expect(204);
  await request(app).get("/api/auth/me").set("Cookie", cookie).expect(401);
});

test("login rejects foreign origins and wrong credentials", async () => {
  const pool = { async query() { return { rowCount: 0, rows: [] }; } };
  const app = express(); app.use(express.json());
  app.use("/api/auth", createAuthRouter({ pool, config: { webOrigin: "http://localhost:3000" } }));
  await request(app).post("/api/auth/login").set("Origin", "https://evil.example").send({ email: "a", password: "b" }).expect(403);
  await request(app).post("/api/auth/login").set("Origin", "http://localhost:3000").send({ email: "a", password: "b" }).expect(401);
});
