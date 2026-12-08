// Responder: o servidor confere o gabarito e calcula os pontos. Mexer no F12 não muda nada aqui.
import { Router } from "express";
import { q } from "../db/pool.js";
import { pontosDaResposta } from "../servicos/regras.js";
import { erro } from "../util/validar.js";

const r = Router();
const iso = (d) => new Date(d).toISOString();

// POST /respostas { questaoId, alternativa, prova } -> { correta, gabarito, pontos, dificuldade }
r.post("/", async (req, res) => {
  const { questaoId, alternativa } = req.body || {};
  if (typeof questaoId !== "string" || !/^[\w-]{1,40}$/.test(questaoId)) throw erro(400, "Questão inválida");
  if (!["A", "B", "C", "D", "E"].includes(alternativa)) throw erro(400, "Escolha uma alternativa");
  const prova = req.body?.prova === "simulado" ? "simulado" : "enem";
  const { rows } = await q("SELECT gabarito, dificuldade FROM questoes WHERE id = $1 AND ativa", [questaoId]);
  if (!rows[0]) throw erro(404, "Questão não encontrada");
  const { gabarito, dificuldade } = rows[0];
  const correta = alternativa === gabarito;
  const pontos = pontosDaResposta(correta, dificuldade);
  try {
    await q(
      "INSERT INTO respostas (usuario_id, questao_id, alternativa, correta, pontos, prova) VALUES ($1, $2, $3, $4, $5, $6)",
      [req.usuario.id, questaoId, alternativa, correta, pontos, prova],
    );
  } catch (e) {
    // UNIQUE(usuario_id, questao_id): cada questão só uma vez
    if (e.code === "23505") throw erro(409, "Você já respondeu esta questão.");
    throw e;
  }
  res.status(201).json({ correta, gabarito, pontos, dificuldade });
});

// GET /respostas/historico: só do aluno logado
r.get("/historico", async (req, res) => {
  const { rows } = await q(
    `SELECT r.id, r.questao_id, r.prova, r.alternativa, r.correta, r.pontos, r.respondida_em,
            q.ano, q.numero, q.area, q.assunto, q.lingua, q.gabarito, q.dificuldade,
            q.dados->>'recorte' AS recorte
       FROM respostas r JOIN questoes q ON q.id = r.questao_id
      WHERE r.usuario_id = $1 ORDER BY r.respondida_em DESC, r.id DESC`,
    [req.usuario.id],
  );
  res.json(rows.map((x) => ({
    id: x.id, questaoId: x.questao_id, prova: x.prova, ano: x.ano, numero: x.numero, area: x.area,
    assunto: x.assunto, lingua: x.lingua, alternativa: x.alternativa, gabarito: x.gabarito,
    correta: x.correta, pontos: x.pontos, dificuldade: x.dificuldade, respondidaEm: iso(x.respondida_em),
    recorte: x.recorte,
  })));
});

export default r;
