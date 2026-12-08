export const LOCAL_AI_MODEL = Object.freeze({
  name: "Gemma 4 E2B (build browser)",
  approximateBytes: 2_341_000_000
});

export async function inspectLocalAiEnvironment(scope = globalThis) {
  const navigatorRef = scope?.navigator;
  const secureContext = scope?.isSecureContext === true;
  const webGpuAvailable = Boolean(navigatorRef?.gpu);
  let storage = null;
  let storageError = false;

  if (typeof navigatorRef?.storage?.estimate === "function") {
    try {
      const estimate = await navigatorRef.storage.estimate();
      storage = {
        quotaBytes: Number.isFinite(estimate?.quota) ? estimate.quota : null,
        usageBytes: Number.isFinite(estimate?.usage) ? estimate.usage : null
      };
    } catch {
      storageError = true;
    }
  }

  return {
    secureContext,
    webGpuAvailable,
    storage,
    storageError,
    modelBytes: LOCAL_AI_MODEL.approximateBytes,
    canAttemptBrowserModel: secureContext && webGpuAvailable
  };
}

export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return "non disponibile";
  if (bytes >= 1024 ** 3) return (bytes / (1024 ** 3)).toFixed(2) + " GB";
  return Math.round(bytes / (1024 ** 2)) + " MB";
}
