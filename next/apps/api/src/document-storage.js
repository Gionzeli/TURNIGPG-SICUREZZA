import { createHash, randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink } from "node:fs/promises";
import path from "node:path";

const PDF_SIGNATURE = Buffer.from("%PDF-");

export function validatePdf(buffer) {
  return Buffer.isBuffer(buffer) && buffer.length >= 5 &&
    buffer.subarray(0, 5).equals(PDF_SIGNATURE);
}

export async function storePdf(buffer, storageDir) {
  if (!validatePdf(buffer)) throw new Error("Il file non è un PDF valido");
  await mkdir(storageDir, { recursive: true, mode: 0o700 });
  const id = randomUUID();
  const storageKey = `${id}.pdf`;
  const target = path.join(storageDir, storageKey);
  await writeFile(target, buffer, { flag: "wx", mode: 0o600 });
  const sha256 = createHash("sha256").update(buffer).digest("hex");
  return {
    id,
    storageKey,
    sha256,
    remove: () => unlink(target).catch(() => {})
  };
}
