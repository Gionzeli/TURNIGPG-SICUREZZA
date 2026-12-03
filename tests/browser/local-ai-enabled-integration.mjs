import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const ROLES = ["pdfjs-browser","pdfjs-worker","tesseract-browser","tesseract-worker","tesseract-core","tesseract-ita","tesseract-eng","transformers-runtime","transformers-wasm","paddle-runtime","paddle-det-model","paddle-rec-model","paddle-wasm"];
const ENTRYPOINTS = {
  "pdfjs-browser": "vendor/pdfjs/pdf.min.js",
  "pdfjs-worker": "vendor/pdfjs/pdf.worker.min.js",
  "tesseract-browser": "vendor/tesseract/tesseract.min.js",
  "tesseract-worker": "vendor/tesseract/worker.min.js",
  "tesseract-ita": "vendor/tesseract/lang/ita.traineddata.gz",
  "tesseract-eng": "vendor/tesseract/lang/eng.traineddata.gz",
  "transformers-runtime": "vendor/transformers/transformers.min.js",
  "paddle-runtime": "vendor/paddle/paddleocr.bundle.js",
  "paddle-det-model": "vendor/paddle/models/PP-OCRv6_small_det.tar",
  "paddle-rec-model": "vendor/paddle/models/PP-OCRv6_small_rec.tar"
};
const MULTI_FILES = {
  "tesseract-core": ["vendor/tesseract/core/tesseract-core.wasm", "vendor/tesseract/core/tesseract-core-lstm.wasm"],
  "transformers-wasm": ["vendor/transformers/ort-wasm-simd-threaded.jsep.mjs", "vendor/transformers/ort-wasm-simd-threaded.jsep.wasm"],
  "paddle-wasm": ["vendor/paddle/ort/ort-wasm-simd-threaded.wasm"]
};
async function readServiceWorkerCacheAssets() {
  const source = await readFile(path.join(ROOT, "sw.js"), "utf8");
  const match = source.match(/const ASSETS=(\[[\s\S]*?\]);/);
  if (!match) throw new Error("Impossibile leggere l'elenco asset del Service Worker per la fixture browser.");
  const assets = JSON.parse(match[1]);
  if (new Set(assets).size !== assets.length) throw new Error("Il precache del Service Worker contiene percorsi duplicati.");
  return assets;
}

async function put(root, relative, content) {
  const target = path.join(root, relative);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, content);
}

export async function runLocalAIEnabledIntegration() {
  const temp = await mkdtemp(path.join(os.tmpdir(), "dsm-local-ai-sw-"));
  const browser = await chromium.launch({ headless: true });
  let server;
  try {
    await put(temp, "sw.js", await readFile(path.join(ROOT, "sw.js")));
    await put(temp, "local-ai-bootstrap.js", await readFile(path.join(ROOT, "local-ai-bootstrap.js")));

    const scripts = {
      [ENTRYPOINTS["pdfjs-browser"]]: "window.pdfjsLib = { synthetic: true };",
      [ENTRYPOINTS["tesseract-browser"]]: "window.Tesseract = { synthetic: true };",
      [ENTRYPOINTS["transformers-runtime"]]: 'export const env = { allowRemoteModels: true, allowLocalModels: false, localModelPath: "", backends: { onnx: { wasm: {} } } }; export async function pipeline() { return async () => []; }',
    };
    for (const [file, body] of Object.entries(scripts)) await put(temp, file, body);

    const files = [];
    for (const role of ROLES) {
      const paths = ENTRYPOINTS[role] ? [ENTRYPOINTS[role]] : MULTI_FILES[role] || [
        role === "tesseract-ita" ? "vendor/tesseract/lang/ita.traineddata.gz" :
        role === "tesseract-eng" ? "vendor/tesseract/lang/eng.traineddata.gz" :
        role === "tesseract-worker" ? "vendor/tesseract/worker.min.js" :
        role === "pdfjs-worker" ? "vendor/pdfjs/pdf.worker.min.js" : null
      ].filter(Boolean);
      for (const [index, assetPath] of paths.entries()) {
        const bytes = Buffer.from(scripts[assetPath] || `synthetic:${role}:${index}`);
        await put(temp, assetPath, bytes);
        files.push({
          role, path: assetPath, sizeBytes: bytes.length,
          sha256: createHash("sha256").update(bytes).digest("hex"),
          version: "synthetic-ci-1", license: "test-only", source: "synthetic fixture"
        });
      }
    }

    const modelFixture = Buffer.from("synthetic qwen model");
    await put(temp, "models/qwen2.5-0.5b-instruct/onnx/model_q4.onnx", modelFixture);
    const manifest = {
      schemaVersion: 1, enabled: true, mode: "bundled-offline",
      requiredRoles: ROLES, assets: files,
      model: { id: "qwen2.5-0.5b-instruct", path: "models/qwen2.5-0.5b-instruct",
        file: "models/qwen2.5-0.5b-instruct/onnx/model_q4.onnx", sizeBytes: modelFixture.length,
        sha256: createHash("sha256").update(modelFixture).digest("hex"), version: "synthetic",
        license: "Apache-2.0", source: "synthetic fixture" }
    };
    await put(temp, "local-ai-assets.json", JSON.stringify(manifest));
    const cacheAssets = await readServiceWorkerCacheAssets();
    for (const asset of cacheAssets) {
      const clean = asset.replace(/^\.\//, "").split("?")[0];
      if (!clean || clean === "local-ai-assets.json" || clean === "local-ai-bootstrap.js") continue;
      await put(temp, clean, clean === "index.html"
        ? '<!doctype html><meta charset="utf-8"><script type="module" src="/local-ai-bootstrap.js"></script><output id="result">loading</output>'
        : "synthetic cache fixture");
    }

    server = createServer(async (request, response) => {
      try {
        const pathname = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
        const relative = pathname === "/" ? "index.html" : pathname.replace(/^\//, "");
        const target = path.resolve(temp, relative);
        if (!target.startsWith(temp + path.sep) && target !== temp) {
          response.writeHead(400).end("bad path"); return;
        }
        const body = await readFile(target);
        const type = relative.endsWith(".html") ? "text/html; charset=utf-8" :
          relative.endsWith(".js") ? "text/javascript" :
          relative.endsWith(".json") || relative.endsWith(".webmanifest") ? "application/json" :
          relative.endsWith(".wasm") ? "application/wasm" : "application/octet-stream";
        response.writeHead(200, {
          "Content-Type": type,
          "Service-Worker-Allowed": "/",
          "Cache-Control": "no-store"
        }).end(body);
      } catch {
        response.writeHead(404).end("not found");
      }
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    const { port } = server.address();
    const origin = `http://127.0.0.1:${port}`;
    const context = await browser.newContext();
    const page = await context.newPage();
    const pageErrors = [];
    page.on("pageerror", error => pageErrors.push(error.message));
    await page.goto(origin, { waitUntil: "load" });
    await page.evaluate(async () => {
      await navigator.serviceWorker.register("/sw.js?v=turnigpg-tg-v3.228", { updateViaCache: "none" });
      await navigator.serviceWorker.ready;
    });
    await page.reload({ waitUntil: "load" });
    await page.waitForFunction(() => window.LocalAIAssets?.ready === true ||
      window.LocalAIAssets?.ready === false, null, { timeout: 10000 });
    const state = await page.evaluate(() => ({
      ready: window.LocalAIAssets?.ready,
      reason: window.LocalAIAssets?.reason || null,
      mode: window.LocalAIAssets?.mode,
      pdfjs: window.pdfjsLib?.synthetic,
      tesseract: window.Tesseract?.synthetic,
      paddle: window.LocalPaddleOCR?.synthetic
    }));
    assert.deepEqual(state, {
      ready: true, reason: null, mode: "bundled-offline",
      pdfjs: true, tesseract: true, paddle: undefined
    }, "Bootstrap AI non ha accettato il manifest sintetico verificato.");
    assert.deepEqual(pageErrors, [], "Errori browser durante il bootstrap AI sintetico.");
    const runtimeState = await page.evaluate(async () => {
      const runtime = await window.LocalAIAssets.loadQwenRuntime();
      return {
        pipeline: typeof runtime.pipeline,
        allowRemoteModels: runtime.env.allowRemoteModels,
        allowLocalModels: runtime.env.allowLocalModels,
        modelPath: runtime.env.localModelPath,
        wasmPaths: runtime.env.backends.onnx.wasm.wasmPaths
      };
    });
    assert.equal(runtimeState.pipeline, "function", "Transformers.js locale deve esportare pipeline.");
    assert.equal(runtimeState.allowRemoteModels, false, "Qwen non deve poter caricare modelli remoti.");
    assert.equal(runtimeState.allowLocalModels, true);
    assert.ok(runtimeState.modelPath.endsWith("/models/"));
    assert.ok(runtimeState.wasmPaths.endsWith("/vendor/transformers/"));
    const lazyModel = await page.evaluate(async () => {
      const response = await fetch("/models/qwen2.5-0.5b-instruct/onnx/model_q4.onnx");
      return { status: response.status, body: await response.text() };
    });
    assert.equal(lazyModel.status, 200, "Il modello Qwen deve essere scaricabile same-origin al primo uso.");
    assert.equal(lazyModel.body, "synthetic qwen model");
    await page.waitForFunction(async () => {
      const url = new URL("/models/qwen2.5-0.5b-instruct/onnx/model_q4.onnx", location.origin).href;
      for (const name of await caches.keys()) {
        if (await (await caches.open(name)).match(url)) return true;
      }
      return false;
    }, null, { timeout: 10000 });
    const cachedModel = await page.evaluate(async () => {
      const url = new URL("/models/qwen2.5-0.5b-instruct/onnx/model_q4.onnx", location.origin).href;
      for (const name of await caches.keys()) {
        const response = await (await caches.open(name)).match(url);
        if (response) return { cached: true, body: await response.text() };
      }
      return { cached: false, body: "" };
    });
    assert.equal(cachedModel.cached, true, "Il modello Qwen deve essere memorizzato in cache in modo lazy.");
    assert.equal(cachedModel.body, "synthetic qwen model");
    await context.setOffline(true);
    const offlineModel = await page.evaluate(async () => {
      const response = await fetch("/models/qwen2.5-0.5b-instruct/onnx/model_q4.onnx");
      return { status: response.status, body: await response.text() };
    });
    assert.deepEqual(offlineModel, { status: 200, body: "synthetic qwen model" },
      "Il modello Qwen scaricato deve essere disponibile offline dalla cache.");
    await context.setOffline(false);


    const multiFilePaths = Object.values(MULTI_FILES).flat();
    const cachedAssets = await page.evaluate(async paths => {
      const output = [];
      for (const assetPath of paths) {
        const response = await fetch("/" + assetPath, { cache: "no-store" });
        output.push({
          path: assetPath, status: response.status,
          verified: Boolean(response.headers.get("X-Local-AI-SHA256")),
          body: await response.text()
        });
      }
      return output;
    }, multiFilePaths);
    assert.equal(cachedAssets.length, multiFilePaths.length);
    assert.ok(cachedAssets.every(asset => asset.status === 200 && asset.verified),
      "Il service worker non ha servito tutti i file multipli dalla cache verificata.");
    assert.ok(cachedAssets.every(asset => asset.body.startsWith("synthetic:")),
      "Gli asset sintetici serviti non corrispondono alla fixture.");
    await context.close();

    // A same-origin page can mutate CacheStorage. Even if it forges the worker's
    // integrity header, bootstrap must hash the bytes again before loading scripts.
    await put(temp, "setup.html", '<!doctype html><meta charset="utf-8"><p>setup</p>');
    await put(temp, "tampered.html",
      '<!doctype html><meta charset="utf-8"><script type="module" src="/local-ai-bootstrap.js"></script>');
    const tamperContext = await browser.newContext();
    try {
      const tamperPage = await tamperContext.newPage();
      await tamperPage.goto(origin + "/setup.html", { waitUntil: "load" });
      await tamperPage.evaluate(async () => {
        await navigator.serviceWorker.register("/sw.js?v=turnigpg-tg-v3.226", { updateViaCache: "none" });
        await navigator.serviceWorker.ready;
      });
      await tamperPage.reload({ waitUntil: "load" });
      await tamperPage.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
      const expectedPdfHash = manifest.assets.find(item => item.role === "pdfjs-browser").sha256;
      await tamperPage.evaluate(async expectedHash => {
        const requestUrl = new URL("/vendor/pdfjs/pdf.min.js", location.origin).href;
        const cacheNames = await caches.keys();
        let targetCache = null;
        let original = null;
        for (const name of cacheNames) {
          const candidate = await caches.open(name);
          const hit = await candidate.match(requestUrl);
          if (hit) {
            targetCache = candidate;
            original = hit;
            break;
          }
        }
        if (!targetCache || !original) {
          throw new Error("Asset PDF.js non trovato nelle cache: " + cacheNames.join(", "));
        }
        const headers = new Headers(original.headers);
        // Keep a forged-but-matching metadata header so the byte digest check is exercised.
        headers.set("X-Local-AI-SHA256", expectedHash);
        await targetCache.put(requestUrl, new Response("tampered bytes", {
          status: 200, headers
        }));
      }, expectedPdfHash);
      await tamperPage.goto(origin + "/tampered.html", { waitUntil: "load" });
      await tamperPage.waitForFunction(() => window.LocalAIAssets?.ready === false, null, { timeout: 10000 });
      const tamperState = await tamperPage.evaluate(() => ({
        ready: window.LocalAIAssets?.ready,
        reason: window.LocalAIAssets?.reason || ""
      }));
      assert.equal(tamperState.ready, false, "Bootstrap ha accettato byte alterati in CacheStorage.");
      assert.match(tamperState.reason, /Dimensione asset AI non verificata|Integrità asset AI non verificata/,
        "Bootstrap non ha rifiutato il contenuto alterato per dimensione/hash.");
      assert.equal(await tamperPage.evaluate(() => Boolean(window.pdfjsLib)),
        false, "Lo script AI non deve essere caricato prima della verifica integrità.");
    } finally {
      await tamperContext.close();
    }

    // With AI disabled, every vendor/model URL must remain unavailable (503),
    // never fall through to the network.
    const disabledManifest = {
      schemaVersion: 1, enabled: false, mode: "bundled-offline",
      requiredRoles: ROLES, assets: []
    };
    await put(temp, "local-ai-assets.json", JSON.stringify(disabledManifest));
    const disabledContext = await browser.newContext();
    try {
      const disabledPage = await disabledContext.newPage();
      await disabledPage.goto(origin, { waitUntil: "load" });
      await disabledPage.evaluate(async () => {
        // Simulate residue from an interrupted install using the same cache version.
        const stale = await caches.open("turnigpg-tg-v3.226");
        await stale.put(new URL("/vendor/pdfjs/pdf.min.js", location.origin).href,
          new Response("stale previously enabled bytes", { status: 200 }));
        const unrelated = await caches.open("untrusted-page-cache");
        await unrelated.put(new URL("/unrelated-entry", location.origin).href,
          new Response("page-owned cache data", { status: 200 }));
        const otherAppVersionCache = await caches.open("tg-v-other-app-cache");
        await otherAppVersionCache.put(new URL("/other-app-entry", location.origin).href,
          new Response("other app cache data", { status: 200 }));
        await unrelated.put(new URL("/cache-poison-probe.txt", location.origin).href,
          new Response("foreign cache payload", { status: 200 }));
        await navigator.serviceWorker.register("/sw.js?v=turnigpg-tg-v3.226", { updateViaCache: "none" });
        await navigator.serviceWorker.ready;
      });
      await disabledPage.reload({ waitUntil: "load" });
      await disabledPage.waitForFunction(() => Boolean(navigator.serviceWorker.controller));
      const blocked = await disabledPage.evaluate(async () => {
        const poisoned = await caches.open("untrusted-page-cache");
        await poisoned.put(new URL("/vendor/pdfjs/pdf.min.js", location.origin).href,
          new Response("unverified attacker bytes", { status: 200 }));
        const unrelatedEntry = await poisoned.match(new URL("/unrelated-entry", location.origin).href);
        const otherAppCache = await caches.open("tg-v-other-app-cache");
        const otherAppEntry = await otherAppCache.match(new URL("/other-app-entry", location.origin).href);
        const response = await fetch("/vendor/pdfjs/pdf.min.js", { cache: "no-store" });
        const poisonedFallback = await fetch("/cache-poison-probe.txt", { cache: "no-store" });
        return {
          status: response.status, body: await response.text(),
          poisonedFallbackStatus: poisonedFallback.status,
          poisonedFallbackBody: await poisonedFallback.text(),
          unrelatedCachePreserved: Boolean(unrelatedEntry),
          otherAppVersionCachePreserved: Boolean(otherAppEntry)
        };
      });
      assert.equal(blocked.status, 503, "Un asset AI assente deve restituire 503.");
      assert.notEqual(blocked.poisonedFallbackStatus, 200,
        "Una cache estranea non deve fornire risposte per risorse dell'app non presenti nella cache di versione.");
      assert.notEqual(blocked.poisonedFallbackBody, "foreign cache payload",
        "Il Service Worker non deve servire byte provenienti da cache non possedute.");
      assert.match(blocked.body, /non installato o non verificato/,
        "Il 503 deve indicare che l'asset non è installato/verificato.");
      assert.equal(blocked.unrelatedCachePreserved, true,
        "L'attivazione del service worker non deve cancellare cache estranee all'app.");
      assert.equal(blocked.otherAppVersionCachePreserved, true,
        "L'attivazione non deve cancellare cache di versione appartenenti ad altre app sulla stessa origine.");
    } finally {
      await disabledContext.close();
    }

    // Restore the enabled manifest for the negative installation fixtures.
    await put(temp, "local-ai-assets.json", JSON.stringify(manifest));

    async function expectInstallFailure(label, alteredManifest) {
      await put(temp, "local-ai-assets.json", JSON.stringify(alteredManifest));
      const negativeContext = await browser.newContext();
      try {
        const negativePage = await negativeContext.newPage();
        await negativePage.goto(origin, { waitUntil: "load" });
        const outcome = await negativePage.evaluate(async () => {
          const registration = await navigator.serviceWorker.register("/sw.js?v=turnigpg-tg-v3.226", {
            updateViaCache: "none"
          });
          const worker = registration.installing;
          if (!worker) return { state: "missing-installing-worker", controlled: Boolean(navigator.serviceWorker.controller) };
          await new Promise(resolve => {
            const finish = () => {
              if (worker.state === "redundant" || worker.state === "activated") resolve();
            };
            worker.addEventListener("statechange", finish);
            finish();
            setTimeout(resolve, 5000);
          });
          return { state: worker.state, controlled: Boolean(navigator.serviceWorker.controller) };
        });
        assert.equal(outcome.state, "redundant", label + " — install del service worker doveva fallire.");
        assert.equal(outcome.controlled, false, label + " — un worker non valido non deve controllare la pagina.");
      } finally {
        await negativeContext.close();
      }
    }

    const wrongRequiredRolesManifest = structuredClone(manifest);
    wrongRequiredRolesManifest.requiredRoles = [...wrongRequiredRolesManifest.requiredRoles].reverse();
    await expectInstallFailure("ordine dei ruoli richiesti non canonico", wrongRequiredRolesManifest);

    const disabledWithAssetsManifest = structuredClone(manifest);
    disabledWithAssetsManifest.enabled = false;
    await expectInstallFailure("manifest disabilitato con asset presenti", disabledWithAssetsManifest);

    const unknownRoleManifest = structuredClone(manifest);
    unknownRoleManifest.assets[0].role = "unrecognized-runtime";
    await expectInstallFailure("ruolo asset sconosciuto", unknownRoleManifest);

    const missingProvenanceManifest = structuredClone(manifest);
    delete missingProvenanceManifest.assets.find(item => item.role === "tesseract-eng").source;
    await expectInstallFailure("origine asset mancante", missingProvenanceManifest);

    const blankProvenanceManifest = structuredClone(manifest);
    blankProvenanceManifest.assets.find(item => item.role === "tesseract-eng").source = "   ";
    await expectInstallFailure("origine asset vuota", blankProvenanceManifest);

    const duplicateNonRepeatableRoleManifest = structuredClone(manifest);
    duplicateNonRepeatableRoleManifest.assets.push({
      ...duplicateNonRepeatableRoleManifest.assets.find(item => item.role === "tesseract-ita"),
      path: "vendor/tesseract/lang/ita-extra.traineddata.gz"
    });
    await expectInstallFailure("ruolo Tesseract lingua non ripetibile", duplicateNonRepeatableRoleManifest);

    const badHashManifest = structuredClone(manifest);
    badHashManifest.assets.find(item => item.role === "tesseract-eng").sha256 = "0".repeat(64);
    await expectInstallFailure("SHA-256 errato", badHashManifest);

    const missingRoleManifest = structuredClone(manifest);
    missingRoleManifest.assets = missingRoleManifest.assets.filter(item => item.role !== "tesseract-eng");
    await expectInstallFailure("ruolo richiesto assente", missingRoleManifest);

    const duplicateRoleManifest = structuredClone(manifest);
    duplicateRoleManifest.assets.push({
      ...duplicateRoleManifest.assets.find(item => item.role === "pdfjs-browser"),
      path: "vendor/pdfjs/second-entrypoint.js"
    });
    await expectInstallFailure("entrypoint singolo duplicato", duplicateRoleManifest);

    const badSizeManifest = structuredClone(manifest);
    badSizeManifest.assets.find(item => item.role === "tesseract-eng").sizeBytes += 1;
    await expectInstallFailure("dimensione dichiarata errata", badSizeManifest);

    const duplicatePathManifest = structuredClone(manifest);
    duplicatePathManifest.assets.push({
      ...duplicatePathManifest.assets.find(item => item.role === "tesseract-eng")
    });
    await expectInstallFailure("percorso duplicato tra ruoli", duplicatePathManifest);

    const traversalManifest = structuredClone(manifest);
    const traversalAsset = traversalManifest.assets.find(item => item.role === "tesseract-eng");
    traversalAsset.path = "models/qwen2.5-0.5b-instruct/../../escape.bin";
    await expectInstallFailure("percorso con traversal", traversalManifest);

    const wrongCoreDirectoryManifest = structuredClone(manifest);
    wrongCoreDirectoryManifest.assets.find(item => item.role === "tesseract-core").path =
      "vendor/tesseract/lang/core-invalid.wasm";
    await expectInstallFailure("core Tesseract fuori directory dedicata", wrongCoreDirectoryManifest);


    await put(temp, "local-ai-assets.json", JSON.stringify(manifest));
    console.log("PASS — service worker enabled-manifest install, SHA-256 cache, multi-file roles, bootstrap and fail-closed regressions");
    return 16;
  } finally {
    await browser.close();
    if (server) await new Promise(resolve => server.close(resolve));
    await rm(temp, { recursive: true, force: true });
  }
}
