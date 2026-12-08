// Login e conta do próprio usuário
import { Router } from "express";
import { q, transacao } from "../db/pool.js";
import { autenticar, conferirPagamento, exigirAdmin } from "../middlewares/autenticar.js";
import { limiteLogin, limitePedidoCodigo } from "../middlewares/limites.js";
import { conferirSenha, conferirSenhaFalsa, hashSenha } from "../servicos/cripto.js";
import { registrarAparelho, usarCodigo } from "../servicos/aparelhos.js";
import { MSG_BLOQUEIO_PAGAMENTO, TERMO_FOTO_VERSAO, situacaoPagamento } from "../servicos/regras.js";
import { buscarPorLogin, gerarToken, publico } from "../servicos/usuarios.js";
import * as v from "../util/validar.js";

const r = Router();
// Status 400 (e não 401) no login errado: o front trata 401 como "sessão expirada" e recarrega a página
const MSG_LOGIN = "E-mail, matrícula ou senha incorretos";

// Confere login + senha gastando o mesmo tempo exista ou não a conta (não revela quais e-mails existem)
async function conferirCredenciais(login, senha) {
  const u = await buscarPorLogin(login);
  const ok = u ? await conferirSenha(senha, u.senha_hash) : await conferirSenhaFalsa(senha);
  if (!u || !ok) throw v.erro(400, MSG_LOGIN);
  return u;
}

// POST /auth/login { login, senha, aparelho, codigo? } -> { token, usuario }
r.post("/login", limiteLogin, async (req, res) => {
  const { login, senha, codigo } = req.body || {};
  const u = await conferirCredenciais(login, senha);
  if (situacaoPagamento(u.papel, u.vencimento).estado === "bloqueado") throw v.erro(403, MSG_BLOQUEIO_PAGAMENTO, "PAGAMENTO_BLOQUEADO");
  const ap = u.papel === "aluno" ? v.aparelho(req.body?.aparelho) : null;

  const falha = await transacao(async (c) => {
    if (ap && !(await registrarAparelho(c, u, ap))) {
      if (!codigo) return "Esta conta já está sendo usada em outro aparelho. Para entrar neste, peça um código à coordenação.";
      const uso = await usarCodigo(c, u, String(codigo).trim(), ap);
      if (!uso.ok) return uso.erro;
    }
    // Primeiro login: a senha guardada para o envio do acesso não é mais necessária
    await c.query("UPDATE usuarios SET senha_acesso_cifrada = NULL WHERE id = $1", [u.id]);
    return null;
  });
  if (falha) throw v.erro(403, falha, "APARELHO_BLOQUEADO");
  res.json({ token: gerarToken(u, ap?.id), usuario: publico(u) });
});

// POST /auth/pedir-codigo { login, senha, aparelho }: aluno bloqueado pede código à coordenação
r.post("/pedir-codigo", limitePedidoCodigo, async (req, res) => {
  const u = await conferirCredenciais(req.body?.login, req.body?.senha);
  if (u.papel !== "aluno") return res.json({ ok: true, jaLiberado: true });
  const ap = v.aparelho(req.body?.aparelho);
  const ja = await q("SELECT 1 FROM aparelhos WHERE usuario_id = $1 AND aparelho_id = $2", [u.id, ap.id]);
  if (ja.rowCount) return res.json({ ok: true, jaLiberado: true });
  await q(
    `INSERT INTO pedidos_codigo (usuario_id, aparelho_id, aparelho_nome) VALUES ($1, $2, $3)
     ON CONFLICT (usuario_id) DO UPDATE SET aparelho_id = $2, aparelho_nome = $3, criado_em = now()`,
    [u.id, ap.id, ap.nome],
  );
  res.json({ ok: true });
});

// Daqui para baixo: só logado
r.use(autenticar);

// POST /auth/presenca { online } a cada 1 min -> { aparelhoLiberado, pagamento, dados }
r.post("/presenca", async (req, res) => {
  const u = req.usuario;
  const online = req.body?.online === true;
  const pagamento = situacaoPagamento(u.papel, u.vencimento);
  if (u.papel === "aluno") {
    await q("UPDATE aparelhos SET ultimo_acesso = now() WHERE usuario_id = $1 AND aparelho_id = $2", [u.id, req.aparelhoId]);
  }
  await q("UPDATE usuarios SET ultimo_acesso = now(), saiu = $2 WHERE id = $1", [u.id, !online || pagamento.estado === "bloqueado"]);
  const dados = { nome: u.nome, email: u.email, celular: u.celular || "", matricula: u.matricula || "", vencimento: u.vencimento || "" };
  res.json({ aparelhoLiberado: true, pagamento, dados });
});

r.use(conferirPagamento);

// PUT /auth/senha { atual, nova }: só a equipe de T.I. (admin) troca a própria senha; aluno não tem essa rota
r.put("/senha", exigirAdmin, async (req, res) => {
  const { atual, nova } = req.body || {};
  if (!(await conferirSenha(atual, req.usuario.senha_hash))) throw v.erro(400, "Senha atual incorreta");
  await q("UPDATE usuarios SET senha_hash = $2 WHERE id = $1", [req.usuario.id, await hashSenha(v.senhaNova(nova))]);
  res.json({ ok: true });
});

// PUT /auth/foto { foto, termoFoto } (JPEG em data URL)
r.put("/foto", async (req, res) => {
  const { foto, termoFoto } = req.body || {};
  const PREFIXO = "data:image/jpeg;base64,";
  if (typeof foto !== "string" || !foto.startsWith(PREFIXO) || foto.length > 200_000) throw v.erro(400, "Foto inválida");
  const bytes = Buffer.from(foto.slice(PREFIXO.length), "base64");
  // Confere que é JPEG de verdade (começa com FF D8 FF), não só que diz ser
  if (bytes.length < 100 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) throw v.erro(400, "Foto inválida");
  const u = req.usuario;
  // Aluno só põe foto aceitando a versão atual do termo (a foto aparece no ranking para os outros alunos)
  let aceite = null;
  if (u.papel === "aluno" && u.termo_foto_versao !== TERMO_FOTO_VERSAO) {
    if (termoFoto !== TERMO_FOTO_VERSAO) throw v.erro(400, "Para usar foto, aceite o termo");
    aceite = TERMO_FOTO_VERSAO;
  }
  const { rows } = await q(
    `UPDATE usuarios SET foto = $2,
       termo_foto_versao = COALESCE($3, termo_foto_versao),
       termo_foto_em = CASE WHEN $3::text IS NULL THEN termo_foto_em ELSE now() END
     WHERE id = $1 RETURNING *`,
    [u.id, PREFIXO + bytes.toString("base64"), aceite],
  );
  res.json(publico(rows[0]));
});

// DELETE /auth/foto: volta a letra do nome; o registro do termo continua guardado
r.delete("/foto", async (req, res) => {
  const { rows } = await q("UPDATE usuarios SET foto = NULL WHERE id = $1 RETURNING *", [req.usuario.id]);
  res.json(publico(rows[0]));
});

// PUT /auth/celular { celular }: vazio apaga
r.put("/celular", async (req, res) => {
  const { rows } = await q("UPDATE usuarios SET celular = $2 WHERE id = $1 RETURNING *", [req.usuario.id, v.celular(req.body?.celular)]);
  res.json(publico(rows[0]));
});

export default r;
