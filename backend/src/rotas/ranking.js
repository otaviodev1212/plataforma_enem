// Ranking: posição, pontos e % calculados aqui. Para aluno, só primeiro + segundo nome.
// Nunca e-mail, celular ou matrícula.
import { Router } from "express";
import { q } from "../db/pool.js";
import { nomeCurto } from "../util/validar.js";

const r = Router();

r.get("/", async (req, res) => {
  const admin = req.usuario.papel === "admin";
  const { rows } = await q(
    `SELECT u.id, u.nome, u.foto,
            count(r.id) AS respondidas,
            count(r.id) FILTER (WHERE r.correta) AS acertos,
            COALESCE(sum(r.pontos), 0) AS pontos
       FROM usuarios u LEFT JOIN respostas r ON r.usuario_id = u.id
      WHERE u.papel = 'aluno'
      GROUP BY u.id`,
  );
  const lista = rows.map((x) => ({
    id: x.id,
    nome: admin ? x.nome : nomeCurto(x.nome),
    foto: x.foto || null,
    respondidas: x.respondidas,
    acertos: x.acertos,
    pontos: x.pontos,
    taxa: x.respondidas ? Math.round((x.acertos / x.respondidas) * 100) : 0,
  }));
  lista.sort((a, b) => b.pontos - a.pontos || b.acertos - a.acertos || a.nome.localeCompare(b.nome, "pt-BR"));
  res.json(lista);
});

export default r;
