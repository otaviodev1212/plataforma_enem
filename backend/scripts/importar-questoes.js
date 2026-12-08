// Importa as questões de um arquivo questoes.json para o banco (com área, assunto, dificuldade,
// código da imagem e gabarito). Pode rodar de novo quando quiser: atualiza o que mudou e desativa
// o que saiu do arquivo (sem apagar respostas de alunos).
//   npm run importar -- /caminho/para/questoes.json
//
// O arquivo tem o GABARITO: fica FORA do projeto e fora do git (cópia em Documentos/plataforma_enem_backup).
import fs from "node:fs";
import { pool, transacao } from "../src/db/pool.js";

const ARQUIVO = process.argv[2];
if (!ARQUIVO || !fs.existsSync(ARQUIVO)) {
  console.error("Diga onde está o arquivo: npm run importar -- /caminho/para/questoes.json");
  process.exit(1);
}

async function importar() {
  const lista = JSON.parse(fs.readFileSync(ARQUIVO, "utf8"));
  await transacao(async (c) => {
    await c.query("UPDATE questoes SET ativa = FALSE");
    for (const qq of lista) {
      if (!/^[A-E]$/.test(qq.gabarito || "")) throw new Error(`Questão ${qq.id} sem gabarito válido`);
      if ("gabarito" in qq.dados) throw new Error(`Questão ${qq.id}: o gabarito não pode estar em "dados" (vai para a tela)`);
      await c.query(
        `INSERT INTO questoes (id, prova, ano, numero, lingua, area, assunto, dificuldade, dados, gabarito, ativa)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, TRUE)
         ON CONFLICT (id) DO UPDATE SET prova = $2, ano = $3, numero = $4, lingua = $5, area = $6, assunto = $7,
           dificuldade = $8, dados = $9, gabarito = $10, ativa = TRUE`,
        [qq.id, qq.prova || "enem", qq.ano, qq.numero, qq.lingua, qq.area, qq.assunto, qq.dificuldade || "medio", qq.dados, qq.gabarito],
      );
    }
  });
  const { rows } = await pool.query(
    `SELECT count(*) FILTER (WHERE ativa) AS ativas,
            count(*) FILTER (WHERE ativa AND (lingua IS NULL OR lingua = 'ingles')) AS ingles,
            count(*) FILTER (WHERE ativa AND (lingua IS NULL OR lingua = 'espanhol')) AS espanhol
       FROM questoes`,
  );
  console.log(`Questões no banco: ${rows[0].ativas} ativas. O aluno vê ${rows[0].ingles} com inglês e ${rows[0].espanhol} com espanhol.`);
}

importar().then(() => pool.end()).catch((e) => { console.error("Falhou:", e.message); process.exit(1); });
