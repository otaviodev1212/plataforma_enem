// Cria/atualiza as tabelas: roda, em ordem, os arquivos de src/db/migracoes que ainda não rodaram.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "../src/db/pool.js";

const pasta = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/db/migracoes");

export async function migrar({ silencioso = false } = {}) {
  await pool.query("CREATE TABLE IF NOT EXISTS migracoes (nome TEXT PRIMARY KEY, em TIMESTAMPTZ NOT NULL DEFAULT now())");
  const feitas = new Set((await pool.query("SELECT nome FROM migracoes")).rows.map((x) => x.nome));
  for (const nome of fs.readdirSync(pasta).filter((f) => f.endsWith(".sql")).sort()) {
    if (feitas.has(nome)) continue;
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query(fs.readFileSync(path.join(pasta, nome), "utf8"));
      await c.query("INSERT INTO migracoes (nome) VALUES ($1)", [nome]);
      await c.query("COMMIT");
      if (!silencioso) console.log(`Migração ${nome}: feita`);
    } catch (e) {
      await c.query("ROLLBACK");
      throw e;
    } finally {
      c.release();
    }
  }
  if (!silencioso) console.log("Banco em dia.");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  migrar().then(() => pool.end()).catch((e) => { console.error("Falhou:", e.message); process.exit(1); });
}
