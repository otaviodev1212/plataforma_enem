// Monta o Express: segurança, rotas e tratamento de erros
import cors from "cors";
import express from "express";
import helmet from "helmet";
import env from "./config/env.js";
import { autenticar, conferirPagamento } from "./middlewares/autenticar.js";
import { naoEncontrado, tratarErros } from "./middlewares/erros.js";
import { limiteGeral } from "./middlewares/limites.js";
import rotasAlunos from "./rotas/alunos.js";
import rotasAuth from "./rotas/auth.js";
import rotasQuestoes from "./rotas/questoes.js";
import rotasRanking from "./rotas/ranking.js";
import rotasRespostas from "./rotas/respostas.js";

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", 1); // Render fica atrás de um proxy: IP certo para o limite de tentativas

app.use(helmet());
// Só o site da plataforma (FRONT_URL) pode chamar a API pelo navegador
app.use(cors({ origin: env.frontUrl, methods: ["GET", "POST", "PUT", "DELETE"], allowedHeaders: ["Content-Type", "Authorization"], maxAge: 600 }));
app.use(limiteGeral);
app.use(express.json({ limit: "300kb" })); // foto ~200 KB no máximo

// Nada da API fica guardado em cache no navegador
app.use("/api", (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });

app.get("/api/saude", (_req, res) => res.json({ ok: true }));
app.use("/api/auth", rotasAuth);
app.use("/api/alunos", autenticar, conferirPagamento, rotasAlunos);
app.use("/api/questoes", autenticar, conferirPagamento, rotasQuestoes);
app.use("/api/respostas", autenticar, conferirPagamento, rotasRespostas);
app.use("/api/ranking", autenticar, conferirPagamento, rotasRanking);

app.use(naoEncontrado);
app.use(tratarErros);

export default app;
