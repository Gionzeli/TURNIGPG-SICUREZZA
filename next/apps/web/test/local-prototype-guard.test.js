import test from "node:test";
import assert from "node:assert/strict";
import { requireLocalPrototypeAccess } from "../lib/local-prototype-guard.js";

const originalNodeEnv = process.env.NODE_ENV;
const originalFlag = process.env.ALLOW_UNAUTHENTICATED_LOCAL_ACCESS;

test.after(() => {
  if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
  else process.env.NODE_ENV = originalNodeEnv;
  if (originalFlag === undefined) delete process.env.ALLOW_UNAUTHENTICATED_LOCAL_ACCESS;
  else process.env.ALLOW_UNAUTHENTICATED_LOCAL_ACCESS = originalFlag;
});

test("prototype routes are disabled unless explicitly enabled", () => {
  process.env.NODE_ENV = "development";
  delete process.env.ALLOW_UNAUTHENTICATED_LOCAL_ACCESS;
  const response = requireLocalPrototypeAccess();
  assert.equal(response.status, 503);
});

test("prototype routes can be enabled in explicit local development only", () => {
  process.env.NODE_ENV = "development";
  process.env.ALLOW_UNAUTHENTICATED_LOCAL_ACCESS = "true";
  assert.equal(requireLocalPrototypeAccess(), null);
});

test("prototype routes remain disabled in production even if the flag is true", () => {
  process.env.NODE_ENV = "production";
  process.env.ALLOW_UNAUTHENTICATED_LOCAL_ACCESS = "true";
  const response = requireLocalPrototypeAccess();
  assert.equal(response.status, 503);
});
