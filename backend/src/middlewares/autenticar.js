// Confere o login em TODA requisição: token válido, senha não trocada depois, aparelho ainda liberado
// e (para aluno) mensalidade em dia.
import { q } from "../db/pool.js";
import { buscarPorId, lerToken } from "../servicos/usuarios.js";
import { MSG_BLOQUEIO_PAGAMENTO, situacaoPagamento } from "../servicos/regras.js";
import { erro } from "../util/validar.js";

export async function autenticar(req, _res, next) {
  const m = /^Bearer (.+)$/.exec(req.get("authorization") || "");
  if (!m) return next(erro(401, "Faça login para continuar"));
  let dados;
  try {
    dados = lerToken(m[1]);
  } catch {
    return next(erro(401, "Sessão expirada"));
  }
  const u = await buscarPorId(Number(dados.sub));
  if (!u || u.token_versao !== dados.v) return next(erro(401, "Sessão expirada"));
  if (u.papel === "aluno") {
    // Aparelho removido pelo admin: a sessão dele cai na hora
    const { rowCount } = await q("SELECT 1 FROM aparelhos WHERE usuario_id = $1 AND aparelho_id = $2", [u.id, dados.ap]);
    if (!rowCount) return next(erro(401, "Este aparelho não está mais liberado"));
  }
  req.usuario = u;
  req.aparelhoId = dados.ap;
  next();
}

// Aluno bloqueado pela mensalidade não usa nada (a presença responde o estado para o front deslogar)
export function conferirPagamento(req, _res, next) {
  const u = req.usuario;
  if (u.papel === "aluno" && situacaoPagamento(u.papel, u.vencimento).estado === "bloqueado") {
    return next(erro(403, MSG_BLOQUEIO_PAGAMENTO, "PAGAMENTO_BLOQUEADO"));
  }
  next();
}

export function exigirAdmin(req, _res, next) {
  if (req.usuario?.papel !== "admin") return next(erro(403, "Acesso restrito a administradores"));
  next();
}
