import { timingSafeEqual } from "node:crypto";

export function requireApiToken(expectedToken) {
  return (req, res, next) => {
    const supplied = req.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
    if (!expectedToken || !supplied) {
      return res.status(401).json({ error: "Autenticazione richiesta" });
    }
    const a = Buffer.from(supplied);
    const b = Buffer.from(expectedToken);
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return res.status(401).json({ error: "Credenziali non valide" });
    }
    next();
  };
}
