// Liga o servidor
import env from "./config/env.js";
import app from "./app.js";
import { modoEmail } from "./servicos/email.js";

app.listen(env.porta, () => {
  console.log(`API no ar na porta ${env.porta} (${env.producao ? "produção" : "desenvolvimento"})`);
  console.log(`Envio automático de e-mail: ${modoEmail ? `ligado (${modoEmail})` : "desligado"}`);
});
