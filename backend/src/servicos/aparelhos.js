// Conta do aluno presa a no máximo 2 aparelhos. A trava de verdade é esta (o localStorage do front dá para burlar).
import { codigoConfere } from "./cripto.js";
import { CODIGO_TENTATIVAS, LIMITE_APARELHOS } from "./regras.js";

export const limiteDe = (u) => u.limite_aparelhos || LIMITE_APARELHOS;

// Registra o aparelho na conta (se couber). false = aparelho novo e a conta já está no limite.
export async function registrarAparelho(c, u, ap) {
  if (u.papel !== "aluno") return true;
  const ja = await c.query(
    "UPDATE aparelhos SET nome = $3, ultimo_acesso = now() WHERE usuario_id = $1 AND aparelho_id = $2",
    [u.id, ap.id, ap.nome],
  );
  if (ja.rowCount) return true;
  const { rows } = await c.query("SELECT count(*) AS n FROM aparelhos WHERE usuario_id = $1", [u.id]);
  if (rows[0].n >= limiteDe(u)) return false;
  await c.query("INSERT INTO aparelhos (usuario_id, aparelho_id, nome) VALUES ($1, $2, $3)", [u.id, ap.id, ap.nome]);
  return true;
}

/* Código de liberação: vale 15 min, uma vez só, 5 erros cancelam. Ao usar, este aparelho entra;
   se a conta está no limite, sai o aparelho usado há mais tempo.
   Devolve { ok } ou { ok: false, erro } (sem lançar, para a tentativa errada ficar gravada). */
export async function usarCodigo(c, u, codigo, ap) {
  const { rows } = await c.query("SELECT * FROM codigos_aparelho WHERE usuario_id = $1 FOR UPDATE", [u.id]);
  const cod = rows[0];
  if (!cod || new Date(cod.expira_em) < new Date()) {
    await c.query("DELETE FROM codigos_aparelho WHERE usuario_id = $1", [u.id]);
    return { ok: false, erro: "Este código não vale (venceu ou já foi usado). Peça um novo à coordenação." };
  }
  if (!/^\d{4}$/.test(codigo) || !codigoConfere(codigo, cod.codigo_hash)) {
    const tentativas = cod.tentativas + 1;
    const restam = CODIGO_TENTATIVAS - tentativas;
    if (restam <= 0) await c.query("DELETE FROM codigos_aparelho WHERE usuario_id = $1", [u.id]);
    else await c.query("UPDATE codigos_aparelho SET tentativas = $2 WHERE usuario_id = $1", [u.id, tentativas]);
    return {
      ok: false,
      erro: restam > 0
        ? `Código incorreto. ${restam === 1 ? "Resta 1 tentativa" : `Restam ${restam} tentativas`}.`
        : "Código incorreto. O código foi cancelado; peça um novo à coordenação.",
    };
  }
  await c.query("DELETE FROM codigos_aparelho WHERE usuario_id = $1", [u.id]);
  await c.query("DELETE FROM pedidos_codigo WHERE usuario_id = $1", [u.id]);
  // Fica só com os (limite - 1) aparelhos usados mais recentemente; os outros perdem a sessão
  await c.query(
    `DELETE FROM aparelhos WHERE usuario_id = $1 AND aparelho_id NOT IN (
       SELECT aparelho_id FROM aparelhos WHERE usuario_id = $1 ORDER BY ultimo_acesso DESC LIMIT $2)`,
    [u.id, limiteDe(u) - 1],
  );
  await c.query(
    `INSERT INTO aparelhos (usuario_id, aparelho_id, nome) VALUES ($1, $2, $3)
     ON CONFLICT (usuario_id, aparelho_id) DO UPDATE SET nome = EXCLUDED.nome, ultimo_acesso = now()`,
    [u.id, ap.id, ap.nome],
  );
  return { ok: true };
}
