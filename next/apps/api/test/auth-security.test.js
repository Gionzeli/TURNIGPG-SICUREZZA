import test from "node:test";
import assert from "node:assert/strict";
import {
  clearSessionCookie,
  createSessionToken,
  hashPassword,
  hashSessionToken,
  parseCookie,
  sessionCookie,
  verifyPassword
} from "../src/auth-security.js";

test("password hashes use scrypt and verify only matching passwords", async () => {
  const encoded = await hashPassword("UnaPasswordMoltoLunga!2026");
  assert.match(encoded, /^scrypt\$16384\$8\$1\$/);
  assert.equal(await verifyPassword("UnaPasswordMoltoLunga!2026", encoded), true);
  assert.equal(await verifyPassword("password errata", encoded), false);
  assert.equal(await verifyPassword("x", "invalid"), false);
});

test("password policy rejects short values", async () => {
  await assert.rejects(() => hashPassword("short"), /almeno 12/);
});

test("session token is opaque and stored as a one-way digest", () => {
  const token = createSessionToken();
  assert.ok(token.length >= 40);
  assert.notEqual(hashSessionToken(token), token);
  assert.equal(hashSessionToken(token), hashSessionToken(token));
  assert.notEqual(hashSessionToken(token), hashSessionToken(createSessionToken()));
});

test("cookie parser handles named cookie and absent cookie", () => {
  assert.equal(parseCookie("other=abc; turni_session=token%2Bvalue", "turni_session"), "token+value");
  assert.equal(parseCookie("other=abc", "turni_session"), null);
  assert.equal(parseCookie(null, "turni_session"), null);
});

test("session cookie is HttpOnly, SameSite=Lax and Secure by default", () => {
  const cookie = sessionCookie("opaque");
  assert.match(cookie, /HttpOnly/);
  assert.match(cookie, /SameSite=Lax/);
  assert.match(cookie, /Secure/);
  assert.match(clearSessionCookie(), /Max-Age=0/);
});
