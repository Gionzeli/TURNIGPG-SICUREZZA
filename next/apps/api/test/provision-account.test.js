import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAccountInput, provisionAccount } from "../src/provision-account.js";
import { verifyPassword } from "../src/auth-security.js";

const valid = {
  email: "  Operatore@Esempio.it ",
  displayName: " Operatore Turni ",
  password: "PasswordSicura!2026"
};

test("account input is normalized and validated", () => {
  assert.deepEqual(normalizeAccountInput(valid), {
    email: "operatore@esempio.it",
    displayName: "Operatore Turni",
    password: valid.password
  });
  assert.throws(() => normalizeAccountInput({ ...valid, email: "non-email" }), /email non valido/);
  assert.throws(() => normalizeAccountInput({ ...valid, displayName: " " }), /nome visualizzato/);
  assert.throws(() => normalizeAccountInput({ ...valid, password: "breve" }), /password/);
});

test("provisioning stores a password hash and creates active account", async () => {
  let captured;
  const pool = {
    async query(sql, values) {
      captured = { sql, values };
      return { rows: [{ id: "user-1", email: values[0], display_name: values[2], status: "active" }] };
    }
  };
  const created = await provisionAccount({ pool, input: valid });
  assert.equal(created.id, "user-1");
  assert.match(captured.sql, /INSERT INTO app_users/);
  assert.equal(captured.values[0], "operatore@esempio.it");
  assert.equal(captured.values[2], "Operatore Turni");
  assert.notEqual(captured.values[1], valid.password);
  assert.equal(await verifyPassword(valid.password, captured.values[1]), true);
});

test("duplicate email is reported without exposing database details", async () => {
  const pool = { async query() { throw Object.assign(new Error("unique index detail"), { code: "23505" }); } };
  await assert.rejects(
    () => provisionAccount({ pool, input: valid }),
    error => error.message === "Esiste già un account con questa email"
  );
});
