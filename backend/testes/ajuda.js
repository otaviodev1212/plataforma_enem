// Prepara o banco de TESTE (plataforma_enem_teste, do .env.teste) e liga a API numa porta livre.
import { pool } from "../src/db/pool.js";
import { hashSenha } from "../src/servicos/cripto.js";
import app from "../src/app.js";
import { migrar } from "../scripts/migrar.js";

if (!/plataforma_enem_teste/.test(process.env.DATABASE_URL || "")) {
  throw new Error("Os testes só rodam no banco plataforma_enem_teste (use npm test)");
}

export const SENHA_ADMIN = "senha-admin-de-teste-123";
export const SENHA_ALUNO = "aluno123";
let servidor, base;
let ip = 1;

export async function ligar() {
  await migrar({ silencioso: true });
  await pool.query("TRUNCATE respostas, pagamentos, aparelhos, codigos_aparelho, pedidos_codigo, usuarios, questoes RESTART IDENTITY CASCADE");
  // 3 questões de exemplo (gabaritos A, B, C)
  for (const [n, gab] of [[1, "A"], [2, "B"], [3, "C"]]) {
    const id = `enem-2020-${n + 100}`;
    await pool.query(
      "INSERT INTO questoes (id, ano, numero, area, assunto, dificuldade, dados, gabarito) VALUES ($1, 2020, $2, 'natureza', 'fisica', $3, $4, $5)",
      [id, n + 100, n === 3 ? "dificil" : "medio", { id, ano: 2020, numero: n + 100, area: "natureza", recorte: "img/questoes/x.avif" }, gab],
    );
  }
  await pool.query("INSERT INTO usuarios (nome, email, senha_hash, papel) VALUES ('Coordenação', 'admin@teste.local', $1, 'admin')", [await hashSenha(SENHA_ADMIN)]);
  await new Promise((ok) => { servidor = app.listen(0, "127.0.0.1", ok); });
  base = `http://127.0.0.1:${servidor.address().port}/api`;
}

export async function desligar() {
  await new Promise((ok) => servidor.close(ok));
  await pool.end();
}

// Cada teste usa um IP diferente (X-Forwarded-For), para os limites de tentativa não se misturarem
export const novoIp = () => `10.0.0.${ip++}`;

export async function api(metodo, caminho, { token, corpo, ipCliente = "10.0.9.9", headers = {} } = {}) {
  const resp = await fetch(base + caminho, {
    method: metodo,
    headers: {
      "Content-Type": "application/json",
      "X-Forwarded-For": ipCliente,
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: corpo === undefined ? undefined : typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  });
  const texto = await resp.text();
  let dados = null;
  try { dados = JSON.parse(texto); } catch { /* sem JSON */ }
  todasRespostas.push(texto);
  return { status: resp.status, dados, headers: resp.headers, texto };
}

// Tudo o que a API respondeu nos testes (para procurar vazamento no fim)
export const todasRespostas = [];

export const aparelho = (n) => ({ id: `aparelho-teste-${n}-xxxxxxxx`, nome: `Aparelho ${n}` });

export async function loginAdmin() {
  const r = await api("POST", "/auth/login", { corpo: { login: "admin@teste.local", senha: SENHA_ADMIN } });
  return r.dados.token;
}

let nAluno = 0;
// Cria um aluno pelo painel e entra com ele no aparelho 1. Devolve { id, email, matricula, token }
export async function criarAluno(admin, { nome = "Ana Beatriz Souza", vencimento = "2099-01-10", entrar = true } = {}) {
  const n = ++nAluno;
  const email = `aluno${n}@teste.local`;
  const r = await api("POST", "/alunos", { token: admin, corpo: { nome, email, senha: SENHA_ALUNO, vencimento } });
  if (r.status !== 201) throw new Error(`criar aluno: ${r.status} ${r.texto}`);
  let token = null;
  if (entrar) {
    const l = await api("POST", "/auth/login", { corpo: { login: email, senha: SENHA_ALUNO, aparelho: aparelho(`${n}a`) } });
    token = l.dados.token;
  }
  return { id: r.dados.id, email, matricula: r.dados.matricula, token, ap: (s) => aparelho(`${n}${s}`) };
}
