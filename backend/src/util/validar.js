// Validações feitas SEMPRE no servidor (o front valida também, mas dá para burlar pelo F12).

export class ErroHttp extends Error {
  constructor(status, mensagem, codigo) {
    super(mensagem);
    this.status = status;
    if (codigo) this.codigo = codigo;
  }
}
export const erro = (status, mensagem, codigo) => new ErroHttp(status, mensagem, codigo);

export function texto(v, { max = 200, campo = "Campo" } = {}) {
  if (typeof v !== "string") throw erro(400, `${campo} inválido`);
  const t = v.trim();
  if (t.length > max) throw erro(400, `${campo} muito longo`);
  return t;
}

export function email(v) {
  const e = texto(v ?? "", { max: 254, campo: "E-mail" }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw erro(400, "Digite um e-mail válido");
  return e;
}

export function senhaNova(v) {
  if (typeof v !== "string" || v.length < 6) throw erro(400, "A senha precisa ter pelo menos 6 caracteres");
  if (v.length > 100) throw erro(400, "Senha muito longa");
  return v;
}

// Igual a limparCelular do front: só números, DDD + 8 ou 9 dígitos; vazio apaga
export function celular(v) {
  const d = String(v ?? "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "");
  if (!d) return null;
  if (!/^[1-9][1-9]\d{8,9}$/.test(d)) throw erro(400, "Celular inválido: use DDD + número, ex.: (11) 98765-4321");
  return d;
}

export function dataIso(v, mensagem = "Data inválida") {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw erro(400, mensagem);
  const [a, m, d] = v.split("-").map(Number);
  const dt = new Date(a, m - 1, d);
  if (dt.getFullYear() !== a || dt.getMonth() !== m - 1 || dt.getDate() !== d) throw erro(400, mensagem);
  return v;
}

export function idNumero(v) {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) throw erro(404, "Não encontrado");
  return n;
}

// Aparelho mandado pelo front: { id, nome }
export function aparelho(v) {
  if (!v || typeof v !== "object") throw erro(400, "Aparelho não informado");
  const id = typeof v.id === "string" ? v.id.trim() : "";
  if (!/^[\w-]{8,100}$/.test(id)) throw erro(400, "Aparelho inválido");
  const nome = typeof v.nome === "string" && v.nome.trim() ? v.nome.trim().slice(0, 60) : "Aparelho";
  return { id, nome };
}

// "Ana Beatriz Souza" -> "Ana Beatriz"; "Maria de Souza" -> "Maria Souza" (igual ao front)
export function nomeCurto(nome) {
  const partes = String(nome || "").trim().split(/\s+/).filter(Boolean);
  const segundo = partes.slice(1).find((p) => !/^(de|da|do|das|dos|e|d')$/i.test(p));
  return [partes[0], segundo].filter(Boolean).join(" ");
}
