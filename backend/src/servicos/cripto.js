// Senhas (bcrypt), senha guardada para o envio do acesso (AES-256-GCM) e código de aparelho (HMAC).
import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import env from "../config/env.js";

const CUSTO = 12;
export const hashSenha = (senha) => bcrypt.hash(senha, CUSTO);
export const conferirSenha = (senha, hash) => bcrypt.compare(String(senha ?? ""), hash);
// Usado quando o login não existe: gasta o mesmo tempo, para não revelar quais e-mails existem
const HASH_FALSO = bcrypt.hashSync("senha-que-nao-existe", CUSTO);
export const conferirSenhaFalsa = (senha) => bcrypt.compare(String(senha ?? ""), HASH_FALSO);

/* Senha do cadastro guardada só até o primeiro login, para "Enviar acesso" mandar a mesma senha.
   Formato: iv.tag.cifrado (base64url). Sem a chave do .env, ninguém lê. */
const CHAVE = Buffer.from(env.senhaAcessoChave, "hex");
export function cifrar(textoPuro) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", CHAVE, iv);
  const cifrado = Buffer.concat([c.update(textoPuro, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), cifrado].map((b) => b.toString("base64url")).join(".");
}
export function decifrar(guardado) {
  const [iv, tag, cifrado] = String(guardado).split(".").map((p) => Buffer.from(p, "base64url"));
  const d = crypto.createDecipheriv("aes-256-gcm", CHAVE, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(cifrado), d.final()]).toString("utf8");
}

/* Código de 4 dígitos do aparelho: sorteado com crypto e guardado só como HMAC */
export const sortearCodigo = () => String(crypto.randomInt(0, 10000)).padStart(4, "0");
export const hashCodigo = (codigo) => crypto.createHmac("sha256", env.jwtSegredo).update("codigo:" + codigo).digest("hex");
export function codigoConfere(codigo, hash) {
  const a = Buffer.from(hashCodigo(codigo)), b = Buffer.from(String(hash));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
