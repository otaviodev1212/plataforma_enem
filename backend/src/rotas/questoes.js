// Questões (só para quem está logado). O gabarito NUNCA vai aqui: só depois de responder.
import { Router } from "express";
import { q } from "../db/pool.js";
import { erro } from "../util/validar.js";

const r = Router();
const AREAS = new Set(["linguagens", "humanas", "natureza", "matematica"]);

// GET /questoes/anos -> [2026, 2025, ...]
r.get("/anos", async (_req, res) => {
  const { rows } = await q("SELECT DISTINCT ano FROM questoes WHERE ativa ORDER BY ano DESC");
  res.json(rows.map((x) => x.ano));
});

// GET /questoes?ano=2020&lingua=ingles[&area=natureza][&assunto=...] -> questões sem gabarito
r.get("/", async (req, res) => {
  const ano = Number(req.query.ano);
  if (!Number.isInteger(ano) || ano < 2009 || ano > 2100) throw erro(400, "Ano inválido");
  const lingua = req.query.lingua === "espanhol" ? "espanhol" : "ingles";
  const area = AREAS.has(req.query.area) ? req.query.area : null;
  const assunto = typeof req.query.assunto === "string" && /^[\w-]{1,60}$/.test(req.query.assunto) ? req.query.assunto : null;
  const { rows } = await q(
    `SELECT dados FROM questoes
      WHERE ativa AND ano = $1 AND (lingua IS NULL OR lingua = $2)
        AND ($3::text IS NULL OR area = $3) AND ($4::text IS NULL OR assunto = $4)
      ORDER BY numero`,
    [ano, lingua, area, assunto],
  );
  res.json(rows.map((x) => x.dados));
});

export default r;
