import "dotenv/config";
import express from "express";
import cors from "cors";
import helmet from "helmet";

const app = express();
app.use(helmet());
app.use(cors({ origin: process.env.WEB_ORIGIN?.split(",") ?? false }));
app.use(express.json({ limit: "1mb" }));

app.get("/health", (_req, res) => {
  res.json({ status: "ok", service: "turni-gpg-api", version: "0.1.0" });
});

const port = Number(process.env.PORT ?? 4000);
app.listen(port, () => {
  console.log(`Turni GPG API listening on :${port}`);
});
