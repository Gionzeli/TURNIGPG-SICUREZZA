import path from "node:path";

export const config = {
  port: Number(process.env.PORT ?? 4000),
  webOrigin: process.env.WEB_ORIGIN ?? "http://localhost:3000",
  databaseUrl: process.env.DATABASE_URL,
  apiToken: process.env.API_TOKEN,
  openaiApiKey: process.env.OPENAI_API_KEY,
  openaiModel: process.env.OPENAI_MODEL,
  storageProvider: process.env.STORAGE_PROVIDER ?? "local",
  supabaseUrl: process.env.SUPABASE_URL,
  supabaseServiceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
  supabaseStorageBucket: process.env.SUPABASE_STORAGE_BUCKET,
  storageDir: path.resolve(process.env.STORAGE_DIR ?? "./storage"),
  backupStorageDir: path.resolve(process.env.BACKUP_STORAGE_DIR ?? "./storage-backup"),
  maxUploadBytes: 15 * 1024 * 1024
};
