// Importa as questões do front para o banco: as mesmas que o site mostra hoje, com área, assunto,
// dificuldade, código da imagem e gabarito.
//
// Para não ter duas versões das regras (anuladas, texto compartilhado, removidas, recortes, área pelo
// número...), roda o próprio código do front (frontend/js) aqui dentro, lendo frontend/dados/enem.
// Pode rodar de novo quando quiser: atualiza o que mudou e desativa o que saiu (sem apagar respostas).
//   npm run importar
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { pool, transacao } from "../src/db/pool.js";

const FRONT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../../frontend");

function memoria() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}

// Carrega o código do front num "navegador" de mentira que lê os arquivos do disco
function carregarFront() {
  const ctx = {
    console, setTimeout, clearTimeout, URL, AbortSignal, Promise, Date, JSON, Math,
    localStorage: memoria(), sessionStorage: memoria(),
    navigator: { userAgent: "importador" }, location: { href: "", origin: "", pathname: "/" },
    crypto: globalThis.crypto,
    async fetch(url) {
      if (/^https?:/.test(url)) throw new Error(`O importador não acessa a internet (${url})`);
      const arquivo = path.join(FRONT, url);
      if (!arquivo.startsWith(FRONT + path.sep) || !fs.existsSync(arquivo)) return { ok: false, status: 404, json: async () => null };
      const conteudo = fs.readFileSync(arquivo, "utf8");
      return { ok: true, status: 200, json: async () => JSON.parse(conteudo), text: async () => conteudo };
    },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of ["config.js", "recortes.js", "imagens-questoes.js", "assuntos.js", "dificuldade.js", "api.js"]) {
    vm.runInContext(fs.readFileSync(path.join(FRONT, "js", f), "utf8"), ctx, { filename: f });
  }
  return ctx;
}

async function importar() {
  const front = carregarFront();
  const anos = await vm.runInContext("anosEnem()", front);
  const todas = new Map();
  const contagem = { ingles: 0, espanhol: 0 };
  for (const ano of anos) {
    for (const lingua of ["ingles", "espanhol"]) {
      front.__args = [ano, lingua];
      const qs = await vm.runInContext("questoesEnemDoAno(...__args)", front);
      contagem[lingua] += qs.length;
      for (const qq of qs) todas.set(qq.id, qq);
    }
  }
  const dificuldade = (qq) => vm.runInContext(`dificuldadeDe(${JSON.stringify({ ano: qq.ano, numero: qq.numero })})`, front);

  await transacao(async (c) => {
    await c.query("UPDATE questoes SET ativa = FALSE");
    for (const qq of todas.values()) {
      const { gabarito, ...dados } = qq; // o gabarito fica só na coluna (nunca vai para o navegador antes da resposta)
      if (!/^[A-E]$/.test(gabarito || "")) throw new Error(`Questão ${qq.id} sem gabarito válido`);
      await c.query(
        `INSERT INTO questoes (id, prova, ano, numero, lingua, area, assunto, dificuldade, dados, gabarito, ativa)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE)
         ON CONFLICT (id) DO UPDATE SET prova = $2, ano = $3, numero = $4, lingua = $5, area = $6, assunto = $7,
           dificuldade = $8, dados = $9, gabarito = $10, ativa = TRUE`,
        [qq.id, qq.prova || "enem", Number(qq.ano), Number(qq.numero), qq.lingua || null, qq.area || null,
          qq.assunto || null, dificuldade(qq), dados, gabarito],
      );
    }
  });
  const { rows } = await pool.query("SELECT count(*) FILTER (WHERE ativa) AS ativas, count(*) AS total FROM questoes");
  console.log(`Questões no banco: ${rows[0].ativas} ativas (${rows[0].total} no total).`);
  console.log(`O aluno vê ${contagem.ingles} com inglês e ${contagem.espanhol} com espanhol.`);
}

importar().then(() => pool.end()).catch((e) => { console.error("Falhou:", e.message); process.exit(1); });
