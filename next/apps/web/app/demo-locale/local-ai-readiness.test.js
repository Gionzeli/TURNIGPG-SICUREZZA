import test from "node:test";
import assert from "node:assert/strict";
import { inspectLocalAiEnvironment, formatBytes, LOCAL_AI_MODEL } from "./local-ai-readiness.js";

test("requires a secure context and WebGPU before attempting local browser AI", async () => {
  const result = await inspectLocalAiEnvironment({
    isSecureContext: true,
    navigator: { gpu: {} }
  });
  assert.equal(result.canAttemptBrowserModel, true);
  assert.equal(result.webGpuAvailable, true);
});

test("does not claim compatibility when WebGPU is missing", async () => {
  const result = await inspectLocalAiEnvironment({
    isSecureContext: true,
    navigator: {}
  });
  assert.equal(result.canAttemptBrowserModel, false);
});

test("reports local browser storage without sending data anywhere", async () => {
  const result = await inspectLocalAiEnvironment({
    isSecureContext: true,
    navigator: {
      gpu: {},
      storage: { estimate: async () => ({ quota: 4_000_000_000, usage: 500_000_000 }) }
    }
  });
  assert.deepEqual(result.storage, { quotaBytes: 4_000_000_000, usageBytes: 500_000_000 });
  assert.equal(result.modelBytes, LOCAL_AI_MODEL.approximateBytes);
});

test("handles unavailable storage estimates", async () => {
  const result = await inspectLocalAiEnvironment({
    isSecureContext: true,
    navigator: { gpu: {}, storage: { estimate: async () => { throw new Error("blocked"); } } }
  });
  assert.equal(result.storage, null);
  assert.equal(result.storageError, true);
});

test("formats model size for the user", () => {
  assert.equal(formatBytes(LOCAL_AI_MODEL.approximateBytes), "2.18 GB");
  assert.equal(formatBytes(null), "non disponibile");
});
