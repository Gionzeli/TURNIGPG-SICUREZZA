import test from "node:test";
import assert from "node:assert/strict";
import { requireConfiguredLocalApiAccess } from "../lib/local-prototype-guard.js";

const envKeys = ["NODE_ENV", "ALLOW_UNAUTHENTICATED_LOCAL_ACCESS", "API_BASE_URL", "API_TOKEN"];
const original = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));

test.after(() => {
  for (const key of envKeys) {
    if (original[key] === undefined) delete process.env[key];
    else process.env[key] = original[key];
  }
});

function clearConfig() {
  for (const key of envKeys) delete process.env[key];
}

test("proxy blocked by default when server credentials are missing", () => {
  clearConfig();
  process.env.NODE_ENV = "development";
  assert.equal(requireConfiguredLocalApiAccess().status, 503);
});

test("explicit local prototype switch enables only development mode", () => {
  clearConfig();
  process.env.NODE_ENV = "development";
  process.env.ALLOW_UNAUTHENTICATED_LOCAL_ACCESS = "true";
  assert.equal(requireConfiguredLocalApiAccess(), null);
});

test("production never accepts the unauthenticated local switch", () => {
  clearConfig();
  process.env.NODE_ENV = "production";
  process.env.ALLOW_UNAUTHENTICATED_LOCAL_ACCESS = "true";
  assert.equal(requireConfiguredLocalApiAccess().status, 503);
});

test("server-side configured API proxy requires a strong token", () => {
  clearConfig();
  process.env.NODE_ENV = "production";
  process.env.API_BASE_URL = "http://api.internal:4000";
  process.env.API_TOKEN = "short";
  assert.equal(requireConfiguredLocalApiAccess().status, 503);
  process.env.API_TOKEN = "a".repeat(48);
  assert.equal(requireConfiguredLocalApiAccess(), null);
});
