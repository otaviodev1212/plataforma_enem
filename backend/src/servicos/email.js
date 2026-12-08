// Envio automático do acesso por e-mail. Dois jeitos, escolhidos pelo .env:
// - e-mail com domínio próprio: Resend (EMAIL_CHAVE + EMAIL_REMETENTE)
// - Gmail: SMTP com senha de app (EMAIL_USUARIO + EMAIL_SENHA_APP; remetente = EMAIL_REMETENTE ou o próprio Gmail)
// Sem as variáveis, o envio automático fica desligado e o admin envia à mão (Gmail/WhatsApp no painel).
// Nunca registrar a senha do aluno em log.
import nodemailer from "nodemailer";
import env from "../config/env.js";
import { dataLocal } from "../util/datas.js";

const { email } = env;
export const modoEmail = email.chave && email.remetente ? "resend" : email.usuario && email.senhaApp ? "gmail" : null;

let gmail = null;
if (modoEmail === "gmail") {
  gmail = nodemailer.createTransport({ service: "gmail", auth: { user: email.usuario, pass: email.senhaApp } });
}

// Mesmo texto que o painel monta em mostrarCredenciais (frontend/js/admin.js)
export function mensagemDeAcesso({ nome, email: para, matricula, senha, vencimento, nova = false }) {
  const primeiro = String(nome).trim().split(/\s+/)[0];
  const venc = vencimento ? `\nVencimento da mensalidade: ${dataLocal(vencimento).toLocaleDateString("pt-BR")} (todo dia ${dataLocal(vencimento).getDate()})` : "";
  const dados = `${matricula ? `Matrícula: ${matricula}\n` : ""}Site: ${env.frontUrl}/\nE-mail: ${para}\n${nova ? "Sua nova senha" : "Senha"}: ${senha}${venc}`;
  return {
    assunto: nova ? "Sua nova senha do Objetivo Pré-ENEM" : "Seu acesso ao Objetivo Pré-ENEM",
    texto: `Olá, ${primeiro}!\n\n` +
      (nova ? "Sua senha da plataforma Objetivo Pré-ENEM foi trocada. A senha antiga não funciona mais.\n\n"
        : "Seu acesso à plataforma Objetivo Pré-ENEM foi liberado.\n\n") +
      `${dados}\n\nGuarde essa senha. Se precisar trocar, fale com a equipe de T.I.\n\nBons estudos!`,
  };
}

export async function enviarEmail({ para, assunto, texto }) {
  if (modoEmail === "resend") {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${email.chave}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: email.remetente, to: [para], subject: assunto, text: texto }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!resp.ok) throw new Error(`Resend respondeu ${resp.status}`);
    return;
  }
  if (modoEmail === "gmail") {
    await gmail.sendMail({ from: email.remetente || email.usuario, to: para, subject: assunto, text: texto });
    return;
  }
  throw new Error("Envio automático desligado");
}
