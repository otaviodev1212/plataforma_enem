# Objetivo Pré-ENEM

Plataforma de estudo para os alunos do cursinho: questões reais do ENEM (2009 a 2023), pontos, patentes,
ranking e sequência de dias. A coordenação (admin) cadastra os alunos, controla a mensalidade e os aparelhos.

## Pastas

```
frontend/            o site (HTML, CSS e JS puro)
  index.html         login
  aluno.html         área do aluno
  admin.html         painel da coordenação
  js/config.js       só o endereço da API (nenhum segredo)
  img/questoes/      imagens das questões
  img/alternativas/  imagens das alternativas
backend/             a API (Node.js + Express + PostgreSQL)
  src/               rotas, regras, segurança e conexão com o banco
  scripts/           migrar, importar questões e criar o admin
  .env.example       nomes das variáveis (sem valores)
```

## Segurança

- Nenhum segredo vai no front nem no git. Senhas, chaves e o endereço do banco ficam só no `.env`
  do servidor (ou no painel da hospedagem).
- O gabarito fica só no banco. O aluno só vê a resposta certa depois de responder.
- Pontos, patente, ranking, mensalidade e matrícula são calculados no servidor.
- Senhas com bcrypt; login com limite de tentativas; no máximo 2 aparelhos por aluno
  (o 3º precisa de um código de 4 números gerado pelo admin).

## Rodar no computador

Precisa de Node.js 20+ e PostgreSQL.

```bash
cd backend
npm install
cp .env.example .env      # preencher os valores
npm run migrar            # cria as tabelas
npm run importar -- /caminho/para/questoes.json
npm run criar-admin       # pede nome, e-mail e senha (12+ caracteres)
npm run dev               # API em http://localhost:3000
```

O site é estático: sirva a pasta `frontend/` em `http://localhost:5500`. No `localhost` ele usa a API local.

O arquivo `questoes.json` tem o gabarito e **não fica no projeto**: a cópia está guardada fora dele.

## Variáveis do servidor

| Nome | Para que serve |
|---|---|
| `NODE_ENV` | `production` no servidor |
| `DATABASE_URL` | endereço do banco PostgreSQL |
| `JWT_SEGREDO` | chave que assina o login (64+ caracteres aleatórios) |
| `SENHA_ACESSO_CHAVE` | chave que tranca a senha guardada para o "Enviar acesso" (64 caracteres hex) |
| `FRONT_URL` | endereço do site; o único aceito pela API |
| `EMAIL_USUARIO` e `EMAIL_SENHA_APP` | opcional: Gmail do cursinho com senha de app |
| `EMAIL_REMETENTE` e `EMAIL_CHAVE` | opcional: e-mail com domínio próprio (Resend) |

Sem as variáveis de e-mail, o envio automático fica desligado e o admin envia o acesso pelo WhatsApp ou Gmail.

## Hospedagem

Hoje, para testes: site na Vercel, API no Render e banco no Neon (planos grátis). Depois vai para a Hostinger,
num plano que rode Node.js. Para mudar de lugar: criar as mesmas variáveis no servidor novo e trocar o endereço
da API em `frontend/js/config.js`.

## Para depois

- E-mail automático do cursinho.
- Explicação das questões, simulado com data, mini simulado e tempo.
- Mais provas (PPL, 2ª aplicação, ENEM Digital, 2024 a 2026).
