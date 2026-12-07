import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink, readFile, realpath } from "node:fs/promises";
import path from "node:path";

const PDF_SIGNATURE = Buffer.from("%PDF-");

export function validatePdf(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length >= 5 &&
    buffer.subarray(0, 5).equals(PDF_SIGNATURE);
}

export async function storePdf(buffer, storageDir, backupDir = null) {
  if (!validatePdf(buffer)) throw new Error("Il file non è un PDF valido");
  const primaryRoot = path.resolve(storageDir);
  const backupRoot = backupDir ? path.resolve(backupDir) : null;
  if (backupRoot && backupRoot === primaryRoot) {
    throw new Error("La directory di backup deve essere distinta dallo storage principale");
  }
  await mkdir(primaryRoot, { recursive: true, mode: 0o700 });
  if (backupRoot) {
    await mkdir(backupRoot, { recursive: true, mode: 0o700 });
    const [primaryReal, backupReal] = await Promise.all([realpath(primaryRoot), realpath(backupRoot)]);
    if (primaryReal === backupReal) {
      throw new Error("Storage principale e backup risolvono alla stessa directory");
    }
  }
  const id = randomUUID();
  const storageKey = `${id}.pdf`;
  const target = path.join(primaryRoot, storageKey);
  const backupTarget = backupRoot ? path.join(backupRoot, storageKey) : null;
  const sha256 = createHash("sha256").update(buffer).digest("hex");
  try {
    await writeFile(target, buffer, { flag: "wx", mode: 0o600 });
    if (backupTarget) {
      await writeFile(backupTarget, buffer, { flag: "wx", mode: 0o600 });
      const backupBytes = await readFile(backupTarget);
      const backupHash = createHash("sha256").update(backupBytes).digest("hex");
      if (backupHash !== sha256) throw new Error("Verifica integrità copia di backup fallita");
    }
  } catch (error) {
    await unlink(target).catch(() => {});
    if (backupTarget) await unlink(backupTarget).catch(() => {});
    throw error;
  }
  return {
    id,
    storageKey,
    sha256,
    remove: async () => {
      await Promise.all([unlink(target).catch(() => {}), backupTarget ? unlink(backupTarget).catch(() => {}) : Promise.resolve()]);
    }
  };
}


// Server-only storage adapter. Supabase service-role credentials never reach the browser.
export function createPdfStorage(settings) {
  const provider = settings.storageProvider ?? "local";
  if (provider === "local") {
    return {
      store: (buffer) => storePdf(buffer, settings.storageDir, settings.backupStorageDir),
      read: async (key) => {
        if (!/^[0-9a-f-]{36}\\.pdf$/i.test(key ?? "")) throw Object.assign(new Error("Chiave storage non valida"), { code: "INVALID_STORAGE_KEY" });
        try { return await readFile(path.join(settings.storageDir, key)); }
        catch (error) {
          if (error.code !== "ENOENT" || !settings.backupStorageDir) throw error;
          const backup = await readFile(path.join(settings.backupStorageDir, key));
          await mkdir(settings.storageDir, { recursive: true, mode: 0o700 });
          await writeFile(path.join(settings.storageDir, key), backup, { flag: "wx", mode: 0o600 }).catch(restoreError => {
            if (restoreError.code !== "EEXIST") throw restoreError;
          });
          return backup;
        }
      },
      remove: async (key) => {
        if (!/^[0-9a-f-]{36}\\.pdf$/i.test(key ?? "")) throw Object.assign(new Error("Chiave storage non valida"), { code: "INVALID_STORAGE_KEY" });
        const results = await Promise.all([settings.storageDir, settings.backupStorageDir].filter(Boolean).map(root => unlink(path.join(root, key)).catch(error => {
          if (error.code !== "ENOENT") throw error;
        })));
        return results;
      }
    };
  }
  if (provider !== "supabase") throw new Error("STORAGE_PROVIDER deve essere local oppure supabase");
  const baseUrl = String(settings.supabaseUrl ?? "").replace(/\\/$/, "");
  const serviceKey = settings.supabaseServiceRoleKey;
  const bucket = settings.supabaseStorageBucket;
  if (!/^https:\\/\\//i.test(baseUrl) || !serviceKey || !bucket || /[^a-zA-Z0-9._-]/.test(bucket)) {
    throw new Error("Configurazione Supabase Storage incompleta: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY e SUPABASE_STORAGE_BUCKET sono obbligatori");
  }
  const objectUrl = (key) => {
    if (!/^[0-9a-f-]{36}\\.pdf$/i.test(key ?? "")) throw Object.assign(new Error("Chiave storage non valida"), { code: "INVALID_STORAGE_KEY" });
    return baseUrl + "/storage/v1/object/" + encodeURIComponent(bucket) + "/" + encodeURIComponent(key);
  };
  const request = async (url, init) => {
    const response = await fetch(url, { ...init, headers: {
      apikey: serviceKey, Authorization: "Bearer " + serviceKey, ...(init.headers ?? {})
    }});
    if (!response.ok) {
      const error = new Error("Supabase Storage ha restituito HTTP " + response.status);
      error.code = response.status === 404 ? "ENOENT" : "REMOTE_STORAGE_ERROR";
      throw error;
    }
    return response;
  };
  return {
    store: async (buffer) => {
      if (!validatePdf(buffer)) throw new Error("Il file non è un PDF valido");
      const id = randomUUID();
      const storageKey = id + ".pdf";
      const sha256 = createHash("sha256").update(buffer).digest("hex");
      await request(objectUrl(storageKey), { method: "POST", headers: {
        "Content-Type": "application/pdf", "x-upsert": "false", "Cache-Control": "no-store"
      }, body: buffer });
      return { id, storageKey, sha256, remove: () => request(objectUrl(storageKey), { method: "DELETE" }).then(() => {}).catch(error => {
        if (error.code !== "ENOENT") throw error;
      }) };
    },
    read: async (key) => Buffer.from(await (await request(baseUrl + "/storage/v1/object/authenticated/" + encodeURIComponent(bucket) + "/" + encodeURIComponent(key), { method: "GET" })).arrayBuffer()),
    remove: async (key) => {
      const url = baseUrl + "/storage/v1/object/" + encodeURIComponent(bucket);
      await request(url, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prefixes: [key] }) }).catch(error => {
        if (error.code !== "ENOENT") throw error;
      });
    }
  };
}
