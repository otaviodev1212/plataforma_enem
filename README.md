# Objetivo Pré-ENEM: plano do backend

Plataforma **fechada** de questões do ENEM para os alunos do cursinho: só entra quem a coordenação liberou.
O frontend e o backend estão prontos e ligados um no outro (rodando no Mac; falta pôr na internet).
Este documento diz **o que vai para o backend**, como as pastas ficam e as regras de segurança.

**Regra número 1: nada pode vazar.** Senha, e-mail, banco de dados, chaves, gabarito e dados dos alunos
ficam no servidor. O F12 do navegador pode mostrar só o código das telas e o que o aluno logado já vê.

---

## Situação (08/12/2026)

- **Backend construído** em `backend/` e testado no PostgreSQL local: 38 testes passando (`npm test`),
  incluindo os ataques da seção 9. `npm audit`: 0 vulnerabilidades.
- **Banco local:** PostgreSQL 17 (Homebrew) com `plataforma_enem_dev` (3 261 questões importadas) e
  `plataforma_enem_teste` (usado só pelos testes, apagado a cada rodada).
- **Site ligado no backend** (seção 8, passos 1 a 5 feitos): o modo teste, as contas de teste e as provas com
  gabarito saíram do front. As questões vêm de `GET /questoes`, sem gabarito. Conferido rodando o código do
  próprio site contra a API (login, cadastro, questões, resposta, histórico, ranking, presença).
- **Falta:** criar a conta de admin (`npm run criar-admin`, o dono digita a senha) e testar as telas no
  navegador (seção 8, passo 7); contas no Neon e no Render, e o e-mail do cursinho.

## 0. Para quem vai construir o backend (leia primeiro)

- **O modo teste foi a especificação** e já saiu do front (está no histórico do git, commit `9b58118`, em
  `frontend/js/api.js`). O backend responde no mesmo formato que ele respondia; os testes em `backend/testes`
  garantem isso.
- `apiReal` manda o token em `Authorization: Bearer <token>`. Erro: o servidor responde
  `{erro: "mensagem para mostrar", codigo?: "APARELHO_BLOQUEADO"}`. Status 401 faz o front deslogar.
- Os cálculos (`sequenciaDe`, `situacaoPagamento`, `somarMeses`, matrícula, `nomeCurto`, pontos, `patenteDe`)
  estão no servidor, em `backend/src/servicos/regras.js` e `backend/src/util/`. O front só mostra.
- Mensagens e textos em **português**. Sem emojis em nada (o front usa ícones SVG).
- As contas de teste do modo antigo já foram apagadas. Em produção, só contas criadas pelo admin.
- A primeira conta de admin é criada por script (`scripts/criar-admin.js`), com a senha digitada no terminal.
- Antes de cada deploy: revisão de segurança (seção 9). O dono do projeto aprova cada push.

---

## 1. Tecnologias

| Parte | Ferramenta | Onde roda |
|---|---|---|
| Frontend | HTML, CSS e JS puro | Vercel |
| Backend | Node.js 20+ com Express | Render |
| Banco de dados | PostgreSQL | Neon |
| Senhas | bcrypt custo 12 (pacote `bcryptjs`, sem compilar nada) | servidor |
| Login | JWT (expira em 7 dias) + aparelho registrado | servidor |
| E-mail de acesso | Resend ou Gmail (chaves no `.env`) | servidor |
| Segurança HTTP | helmet, cors, express-rate-limit | servidor |

---

## 2. Pastas

```
plataforma_enem/
  README.md                 este arquivo
  .gitignore                bloqueia .env, .env.*, node_modules (libera só o .env.example)

  frontend/                 vai para a Vercel
    index.html              login
    aluno.html              Home, Questões, Simulado, Desempenho, Ranking, Perfil
    admin.html              Alunos, Ranking, Perfil (coordenação)
    css/style.css
    img/logo-leao.png, img/favicon-leao.png
    img/molduras/           molduras SVG das patentes (Bronze-I ... Mestre-I)
    img/questoes/           3 261 imagens .avif das questões, com nome em código sorteado
    img/alternativas/       160 imagens de alternativas (questões com figura nos botões)
    js/config.js            só o endereço da API (local ou Render)
    js/api.js               fala com o backend (fetch); sem segredo, sem gabarito
    js/comum.js             Perfil, Ranking, patentes, foto
    js/aluno.js, js/admin.js
    js/icones.js            ícones SVG
    js/assuntos.js          matérias e assuntos do filtro (classificação, não é segredo)

  backend/                  NOVO, vai para o Render
    package.json
    .env                    segredos (NUNCA no git)
    .env.example            mesmos nomes, sem valores
    .env.teste              igual ao .env, para o banco de teste (NUNCA no git)
    src/
      server.js             liga o servidor (porta do .env)
      app.js                monta o Express: helmet, cors, json, rotas, erros
      config/env.js         lê e confere o .env (para se faltar alguma variável)
      db/
        pool.js             conexão com o banco (local sem SSL; Neon com SSL)
        migracoes/          arquivos .sql que criam as tabelas, em ordem (001_inicial.sql ...)
      middlewares/
        autenticar.js       autenticar (JWT, senha não trocada, aparelho liberado), conferirPagamento
                            (aluno bloqueado: 403 em TODA requisição) e exigirAdmin (só papel "admin")
        limites.js          rate limit (login, código de aparelho, pedido de código)
        erros.js            resposta de erro sem detalhes internos em produção
      rotas/
        auth.js             login, presença, foto, celular, pedir código
        alunos.js           tudo do admin sobre alunos, pagamentos e aparelhos
        questoes.js         lista de questões e anos
        respostas.js        responder e histórico
        ranking.js
      servicos/
        regras.js           pontos, patentes, sequência, mensalidade, matrícula, limites (as contas do servidor)
        cripto.js           bcrypt, senha guardada (AES-256-GCM) e código de aparelho (HMAC)
        usuarios.js         o que pode sair sobre um usuário (nunca hash nem senha guardada) e o token
        aparelhos.js        limite de 2, código de liberação
        email.js            manda o e-mail de acesso (Resend ou Gmail)
      util/
        validar.js          e-mail, celular, datas, senha, aparelho, nome curto
        datas.js            datas no horário de Brasília
    dados/questoes.json     as 3 261 questões COM gabarito (fonte do importador; só no servidor)
    scripts/
      migrar.js             cria/atualiza as tabelas
      importar-questoes.js  lê dados/questoes.json e grava no banco
      criar-admin.js        cria a primeira conta de admin (senha digitada no terminal, nunca no código)
    testes/
      ajuda.js              prepara o banco de teste e liga a API
      seguranca.test.js     tentativas de ataque (ver seção 9)
      rotas.test.js         formato das respostas igual ao modo teste
```

---

## 3. Variáveis do `.env` (só no servidor)

| Nome | Para quê |
|---|---|
| `PORT` | porta do servidor (o Render define) |
| `NODE_ENV` | `production` no Render |
| `DATABASE_URL` | endereço e senha do banco no Neon |
| `JWT_SEGREDO` | segredo que assina os logins (64+ caracteres aleatórios) |
| `FRONT_URL` | endereço da Vercel (único site aceito pelo CORS) |
| `EMAIL_CHAVE` | chave do Resend (se o e-mail tiver domínio próprio) |
| `EMAIL_REMETENTE` | e-mail do cursinho que manda os acessos |
| `EMAIL_USUARIO`, `EMAIL_SENHA_APP` | só se o envio for pelo Gmail (senha de app do Google) |
| `SENHA_ACESSO_CHAVE` | chave que criptografa a senha guardada para o envio do acesso (32 bytes aleatórios) |

O `.env.example` vai para o git com os mesmos nomes e **sem** valores.

---

## 4. Banco de dados (tabelas)

**usuarios**: id, nome, email (único, minúsculo), senha_hash, papel (`aluno` ou `admin`),
matricula (única), celular, lingua (`ingles` ou `espanhol`), foto (texto: JPEG 256x256 em data URL, até 200 KB),
senha_acesso_cifrada (senha do cadastro criptografada, só até o primeiro login),
termo_foto_em, termo_foto_versao, dia_vencimento, vencimento, ultimo_acesso, saiu,
acesso_enviado_em, acesso_enviado_por, criado_em.
A foto fica no banco porque o disco do Render é apagado a cada deploy.

**pagamentos**: id, usuario_id, pago_em, vencimento_novo, registrado_por.

**aparelhos**: id, usuario_id, aparelho_id, nome (ex.: "iPhone · Safari"), criado_em, ultimo_uso.
Até 2 por aluno; admin sem limite.

**codigos_aparelho**: usuario_id, codigo_hash, expira_em (15 min), tentativas (máx. 5), usado.

**pedidos_codigo**: usuario_id, aparelho_id, aparelho_nome, criado_em (vale 24 h).

**questoes**: id (`enem-<ano>-<numero>[-<lingua>]`), prova, ano, numero, lingua, area, materia,
assunto, dificuldade (`facil`, `medio`, `dificil`; sem dado = `medio`), imagem (código do arquivo .avif),
alternativas (jsonb), gabarito, ativa (false para anuladas, removidas e de texto compartilhado).

**respostas**: id, usuario_id, questao_id, alternativa, correta, pontos, prova (`enem` ou `simulado`),
respondida_em. **UNIQUE(usuario_id, questao_id)**: cada questão só pode ser respondida uma vez.

---

## 5. Rotas da API

Todas começam com `/api`. Tirando o login e o pedido de código, todas exigem token.
Rotas marcadas **(admin)** recusam aluno com 403, mesmo que ele chame direto.

### Login e conta

| Método | Rota | O que faz |
|---|---|---|
| POST | /auth/login | `{login, senha, aparelho, codigo?}`. `login` é e-mail ou matrícula (só números, 10+ dígitos). Erro sempre igual: "E-mail, matrícula ou senha incorretos". Aparelho novo acima do limite: erro com `codigo: "APARELHO_BLOQUEADO"`. Devolve `{token, usuario}` |
| POST | /auth/pedir-codigo | `{login, senha, aparelho}`. Aluno bloqueado pede código à coordenação (confere a senha, limita pedidos) |
| POST | /auth/presenca | `{online, aparelho}` a cada 1 min. Devolve `{aparelhoLiberado, pagamento, dados}` (só do próprio aluno) |
| PUT | /auth/celular | `{celular}`: DDD + 8 ou 9 dígitos, validado no servidor; vazio apaga |
| PUT | /auth/foto | `{foto, termoFoto}`: aluno precisa ter aceitado a versão atual do termo. Conferir que é JPEG de verdade e o tamanho |
| DELETE | /auth/foto | remove a própria foto (o registro do termo fica) |
| PUT | /auth/senha | **(admin)** só a coordenação troca senha; aluno não tem essa rota |

### Alunos (coordenação)

| Método | Rota | O que faz |
|---|---|---|
| GET | /alunos | **(admin)** lista com respostas, acertos, sequência, pagamento, aparelhos, pedidos, presença e `acessoEnviado` |
| POST | /alunos | **(admin)** `{nome, email, senha, vencimento, celular?}`. A matrícula é gerada no servidor |
| PUT | /alunos/:id | **(admin)** `{nome, email, celular}` |
| PUT | /alunos/:id/senha | **(admin)** `{senha}` |
| DELETE | /alunos/:id | **(admin)** remove o acesso |
| POST | /alunos/:id/pagamento | **(admin)** `{vencimento}` registra o pagamento e desbloqueia |
| GET | /alunos/:id/acesso | **(admin)** `{senha}`: a senha do cadastro, se o aluno ainda não entrou; `null` se já entrou |
| POST | /alunos/enviar-acessos | **(admin)** `{ids}`: o servidor manda o e-mail com a senha guardada do cadastro e marca enviado. Nunca gera senha (aluno que já entrou fica de fora). Nunca registrar a senha em log |
| POST | /alunos/:id/acesso-enviado | **(admin)** `{por}` (`gmail`, `whatsapp` ou `email`): marca envio feito à mão |
| POST | /alunos/:id/aparelhos/codigo | **(admin)** gera código de 4 dígitos (crypto seguro; guarda só o hash) |
| DELETE | /alunos/:id/aparelhos/pedido | **(admin)** recusa o pedido de código |
| DELETE | /alunos/:id/aparelhos/:aparelhoId | **(admin)** remove o aparelho e derruba a sessão dele |

### Questões, respostas e ranking

| Método | Rota | O que faz |
|---|---|---|
| GET | /questoes/anos | anos disponíveis |
| GET | /questoes?ano&area&materia&assunto&lingua | questões **sem gabarito**, com o código da imagem |
| POST | /respostas | `{questaoId, alternativa, prova}`. O servidor confere o gabarito, calcula os pontos e devolve `{correta, gabarito, pontos}`. Resposta repetida: recusa |
| GET | /respostas/historico | histórico só do aluno logado |
| GET | /ranking | `[{id, nome, foto, respondidas, acertos, taxa, pontos}]`, ordenado por pontos > acertos > nome. Para aluno, `nome` é só primeiro + segundo nome. Nunca e-mail, celular ou matrícula |

---

## 6. Calculado SÓ no servidor

O front só mostra; mexer pelo F12 não muda o banco nem o ranking.

- **Acerto:** gabarito conferido no servidor; o gabarito não vai para o navegador antes da resposta.
- **Pontos:** acerto 10 (fácil), 15 (médio), 20 (difícil); erro 2. Cada questão conta uma vez.
- **Patentes:** Bronze (0), Prata (500), Ouro (1 500), Platina (3 500), Diamante (7 000), cada uma com
  níveis I, II e III; Mestre (12 000), sem níveis.
- **Ranking:** posição, ordem e % de acerto.
- **Sequência de estudo:** dias seguidos com pelo menos uma questão (vale até o fim do dia seguinte).
- **Mensalidade:** vence todo mês no mesmo dia; sem pagamento, bloqueia 5 dias depois.
  Conferido em **toda** requisição do aluno, não só no login.
- **Matrícula:** AAAAMMDD + ordem do dia com 2 dígitos (ex.: 2026120901).
- **Desempenho por matéria, evolução nos simulados, placar do dia:** a partir das respostas do banco.

---

## 7. E-mail automático (envio do acesso)

**Situação hoje:** o front está pronto; falta só o backend e a conta de e-mail do cursinho (ainda não existe).
Enquanto não existir, o admin envia à mão pelo **Gmail** ou **WhatsApp** (o front abre a mensagem pronta) e
marca como enviado com `POST /alunos/:id/acesso-enviado`. Quando a conta existir, é só colocar a chave e o
remetente no `.env` do servidor: nada muda no front e nada do e-mail aparece no navegador.

**Como funciona:**
1. O admin cadastra o aluno (`POST /alunos`) com uma senha gerada na tela. O servidor salva o hash (bcrypt)
   e também a senha **criptografada** (`senha_acesso_cifrada`, AES-256-GCM, chave `SENHA_ACESSO_CHAVE`).
2. No painel, cada cartão mostra "Acesso enviado 08/12 · e-mail" ou "Acesso ainda não enviado".
   O botão grande **Enviar para N** (canto da tela) chama `POST /alunos/enviar-acessos {ids}` com todos que
   ainda não receberam.
3. Para cada aluno, o servidor decifra a senha guardada, manda o e-mail pelo serviço (Resend ou Gmail),
   grava `acesso_enviado_em` e `acesso_enviado_por = "email"` e responde `{enviados: [ids]}`.
   Aluno sem senha guardada (já entrou) fica de fora: **enviar nunca gera senha**.
4. No primeiro login do aluno, `senha_acesso_cifrada` é apagada.
5. Senha nova só em **Informações > Editar** (`PUT /alunos/:id/senha`); ela passa a ser a senha guardada para envio.

**Mensagem** (assunto "Seu acesso ao Objetivo Pré-ENEM"; a mesma que o front monta em `mostrarCredenciais`, `js/admin.js`):
```
Olá, <primeiro nome>!

Seu acesso à plataforma Objetivo Pré-ENEM foi liberado.

Matrícula: <matrícula>
Site: <FRONT_URL>
E-mail: <e-mail>
Senha: <senha>
Vencimento da mensalidade: <dd/mm/aaaa> (todo dia <N>)

Guarde essa senha. Se precisar trocar, fale com a equipe de T.I.

Bons estudos!
```
Depois de uma senha nova (Editar), o assunto é "Sua nova senha do Objetivo Pré-ENEM" e o texto avisa que a
senha antiga não funciona mais.

**Qual serviço usar** (depende do e-mail que o cursinho criar; o endereço e a chave vão só no `.env`, nunca no README nem no código):
- e-mail com domínio próprio (ex.: `contato@dominio.com.br`): Resend, com o domínio verificado (registros DNS);
- Gmail: Resend e SendGrid não aceitam Gmail como remetente; usar nodemailer com o SMTP do Gmail e uma
  **senha de app** da conta Google (`EMAIL_USUARIO` e `EMAIL_SENHA_APP` no `.env`; limite de ~500 e-mails por dia).
Escrever `servicos/email.js` com os dois jeitos (escolhe pelo `.env`). Sem as variáveis, o envio automático
fica desligado e o admin continua enviando à mão.

**Cuidados:** nunca registrar a senha em log; limitar envios (rate limit) para não virar disparador de spam;
se o serviço de e-mail falhar, não marcar como enviado e devolver quais falharam.

---

## 8. O que muda no frontend e limpeza final

Fazer **nesta ordem**, só depois que o backend estiver funcionando e testado (login, questões, respostas,
ranking e admin). Antes de apagar, guardar uma cópia (zip) da pasta `frontend/` fora do projeto.
Apagar arquivo por arquivo pelo nome, nunca com curinga (`rm *`), e de preferência mandando para a Lixeira.

1. Rodar `scripts/importar-questoes.js` e conferir no banco: mesmo número de questões que o site mostra hoje
   (3 178 com inglês, 3 176 com espanhol), com área, matéria, assunto, dificuldade, código da imagem e gabarito.
2. Mover as 160 imagens de alternativas de `frontend/dados/enem/img/` para `frontend/img/alternativas/`
   (e ajustar o caminho no banco).
3. `js/api.js`: trocar a leitura de `dados/enem` e da enem.dev pela rota `/questoes`.
4. `js/config.js`: `USE_MOCK: false` e `API_URL` com o endereço do Render. Testar o site inteiro.
**Passos 1 a 5 feitos em 08/12/2026** (os arquivos foram para a Lixeira do Mac). O `assuntos.js` FICOU:
ele tem as matérias e os assuntos que o filtro da aba Questões usa (não é segredo). As questões agora são
importadas de `backend/dados/questoes.json` (com gabarito; fica só no servidor).

5. **Apagar** (não são mais usados):
   - `frontend/dados/` (pasta inteira: questões e gabarito agora estão no banco);
   - `frontend/js/seed-teste.js` (contas de teste);
   - `frontend/js/imagens-questoes.js`, `frontend/js/recortes.js`, `frontend/js/dificuldade.js`
     (dados agora vêm da rota `/questoes`);
   - as tags `<script>` desses arquivos em `index.html`, `aluno.html` e `admin.html`;
   - em `js/api.js`: o objeto mock inteiro, `db`, `hashMock`, `marcarEnviadoMock`, `registrarAparelhoMock`,
     o código da enem.dev (`enemGet`, `baixarAnoEnem`, cache) e o `USE_MOCK` (fica só `apiReal`);
   - `teste-alunos.md` (senhas de teste).
6. Procurar o que sobrou sem uso (função, classe CSS ou arquivo que ninguém chama) e apagar também.
   Cuidado com classes montadas na hora no JS (`fogo-n${n}`, `moldura-${id}`, `area-${a}`, `tag-${a}`,
   `pag-${estado}`, `rank-${n}`, `p${n}` do pódio): não são lixo.
7. Testar tudo de novo e conferir o F12 (seção 9, teste 8).
8. **Trocar este README.** Ele é o plano do backend: no fim, substituir por um README curto do projeto pronto
   (o que é, como rodar, onde fica cada parte). Nada de senha, e-mail ou endereço interno nele.
9. **Tirar o e-mail pessoal do dono do histórico do git.** O primeiro commit foi feito com o e-mail pessoal dele.
   Pedir a ele o e-mail "noreply" do GitHub (Settings > Emails), configurar `git config user.email` com ele
   e reescrever o autor de todos os commits (`git filter-repo --mailmap` ou `git rebase --root --exec`).
   Isso exige reenviar à força (`git push --force`): **só com a aprovação dele**, e avisando antes.

As imagens das questões ficam no front (`img/questoes/<código>.avif`): o nome sorteado impede
achar a imagem pelo ano e número, e só o servidor sabe qual código é de qual questão.

---

## 9. Segurança: regras e testes

**Regras**
- Senhas com bcrypt; nunca devolver `senha_hash` em nenhuma resposta.
- **Enviar acesso** manda a mesma senha do cadastro, sem gerar outra. Para isso o servidor guarda a senha
  criptografada (AES-256-GCM, chave `SENHA_ACESSO_CHAVE` no `.env`) e a apaga no primeiro login do aluno.
  Enviar nunca gera senha: senha nova só em Informações > Editar.
- Consultas ao banco sempre parametrizadas (nada de montar SQL com texto do usuário).
- CORS só para `FRONT_URL`; helmet ligado; HTTPS no Render e na Vercel.
- Rate limit no login, no código de aparelho (4 dígitos: 5 tentativas e acabou) e no pedido de código.
- Cada rota confere **quem** está pedindo: aluno só vê e muda os próprios dados.
- Rotas de admin conferem o papel no servidor (não basta esconder o botão).
- Erros em produção sem stack trace; logs sem senha, token ou e-mail.
- Textos que os alunos digitam (nome, celular) são validados no servidor e escapados na tela.
- Foto: tipo real conferido, tamanho máximo, só da própria conta, servida só para quem está logado.

**Testes antes de lançar**
1. Login: senha errada várias vezes (tem que travar), matrícula e e-mail, mesma mensagem de erro.
2. Aluno pedindo dados de outro aluno (tem que dar 403).
3. Aluno chamando rotas de admin direto (tem que dar 403).
4. Responder a mesma questão duas vezes e mandar pontos inventados (tem que recusar).
5. Aluno bloqueado pela mensalidade usando um token antigo (tem que dar 403).
6. Aparelhos com 2 ou 3 aparelhos reais: código errado, vencido e reusado; remover aparelho e ver a sessão
   cair; apagar o localStorage para tentar burlar (tem que continuar bloqueado).
7. Script no nome ou no celular (tem que aparecer como texto, sem rodar).
8. F12: nenhuma chave, senha, e-mail de outro aluno ou gabarito antes de responder.
9. `npm audit` sem falhas graves e varredura com OWASP ZAP.
10. Conferir que o `.env` não está no git (`git ls-files | grep env` não mostra o `.env`).

---

## 10. Para depois (fora desta etapa)

- **Explicação das questões com IA:** ficou para mais tarde e foi tirada do front. Ideia: o servidor gera a
  explicação de cada questão uma vez (API do Claude, chave só no `.env`), guarda numa tabela `explicacoes`
  e o aluno vê depois de responder. Não construir agora.
- Simulado com data, mini simulado e tempo de prova.
- Questões do PPL (hoje o botão PPL mostra "Questões do PPL indisponíveis").

---

## 11. Rodar

**Frontend:** sirva a pasta `frontend/` com um servidor estático na porta 5500 (`python3 .claude/servidor_dev.py 5500`).
Com o site em `localhost`, ele chama o backend em `http://localhost:3000/api` (ver `js/config.js`).
O backend precisa estar ligado (`npm run dev`) e a conta de admin criada (`npm run criar-admin`).

**Backend:**
```
cd backend
npm install
cp .env.example .env     # preencher os valores (local: veja os comentários no arquivo)
npm run migrar           # cria as tabelas
npm run importar         # questões do front para o banco (pode rodar de novo)
npm run criar-admin      # conta da coordenação: a senha é digitada no terminal
npm run dev              # http://localhost:3000/api
npm test                 # testes (usam .env.teste e o banco plataforma_enem_teste)
```

**Detalhes do que foi construído:**
- Login errado responde **400** (e não 401): o front trata 401 como "sessão expirada" e recarrega a página.
- Cada requisição confere no banco: usuário existe, senha não foi trocada depois do login (`token_versao`),
  aparelho ainda liberado e mensalidade em dia (aluno bloqueado recebe 403; a presença responde o estado).
- `POST /alunos/enviar-acessos` responde **503** enquanto o e-mail não estiver configurado (o painel mostra o aviso);
  configurado, devolve `{ok, enviados, falharam, semSenha}`.
- `GET /respostas/historico` já traz `pontos` e `dificuldade` de cada resposta (o front pode usar direto).
- `dados/questoes.json` foi gerado em 08/12/2026 a partir do que o site mostrava (provas do INEP + enem.dev),
  já sem anuladas, texto compartilhado e geometria analítica. `npm run importar` lê dele.
- Datas no horário de Brasília (`TZ=America/Sao_Paulo`), mesmo com o Render em UTC.
