// Contas que só o servidor faz (o front só mostra). Mesmas regras do modo teste (frontend/js/api.js e comum.js).
import { dataLocal, isoData, somarDias, somarMeses } from "../util/datas.js";

/* ---------- Pontos ---------- */
export const PONTOS_ACERTO = { facil: 10, medio: 15, dificil: 20 };
export const PONTOS_ERRO = 2;
export function pontosDaResposta(correta, dificuldade) {
  return correta ? PONTOS_ACERTO[dificuldade] || PONTOS_ACERTO.medio : PONTOS_ERRO;
}

/* ---------- Patentes ---------- */
const PATENTES = [
  { id: "bronze", nome: "Bronze", min: 0 },
  { id: "prata", nome: "Prata", min: 500 },
  { id: "ouro", nome: "Ouro", min: 1500 },
  { id: "platina", nome: "Platina", min: 3500 },
  { id: "diamante", nome: "Diamante", min: 7000 },
  { id: "mestre", nome: "Mestre", min: 12000 },
];
export function patenteDe(pontos) {
  let i = PATENTES.length - 1;
  while (i > 0 && pontos < PATENTES[i].min) i--;
  const p = PATENTES[i], prox = PATENTES[i + 1];
  if (!prox) return { id: p.id, nome: p.nome, nivel: "", titulo: p.nome };
  const passo = (prox.min - p.min) / 3;
  const n = Math.min(2, Math.floor((pontos - p.min) / passo));
  const nivel = ["I", "II", "III"][n];
  return { id: p.id, nome: p.nome, nivel, titulo: `${p.nome} ${nivel}` };
}

/* ---------- Sequência de estudo ---------- */
// Dias seguidos com pelo menos uma questão. Estudou ontem e ainda não hoje: vale até o fim do dia (esperando).
export function sequenciaDe(datas) {
  const dia = (d) => isoData(new Date(d));
  const dias = new Set(datas.map(dia));
  const hoje = new Date(), d = new Date();
  const estudouHoje = dias.has(isoData(hoje));
  if (!estudouHoje) d.setDate(d.getDate() - 1);
  let n = 0;
  while (dias.has(isoData(d))) { n++; d.setDate(d.getDate() - 1); }
  return { dias: n, esperando: n > 0 && !estudouHoje };
}

/* ---------- Mensalidade ---------- */
// Vence todo mês no mesmo dia; sem pagamento, bloqueia 5 dias depois.
export const TOLERANCIA_PAGAMENTO = 5;
export const MSG_BLOQUEIO_PAGAMENTO = "Seu acesso está bloqueado porque a mensalidade não foi paga. Fale com a coordenação do cursinho.";
export function situacaoPagamento(papel, vencimento, hoje = new Date()) {
  if (papel !== "aluno" || !vencimento) return { estado: "sem-controle" };
  const h = isoData(hoje), bloqueiaEm = somarDias(vencimento, TOLERANCIA_PAGAMENTO);
  const dias = Math.round((dataLocal(vencimento) - dataLocal(h)) / 864e5);
  const estado = h >= bloqueiaEm ? "bloqueado" : h > vencimento ? "atrasado" : dias <= 5 ? "vence-logo" : "em-dia";
  return { estado, vencimento, bloqueiaEm, dias };
}
export { somarMeses };

/* ---------- Matrícula ---------- */
// AAAAMMDD do cadastro + ordem do aluno naquele dia (2 dígitos): 2026120901
export function prefixoMatricula(d = new Date()) {
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
}

/* ---------- Aparelhos ---------- */
export const LIMITE_APARELHOS = 2;
export const CODIGO_VALIDADE_MIN = 15;
export const CODIGO_TENTATIVAS = 5;
export const PEDIDO_VALIDADE_H = 24;

/* ---------- Foto ---------- */
// Se o texto do termo mudar, troque a data aqui E no front (TERMO_FOTO_VERSAO em js/api.js): todos aceitam de novo
export const TERMO_FOTO_VERSAO = "2026-12-08";
