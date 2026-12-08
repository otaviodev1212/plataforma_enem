// Limites de tentativas (contra adivinhar senha ou código e contra abuso)
import { rateLimit } from "express-rate-limit";

const resposta = (mensagem) => ({
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler: (_req, res) => res.status(429).json({ erro: mensagem }),
});
const criar = (opcoes) => rateLimit(opcoes);

// Geral: 300 pedidos por minuto por IP
export const limiteGeral = criar({ windowMs: 60_000, limit: 300, ...resposta("Muitas requisições. Espere um pouco.") });

// Login: 10 tentativas a cada 15 minutos por IP (só contam as que falham)
export const limiteLogin = criar({
  windowMs: 15 * 60_000, limit: 10, skipSuccessfulRequests: true,
  ...resposta("Muitas tentativas de login. Espere 15 minutos e tente de novo."),
});

// Pedido de código de aparelho: 5 por hora por IP
export const limitePedidoCodigo = criar({ windowMs: 60 * 60_000, limit: 5, ...resposta("Muitos pedidos. Tente de novo mais tarde.") });

// Envio de e-mails em massa: 10 por hora (não deixa virar disparador de spam)
export const limiteEnvio = criar({ windowMs: 60 * 60_000, limit: 10, ...resposta("Muitos envios seguidos. Tente de novo mais tarde.") });
