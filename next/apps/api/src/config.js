import path from "node:path";

export const config = {
  port: Number(process.env.PORT ?? 4000),
  host: process.env.API_HOST ?? "127.0.0.1",
  webOrigin: process.env.WEB_ORIGIN ?? "http://localhost:3000",
  databaseUrl: process.env.DATABASE_URL,
  openaiApiKey: process.env.OPENAI_API_KEY,
  openaiModel: process.env.OPENAI_MODEL,
  storageDir: path.resolve(process.env.STORAGE_DIR ?? "./storage"),
  backupStorageDir: path.resolve(process.env.BACKUP_STORAGE_DIR ?? "./storage-backup"),
  maxUploadBytes: 15 * 1024 * 1024
};
