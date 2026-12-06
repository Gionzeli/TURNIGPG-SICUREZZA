import path from "node:path";

export const config = {
  port: Number(process.env.PORT ?? 4000),
  webOrigin: process.env.WEB_ORIGIN ?? "http://localhost:3000",
  databaseUrl: process.env.DATABASE_URL,
  apiToken: process.env.API_TOKEN,
  storageDir: path.resolve(process.env.STORAGE_DIR ?? "./storage"),
  maxUploadBytes: 15 * 1024 * 1024
};
