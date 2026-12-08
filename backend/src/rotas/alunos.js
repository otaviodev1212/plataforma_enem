// Tudo da coordenação sobre alunos. Todas as rotas exigem papel admin (conferido aqui, no servidor).
import { Router } from "express";
import { q, transacao } from "../db/pool.js";
import { exigirAdmin } from "../middlewares/autenticar.js";
import { limiteEnvio } from "../middlewares/limites.js";
import { cifrar, decifrar, hashCodigo, hashSenha, sortearCodigo } from "../servicos/cripto.js";
import { enviarEmail, mensagemDeAcesso, modoEmail } from "../servicos/email.js";
import {
  CODIGO_VALIDADE_MIN, PEDIDO_VALIDADE_H, prefixoMatricula, sequenciaDe, situacaoPagamento,
} from "../servicos/regras.js";
import { buscarAluno } from "../servicos/usuarios.js";
import * as v from "../util/validar.js";

const r = Router();
r.use(exigirAdmin);

const iso = (d) => (d ? new Date(d).toISOString() : null);

// Aluno como o painel usa (sem senha, sem hash, sem senha guardada)
function alunoDoPainel(u) {
  return {
    id: u.id, nome: u.nome, email: u.email, papel: u.papel, matricula: u.matricula || "", celular: u.celular || "",
    foto: u.foto || null, vencimento: u.vencimento || "", criadoEm: iso(u.criado_em),
    ...(u.limite_aparelhos ? { limiteAparelhos: u.limite_aparelhos } : {}),
    ...(u.ultimo_acesso ? { ultimoAcesso: iso(u.ultimo_acesso), saiu: u.saiu } : {}),
    ...(u.acesso_enviado_em ? { acessoEnviado: { em: iso(u.acesso_enviado_em), por: u.acesso_enviado_por } } : {}),
  };
}

// GET /alunos: lista com respostas, acertos, sequência, pagamento, aparelhos, pedidos e presença
r.get("/", async (_req, res) => {
  const [alunos, resps, aps, pedidos, codigos] = await Promise.all([
    q("SELECT * FROM usuarios WHERE papel = 'aluno' ORDER BY nome"),
    q("SELECT usuario_id, correta, respondida_em FROM respostas"),
    q("SELECT * FROM aparelhos ORDER BY primeiro_acesso"),
    q(`SELECT * FROM pedidos_codigo WHERE criado_em > now() - make_interval(hours => $1)`, [PEDIDO_VALIDADE_H]),
    q("SELECT usuario_id, expira_em FROM codigos_aparelho WHERE expira_em > now()"),
  ]);
  const porAluno = (lista) => lista.rows.reduce((m, x) => ((m[x.usuario_id] ||= []).push(x), m), {});
  const R = porAluno(resps), A = porAluno(aps), P = porAluno(pedidos), C = porAluno(codigos);
  res.json(alunos.rows.map((u) => {
    const minhas = R[u.id] || [];
    const pedido = P[u.id]?.[0];
    return {
      ...alunoDoPainel(u),
      aparelhos: (A[u.id] || []).map((a) => ({ id: a.aparelho_id, nome: a.nome, primeiroAcesso: iso(a.primeiro_acesso), ultimoAcesso: iso(a.ultimo_acesso) })),
      ...(pedido ? { pedidoAparelho: { id: pedido.aparelho_id, nome: pedido.aparelho_nome, quando: iso(pedido.criado_em) } } : {}),
      ...(C[u.id] ? { codigoAtivoAte: iso(C[u.id][0].expira_em) } : {}),
      respondidas: minhas.length,
      acertos: minhas.filter((x) => x.correta).length,
      sequencia: sequenciaDe(minhas.map((x) => x.respondida_em)),
      pagamento: situacaoPagamento("aluno", u.vencimento),
    };
  }));
});

// POST /alunos { nome, email, senha, vencimento, celular? }: matrícula gerada aqui
r.post("/", async (req, res) => {
  const b = req.body || {};
  const nome = v.texto(b.nome ?? "", { max: 100, campo: "Nome" });
  if (!nome) throw v.erro(400, "Informe o nome do aluno");
  const email = v.email(b.email);
  const senha = v.senhaNova(b.senha);
  const vencimento = v.dataIso(b.vencimento, "Informe a data do vencimento");
  const celular = v.celular(b.celular);
  const hash = await hashSenha(senha);
  const novo = await transacao(async (c) => {
    if ((await c.query("SELECT 1 FROM usuarios WHERE email = $1", [email])).rowCount) throw v.erro(409, "Este e-mail já tem acesso");
    // Uma matrícula por vez (trava só durante esta transação)
    await c.query("SELECT pg_advisory_xact_lock(4242)");
    const prefixo = prefixoMatricula();
    const { rows } = await c.query("SELECT max(substring(matricula from 9)::int) AS n FROM usuarios WHERE matricula LIKE $1", [prefixo + "%"]);
    const matricula = prefixo + String((rows[0].n || 0) + 1).padStart(2, "0");
    const ins = await c.query(
      `INSERT INTO usuarios (nome, email, senha_hash, papel, matricula, celular, vencimento, senha_acesso_cifrada)
       VALUES ($1, $2, $3, 'aluno', $4, $5, $6, $7) RETURNING *`,
      [nome, email, hash, matricula, celular, vencimento, cifrar(senha)],
    );
    return ins.rows[0];
  });
  res.status(201).json(alunoDoPainel(novo));
});

// POST /alunos/enviar-acessos { ids }: manda o e-mail com a senha guardada do cadastro. Nunca gera senha.
r.post("/enviar-acessos", limiteEnvio, async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? [...new Set(req.body.ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 200) : [];
  if (!modoEmail) throw v.erro(503, "Envio automático ainda não configurado. Use o Gmail ou o WhatsApp no cartão do aluno.");
  const { rows } = await q("SELECT * FROM usuarios WHERE papel = 'aluno' AND id = ANY($1::int[]) AND senha_acesso_cifrada IS NOT NULL", [ids]);
  const enviados = [], falharam = [];
  for (const u of rows) {
    try {
      const m = mensagemDeAcesso({ nome: u.nome, email: u.email, matricula: u.matricula, senha: decifrar(u.senha_acesso_cifrada), vencimento: u.vencimento });
      await enviarEmail({ para: u.email, assunto: m.assunto, texto: m.texto });
      await q("UPDATE usuarios SET acesso_enviado_em = now(), acesso_enviado_por = 'email' WHERE id = $1", [u.id]);
      enviados.push(u.id);
    } catch (e) {
      console.error(`[email] falhou para o aluno ${u.id}:`, e.message); // sem e-mail e sem senha no log
      falharam.push(u.id);
    }
  }
  // Quem já entrou (sem senha guardada) fica de fora
  const semSenha = ids.filter((id) => !rows.some((u) => u.id === id));
  res.json({ ok: falharam.length === 0, enviados, falharam, semSenha });
});

// Rotas de um aluno: /alunos/:id/...
async function aluno(req) {
  const u = await buscarAluno(v.idNumero(req.params.id));
  if (!u) throw v.erro(404, "Aluno não encontrado");
  return u;
}

// PUT /alunos/:id { nome, email, celular }
r.put("/:id", async (req, res) => {
  const u = await aluno(req);
  const nome = v.texto(req.body?.nome ?? "", { max: 100, campo: "Nome" });
  if (!nome) throw v.erro(400, "Informe o nome do aluno");
  const email = v.email(req.body?.email);
  const celular = v.celular(req.body?.celular);
  if ((await q("SELECT 1 FROM usuarios WHERE email = $1 AND id <> $2", [email, u.id])).rowCount) throw v.erro(409, "Este e-mail já é de outra conta");
  const { rows } = await q("UPDATE usuarios SET nome = $2, email = $3, celular = $4 WHERE id = $1 RETURNING *", [u.id, nome, email, celular]);
  res.json(alunoDoPainel(rows[0]));
});

// PUT /alunos/:id/senha { senha }: única forma de gerar senha nova (Informações > Editar)
r.put("/:id/senha", async (req, res) => {
  const u = await aluno(req);
  const senha = v.senhaNova(req.body?.senha);
  // token_versao + 1: os logins abertos com a senha antiga caem
  await q("UPDATE usuarios SET senha_hash = $2, senha_acesso_cifrada = $3, token_versao = token_versao + 1 WHERE id = $1",
    [u.id, await hashSenha(senha), cifrar(senha)]);
  res.json({ ok: true });
});

// GET /alunos/:id/acesso -> { senha } do cadastro se o aluno ainda não entrou; null se já entrou
r.get("/:id/acesso", async (req, res) => {
  const u = await aluno(req);
  res.set("Cache-Control", "no-store");
  res.json({ senha: u.senha_acesso_cifrada ? decifrar(u.senha_acesso_cifrada) : null });
});

// POST /alunos/:id/acesso-enviado { por }: envio feito à mão pelo admin
r.post("/:id/acesso-enviado", async (req, res) => {
  const u = await aluno(req);
  const por = ["email", "gmail", "whatsapp"].includes(req.body?.por) ? req.body.por : "email";
  await q("UPDATE usuarios SET acesso_enviado_em = now(), acesso_enviado_por = $2 WHERE id = $1", [u.id, por]);
  res.json({ ok: true });
});

// POST /alunos/:id/pagamento { vencimento }: registra o pagamento e define o próximo vencimento
r.post("/:id/pagamento", async (req, res) => {
  const u = await aluno(req);
  const vencimento = v.dataIso(req.body?.vencimento, "Informe a data do próximo vencimento");
  await transacao(async (c) => {
    await c.query("UPDATE usuarios SET vencimento = $2 WHERE id = $1", [u.id, vencimento]);
    await c.query("INSERT INTO pagamentos (usuario_id, vencimento_novo, registrado_por) VALUES ($1, $2, $3)", [u.id, vencimento, req.usuario.id]);
  });
  res.json({ ok: true, pagamento: situacaoPagamento("aluno", vencimento) });
});

// POST /alunos/:id/aparelhos/codigo -> { codigo, expira } (guarda só o hash)
r.post("/:id/aparelhos/codigo", async (req, res) => {
  const u = await aluno(req);
  const codigo = sortearCodigo();
  const expira = new Date(Date.now() + CODIGO_VALIDADE_MIN * 60_000);
  await q(
    `INSERT INTO codigos_aparelho (usuario_id, codigo_hash, expira_em, tentativas) VALUES ($1, $2, $3, 0)
     ON CONFLICT (usuario_id) DO UPDATE SET codigo_hash = $2, expira_em = $3, tentativas = 0`,
    [u.id, hashCodigo(codigo), expira],
  );
  res.set("Cache-Control", "no-store");
  res.json({ codigo, expira: expira.toISOString() });
});

// DELETE /alunos/:id/aparelhos/pedido: recusa o pedido (e cancela código aberto)
r.delete("/:id/aparelhos/pedido", async (req, res) => {
  const u = await aluno(req);
  await q("DELETE FROM pedidos_codigo WHERE usuario_id = $1", [u.id]);
  await q("DELETE FROM codigos_aparelho WHERE usuario_id = $1", [u.id]);
  res.json({ ok: true });
});

// DELETE /alunos/:id/aparelhos/:aparelhoId: o aparelho perde a sessão na hora
r.delete("/:id/aparelhos/:aparelhoId", async (req, res) => {
  const u = await aluno(req);
  await q("DELETE FROM aparelhos WHERE usuario_id = $1 AND aparelho_id = $2", [u.id, String(req.params.aparelhoId).slice(0, 100)]);
  res.json({ ok: true });
});

// DELETE /alunos/:id: remove o acesso e o histórico
r.delete("/:id", async (req, res) => {
  const u = await aluno(req);
  await q("DELETE FROM usuarios WHERE id = $1 AND papel = 'aluno'", [u.id]);
  res.json({ ok: true });
});

export default r;
