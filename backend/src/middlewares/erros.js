// Resposta de erro sempre no formato { erro, codigo? }. Nada de stack trace, SQL ou detalhe interno para fora.
import env from "../config/env.js";
import { ErroHttp } from "../util/validar.js";

export function naoEncontrado(_req, res) {
  res.status(404).json({ erro: "Não encontrado" });
}

// eslint-disable-next-line no-unused-vars
export function tratarErros(err, req, res, _next) {
  // JSON malformado ou grande demais
  if (err.type === "entity.parse.failed") return res.status(400).json({ erro: "Dados inválidos" });
  if (err.type === "entity.too.large") return res.status(413).json({ erro: "Dados grandes demais" });
  // Erros que o próprio código lançou de propósito (mensagem pensada para o usuário)
  if (err instanceof ErroHttp || (err.status && err.status < 500)) {
    return res.status(err.status).json({ erro: err.message, ...(err.codigo ? { codigo: err.codigo } : {}) });
  }
  // Erro inesperado: registra só o essencial (sem corpo da requisição, que pode ter senha)
  console.error(`[erro] ${req.method} ${req.path}:`, env.producao ? err.message : err);
  res.status(500).json({ erro: "Erro no servidor. Tente de novo." });
}
