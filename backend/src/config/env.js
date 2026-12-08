// Lê e confere as variáveis do .env. Se faltar alguma obrigatória, o servidor nem liga.
// Nenhum valor daqui é impresso em log.

// Datas de "hoje" (vencimento, sequência de estudo, matrícula) sempre no horário de Brasília,
// mesmo com o servidor do Render em UTC.
process.env.TZ = process.env.TZ || "America/Sao_Paulo";

function obrigatoria(nome) {
  const v = process.env[nome];
  if (!v || !v.trim()) throw new Error(`Variável ${nome} faltando no .env`);
  return v.trim();
}
function opcional(nome) {
  const v = process.env[nome];
  return v && v.trim() ? v.trim() : null;
}

const producao = process.env.NODE_ENV === "production";

const env = {
  producao,
  porta: Number(process.env.PORT) || 3000,
  databaseUrl: obrigatoria("DATABASE_URL"),
  jwtSegredo: obrigatoria("JWT_SEGREDO"),
  frontUrl: obrigatoria("FRONT_URL").replace(/\/+$/, ""),
  senhaAcessoChave: obrigatoria("SENHA_ACESSO_CHAVE"),
  email: {
    remetente: opcional("EMAIL_REMETENTE"),
    chave: opcional("EMAIL_CHAVE"), // Resend (e-mail com domínio próprio)
    usuario: opcional("EMAIL_USUARIO"), // Gmail
    senhaApp: opcional("EMAIL_SENHA_APP"), // Gmail: senha de app da conta Google
  },
};

if (env.jwtSegredo.length < 32) throw new Error("JWT_SEGREDO precisa ter pelo menos 32 caracteres");
if (!/^[0-9a-f]{64}$/i.test(env.senhaAcessoChave)) throw new Error("SENHA_ACESSO_CHAVE precisa ter 64 caracteres hexadecimais (32 bytes)");
if (producao && !/^https:\/\//.test(env.frontUrl)) throw new Error("Em produção, FRONT_URL precisa começar com https://");

export default env;
