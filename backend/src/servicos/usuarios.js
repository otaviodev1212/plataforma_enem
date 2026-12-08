// O que pode sair do servidor sobre um usuário. NUNCA: senha_hash, senha_acesso_cifrada, token_versao.
import jwt from "jsonwebtoken";
import env from "../config/env.js";
import { q } from "../db/pool.js";

const iso = (d) => (d ? new Date(d).toISOString() : null);

// Dados do próprio usuário (login, Perfil, foto, celular)
export function publico(u) {
  return {
    id: u.id,
    nome: u.nome,
    email: u.email,
    papel: u.papel,
    matricula: u.matricula || "",
    celular: u.celular || "",
    foto: u.foto || null,
    termoFoto: u.termo_foto_versao ? { em: iso(u.termo_foto_em), versao: u.termo_foto_versao } : null,
    vencimento: u.vencimento || "",
    criadoEm: iso(u.criado_em),
  };
}

export async function buscarPorId(id) {
  const { rows } = await q("SELECT * FROM usuarios WHERE id = $1", [id]);
  return rows[0] || null;
}

export async function buscarAluno(id) {
  const { rows } = await q("SELECT * FROM usuarios WHERE id = $1 AND papel = 'aluno'", [id]);
  return rows[0] || null;
}

// Login pelo e-mail ou pela matrícula (só números, 10+ dígitos)
export async function buscarPorLogin(login) {
  const chave = String(login ?? "").trim().toLowerCase();
  if (!chave || chave.length > 254) return null;
  const porMatricula = /^\d{10,}$/.test(chave);
  const { rows } = await q(`SELECT * FROM usuarios WHERE ${porMatricula ? "matricula" : "email"} = $1`, [chave]);
  return rows[0] || null;
}

export function gerarToken(u, aparelhoId) {
  return jwt.sign({ sub: String(u.id), v: u.token_versao, ap: aparelhoId || null }, env.jwtSegredo, {
    algorithm: "HS256",
    expiresIn: "7d",
  });
}
export function lerToken(token) {
  return jwt.verify(token, env.jwtSegredo, { algorithms: ["HS256"] });
}
