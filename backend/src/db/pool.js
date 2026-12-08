import pg from "pg";
import env from "../config/env.js";

// Colunas "date" voltam como texto "AAAA-MM-DD" (sem virar Date com fuso)
pg.types.setTypeParser(1082, (v) => v);
// bigint (count, sum) volta como número
pg.types.setTypeParser(20, (v) => Number(v));

const local = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(env.databaseUrl) || /^postgres(ql)?:\/\/\/?[^@]*$/.test(env.databaseUrl);

export const pool = new pg.Pool({
  connectionString: env.databaseUrl,
  // Neon exige SSL; o banco local não usa
  ssl: local ? false : { rejectUnauthorized: true },
  max: 10,
});

export const q = (texto, params) => pool.query(texto, params);

// Transação: tudo ou nada
export async function transacao(fn) {
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
}
