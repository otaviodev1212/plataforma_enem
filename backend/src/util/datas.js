// Datas "AAAA-MM-DD" no horário de Brasília (TZ definido em config/env.js). Igual ao front.
export function dataLocal(iso) {
  const [a, m, d] = String(iso).slice(0, 10).split("-").map(Number);
  return new Date(a, m - 1, d);
}
export function isoData(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
export function somarMeses(iso, n, dia = dataLocal(iso).getDate()) {
  const d = dataLocal(iso);
  const alvo = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
  alvo.setDate(Math.min(dia, ultimo)); // dia 31 em mês de 30 dias vira 30
  return isoData(alvo);
}
export function somarDias(iso, n) {
  const d = dataLocal(iso);
  d.setDate(d.getDate() + n);
  return isoData(d);
}
