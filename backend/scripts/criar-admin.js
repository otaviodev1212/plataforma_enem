// Cria (ou redefine a senha de) uma conta de admin. A senha é digitada aqui no terminal, sem aparecer,
// e nunca fica em arquivo nenhum: o banco guarda só o hash.
//   npm run criar-admin
import readline from "node:readline";
import { pool } from "../src/db/pool.js";
import { hashSenha } from "../src/servicos/cripto.js";
import { email as validarEmail, senhaNova } from "../src/util/validar.js";

function perguntar(pergunta, { oculto = false } = {}) {
  return new Promise((ok) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (oculto) {
      // Não mostra o que é digitado
      rl._writeToOutput = (s) => { if (s.includes(pergunta)) rl.output.write(pergunta); };
    }
    rl.question(pergunta, (resp) => { rl.close(); if (oculto) process.stdout.write("\n"); ok(resp); });
  });
}

try {
  const nome = (await perguntar("Nome: ")).trim() || "Coordenação";
  const email = validarEmail(await perguntar("E-mail: "));
  const senha = senhaNova(await perguntar("Senha (não aparece): ", { oculto: true }));
  if (senha.length < 12) throw new Error("Para o admin, use pelo menos 12 caracteres");
  if (senha !== (await perguntar("Repita a senha: ", { oculto: true }))) throw new Error("As senhas não conferem");
  const hash = await hashSenha(senha);
  const { rows } = await pool.query(
    `INSERT INTO usuarios (nome, email, senha_hash, papel) VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (email) DO UPDATE SET senha_hash = EXCLUDED.senha_hash, token_versao = usuarios.token_versao + 1
       WHERE usuarios.papel = 'admin'
     RETURNING (xmax = 0) AS novo`,
    [nome, email, hash],
  );
  if (!rows[0]) throw new Error("Esse e-mail já é de um aluno");
  console.log(rows[0].novo ? "Admin criado." : "Senha do admin trocada.");
} catch (e) {
  console.error("Não deu certo:", e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
