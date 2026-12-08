import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import pg from "pg";
import { config } from "./config.js";
import { createDocumentsRouter } from "./documents.js";
import { createAuthRouter } from "./auth-routes.js";

const app = express();
app.use(helmet());
app.use(cors({ origin: config.webOrigin.split(",").map(value => value.trim()) }));
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "turni-gpg-api", version: "0.2.0" });
});

if (config.databaseUrl) {
  const pool = new pg.Pool({ connectionString: config.databaseUrl });
  app.use("/api/auth", createAuthRouter({ pool, config }));
  app.use("/api/documents", createDocumentsRouter({ pool, config }));
} else {
  app.use("/api/documents", (_req, res) =>
    res.status(503).json({ error: "Database non configurato" })
  );
}

app.use((error, _req, res, _next) => {
  if (error?.code === "LIMIT_FILE_SIZE") {
    return res.status(413).json({ error: "PDF troppo grande (massimo 15 MB)" });
  }
  if (error instanceof SyntaxError) {
    return res.status(400).json({ error: "Richiesta non valida" });
  }
  console.error("API error:", error.message);
  return res.status(500).json({ error: "Errore interno del server" });
});

app.listen(config.port, config.host, () => {
  console.log(`Turni GPG API listening on ${config.host}:${config.port}`);
});
