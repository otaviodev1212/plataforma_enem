// Tentativas de ataque (README, seção 9). Tudo aqui TEM que ser recusado.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import { pool } from "../src/db/pool.js";
import { SENHA_ALUNO, api, aparelho, criarAluno, desligar, ligar, loginAdmin, novoIp, todasRespostas } from "./ajuda.js";

let admin;
before(async () => { await ligar(); admin = await loginAdmin(); });
after(desligar);

describe("1. Login", () => {
  test("senha errada, e-mail inexistente e matrícula: mesma mensagem, sem dizer o que errou", async () => {
    const a = await criarAluno(admin, { entrar: false });
    const ip = novoIp();
    const erros = [
      await api("POST", "/auth/login", { ipCliente: ip, corpo: { login: a.email, senha: "errada", aparelho: aparelho("x") } }),
      await api("POST", "/auth/login", { ipCliente: ip, corpo: { login: "ninguem@teste.local", senha: "errada", aparelho: aparelho("x") } }),
      await api("POST", "/auth/login", { ipCliente: ip, corpo: { login: a.matricula, senha: "errada", aparelho: aparelho("x") } }),
    ];
    for (const r of erros) {
      assert.equal(r.status, 400);
      assert.equal(r.dados.erro, "E-mail, matrícula ou senha incorretos");
    }
  });

  test("entra com e-mail e com matrícula", async () => {
    const a = await criarAluno(admin, { entrar: false });
    const ip = novoIp();
    const porEmail = await api("POST", "/auth/login", { ipCliente: ip, corpo: { login: a.email.toUpperCase(), senha: SENHA_ALUNO, aparelho: a.ap("a") } });
    const porMatricula = await api("POST", "/auth/login", { ipCliente: ip, corpo: { login: a.matricula, senha: SENHA_ALUNO, aparelho: a.ap("a") } });
    assert.equal(porEmail.status, 200);
    assert.equal(porMatricula.status, 200);
    assert.ok(porEmail.dados.token);
    assert.match(a.matricula, /^\d{10}$/);
  });

  test("muitas senhas erradas seguidas: trava (429)", async () => {
    const ip = novoIp();
    let ultima;
    for (let i = 0; i < 11; i++) {
      ultima = await api("POST", "/auth/login", { ipCliente: ip, corpo: { login: "admin@teste.local", senha: "chute" + i } });
    }
    assert.equal(ultima.status, 429);
  });

  test("injeção de SQL no login não entra", async () => {
    const r = await api("POST", "/auth/login", { ipCliente: novoIp(), corpo: { login: "' OR 1=1 --", senha: "' OR '1'='1" } });
    assert.equal(r.status, 400);
  });

  test("token adulterado, sem assinatura ou de outro segredo: 401", async () => {
    const a = await criarAluno(admin);
    const [cab, corpo] = a.token.split(".");
    const semAssinatura = `${cab}.${corpo}.`;
    const nenhum = jwt.sign({ sub: "1", v: 0, ap: null }, "", { algorithm: "none" });
    const outroSegredo = jwt.sign({ sub: "1", v: 0, ap: null }, "segredo-de-quem-ataca-1234567890-abcdef");
    const trocado = `${cab}.${Buffer.from(JSON.stringify({ sub: "1", v: 0, ap: null })).toString("base64url")}.${a.token.split(".")[2]}`;
    for (const token of [semAssinatura, nenhum, outroSegredo, trocado, "lixo"]) {
      const r = await api("GET", "/alunos", { token });
      assert.equal(r.status, 401, token);
    }
  });

  test("sem login não acessa nada", async () => {
    for (const [m, c] of [["GET", "/questoes?ano=2020"], ["GET", "/ranking"], ["GET", "/alunos"], ["GET", "/respostas/historico"], ["POST", "/respostas"]]) {
      assert.equal((await api(m, c)).status, 401, c);
    }
  });
});

describe("2 e 3. Aluno não vê dados dos outros nem usa rotas de admin", () => {
  test("todas as rotas de admin dão 403 para aluno", async () => {
    const a = await criarAluno(admin);
    const b = await criarAluno(admin, { nome: "Diego Alves" });
    const rotas = [
      ["GET", "/alunos"], ["POST", "/alunos", { nome: "X", email: "x@x.com", senha: "123456", vencimento: "2099-01-01" }],
      ["PUT", `/alunos/${b.id}`, { nome: "Hackeado", email: "h@h.com" }], ["PUT", `/alunos/${b.id}/senha`, { senha: "nova123" }],
      ["GET", `/alunos/${b.id}/acesso`], ["DELETE", `/alunos/${b.id}`], ["POST", `/alunos/${a.id}/pagamento`, { vencimento: "2099-01-01" }],
      ["POST", `/alunos/${a.id}/aparelhos/codigo`], ["DELETE", `/alunos/${b.id}/aparelhos/qualquer`],
      ["POST", "/alunos/enviar-acessos", { ids: [b.id] }], ["POST", `/alunos/${b.id}/acesso-enviado`, { por: "email" }],
      ["PUT", "/auth/senha", { atual: SENHA_ALUNO, nova: "outra123" }],
    ];
    for (const [m, c, corpo] of rotas) {
      const r = await api(m, c, { token: a.token, corpo });
      assert.equal(r.status, 403, `${m} ${c}`);
    }
    // b continua igual
    const { rows } = await pool.query("SELECT nome FROM usuarios WHERE id = $1", [b.id]);
    assert.equal(rows[0].nome, "Diego Alves");
  });

  test("ranking para aluno: só primeiro + segundo nome, sem e-mail, celular ou matrícula", async () => {
    const a = await criarAluno(admin, { nome: "Maria de Souza Lima" });
    const r = await api("GET", "/ranking", { token: a.token });
    assert.equal(r.status, 200);
    assert.ok(r.dados.some((x) => x.nome === "Maria Souza"));
    for (const x of r.dados) assert.deepEqual(Object.keys(x).sort(), ["acertos", "foto", "id", "nome", "pontos", "respondidas", "taxa"]);
    const doAdmin = await api("GET", "/ranking", { token: admin });
    assert.ok(doAdmin.dados.some((x) => x.nome === "Maria de Souza Lima"));
  });

  test("histórico mostra só as respostas do próprio aluno", async () => {
    const a = await criarAluno(admin);
    const b = await criarAluno(admin);
    await api("POST", "/respostas", { token: a.token, corpo: { questaoId: "enem-2020-101", alternativa: "A" } });
    const hb = await api("GET", "/respostas/historico", { token: b.token });
    assert.equal(hb.dados.length, 0);
  });
});

describe("4. Respostas e pontos", () => {
  test("questões vão sem gabarito", async () => {
    const a = await criarAluno(admin);
    const r = await api("GET", "/questoes?ano=2020", { token: a.token });
    assert.equal(r.status, 200);
    assert.equal(r.dados.length, 3);
    assert.ok(!/gabarito/i.test(r.texto));
  });

  test("pontos e acerto calculados no servidor; pontos inventados são ignorados", async () => {
    const a = await criarAluno(admin);
    const certa = await api("POST", "/respostas", { token: a.token, corpo: { questaoId: "enem-2020-101", alternativa: "A", pontos: 9999, correta: true } });
    assert.equal(certa.status, 201);
    assert.deepEqual(certa.dados, { correta: true, gabarito: "A", pontos: 15, dificuldade: "medio" });
    const errada = await api("POST", "/respostas", { token: a.token, corpo: { questaoId: "enem-2020-102", alternativa: "A", correta: true } });
    assert.equal(errada.dados.correta, false);
    assert.equal(errada.dados.pontos, 2);
    const dificil = await api("POST", "/respostas", { token: a.token, corpo: { questaoId: "enem-2020-103", alternativa: "C" } });
    assert.equal(dificil.dados.pontos, 20);
    const rank = await api("GET", "/ranking", { token: a.token });
    assert.equal(rank.dados.find((x) => x.id === a.id).pontos, 37);
  });

  test("responder a mesma questão de novo: recusa (409)", async () => {
    const a = await criarAluno(admin);
    await api("POST", "/respostas", { token: a.token, corpo: { questaoId: "enem-2020-102", alternativa: "A" } });
    const de_novo = await api("POST", "/respostas", { token: a.token, corpo: { questaoId: "enem-2020-102", alternativa: "B" } });
    assert.equal(de_novo.status, 409);
    const { rows } = await pool.query("SELECT count(*) AS n FROM respostas WHERE usuario_id = $1", [a.id]);
    assert.equal(rows[0].n, 1);
  });

  test("questão inexistente ou alternativa inválida: recusa", async () => {
    const a = await criarAluno(admin);
    assert.equal((await api("POST", "/respostas", { token: a.token, corpo: { questaoId: "enem-1999-1", alternativa: "A" } })).status, 404);
    assert.equal((await api("POST", "/respostas", { token: a.token, corpo: { questaoId: "enem-2020-101", alternativa: "Z" } })).status, 400);
  });
});

describe("5. Mensalidade", () => {
  test("aluno bloqueado não entra, e o token antigo para de funcionar", async () => {
    const a = await criarAluno(admin);
    // vencimento há 10 dias: passou da tolerância de 5
    const d = new Date(); d.setDate(d.getDate() - 10);
    const venc = d.toLocaleDateString("sv-SE");
    await pool.query("UPDATE usuarios SET vencimento = $2 WHERE id = $1", [a.id, venc]);
    assert.equal((await api("GET", "/questoes?ano=2020", { token: a.token })).status, 403);
    assert.equal((await api("POST", "/respostas", { token: a.token, corpo: { questaoId: "enem-2020-101", alternativa: "A" } })).status, 403);
    const presenca = await api("POST", "/auth/presenca", { token: a.token, corpo: { online: true } });
    assert.equal(presenca.dados.pagamento.estado, "bloqueado");
    const login = await api("POST", "/auth/login", { ipCliente: novoIp(), corpo: { login: a.email, senha: SENHA_ALUNO, aparelho: a.ap("a") } });
    assert.equal(login.status, 403);
    // pagamento registrado: volta na hora
    await api("POST", `/alunos/${a.id}/pagamento`, { token: admin, corpo: { vencimento: "2099-02-10" } });
    assert.equal((await api("GET", "/questoes?ano=2020", { token: a.token })).status, 200);
  });
});

describe("6. Aparelhos", () => {
  test("terceiro aparelho é barrado; código errado conta tentativas; código certo libera e derruba o mais antigo", async () => {
    const a = await criarAluno(admin); // aparelho "a"
    const ip = novoIp();
    const entrar = (s, extra = {}) => api("POST", "/auth/login", { ipCliente: ip, corpo: { login: a.email, senha: SENHA_ALUNO, aparelho: a.ap(s), ...extra } });
    const b = await entrar("b");
    assert.equal(b.status, 200);
    const c = await entrar("c");
    assert.equal(c.status, 403);
    assert.equal(c.dados.codigo, "APARELHO_BLOQUEADO");

    // apagar o "localStorage" não adianta: aparelho novo continua barrado
    assert.equal((await entrar("d")).status, 403);

    // pedido de código aparece para o admin
    await api("POST", "/auth/pedir-codigo", { ipCliente: ip, corpo: { login: a.email, senha: SENHA_ALUNO, aparelho: a.ap("c") } });
    const lista = await api("GET", "/alunos", { token: admin });
    assert.equal(lista.dados.find((x) => x.id === a.id).pedidoAparelho.nome, a.ap("c").nome);

    // código errado 5 vezes cancela
    await api("POST", `/alunos/${a.id}/aparelhos/codigo`, { token: admin });
    let r;
    for (let i = 0; i < 5; i++) r = await entrar("c", { codigo: "abcd" });
    assert.match(r.dados.erro, /cancelado/);
    const gerado = await api("POST", `/alunos/${a.id}/aparelhos/codigo`, { token: admin });
    const errado = String((Number(gerado.dados.codigo) + 1) % 10000).padStart(4, "0");
    assert.match((await entrar("c", { codigo: errado })).dados.erro, /Restam 4/);

    // código certo: entra; usado uma vez só
    await pool.query("UPDATE aparelhos SET ultimo_acesso = now() - interval '1 day' WHERE aparelho_id = $1", [a.ap("a").id]);
    const ok = await entrar("c", { codigo: gerado.dados.codigo });
    assert.equal(ok.status, 200);
    assert.equal((await entrar("d", { codigo: gerado.dados.codigo })).status, 403);
    // o aparelho "a" (usado há mais tempo) saiu: a sessão dele cai
    assert.equal((await api("GET", "/ranking", { token: a.token })).status, 401);
    assert.equal((await api("GET", "/ranking", { token: b.dados.token })).status, 200);

    // admin remove o aparelho "b": cai na hora
    await api("DELETE", `/alunos/${a.id}/aparelhos/${encodeURIComponent(a.ap("b").id)}`, { token: admin });
    assert.equal((await api("GET", "/ranking", { token: b.dados.token })).status, 401);
  });

  test("código vencido não vale", async () => {
    const a = await criarAluno(admin);
    const ip = novoIp();
    await api("POST", "/auth/login", { ipCliente: ip, corpo: { login: a.email, senha: SENHA_ALUNO, aparelho: a.ap("b") } });
    const g = await api("POST", `/alunos/${a.id}/aparelhos/codigo`, { token: admin });
    await pool.query("UPDATE codigos_aparelho SET expira_em = now() - interval '1 minute' WHERE usuario_id = $1", [a.id]);
    const r = await api("POST", "/auth/login", { ipCliente: ip, corpo: { login: a.email, senha: SENHA_ALUNO, aparelho: a.ap("c"), codigo: g.dados.codigo } });
    assert.equal(r.status, 403);
    assert.match(r.dados.erro, /não vale/);
  });
});

describe("7. Texto com script é guardado como texto", () => {
  test("nome com <script> volta igual (quem mostra na tela escapa)", async () => {
    const nome = "<script>alert(1)</script> Silva";
    const a = await criarAluno(admin, { nome });
    const lista = await api("GET", "/alunos", { token: admin });
    assert.equal(lista.dados.find((x) => x.id === a.id).nome, nome);
    assert.match(lista.headers.get("content-type"), /application\/json/);
  });

  test("celular com lixo é recusado", async () => {
    const a = await criarAluno(admin);
    const r = await api("PUT", "/auth/celular", { token: a.token, corpo: { celular: "<img src=x onerror=alert(1)>" } });
    assert.equal(r.status, 400);
  });
});

describe("Senha e envio do acesso", () => {
  test("senha do cadastro fica guardada até o primeiro login; depois some", async () => {
    const a = await criarAluno(admin, { entrar: false });
    assert.equal((await api("GET", `/alunos/${a.id}/acesso`, { token: admin })).dados.senha, SENHA_ALUNO);
    await api("POST", "/auth/login", { ipCliente: novoIp(), corpo: { login: a.email, senha: SENHA_ALUNO, aparelho: a.ap("a") } });
    assert.equal((await api("GET", `/alunos/${a.id}/acesso`, { token: admin })).dados.senha, null);
    const { rows } = await pool.query("SELECT senha_hash, senha_acesso_cifrada FROM usuarios WHERE id = $1", [a.id]);
    assert.match(rows[0].senha_hash, /^\$2[aby]\$12\$/);
    assert.equal(rows[0].senha_acesso_cifrada, null);
  });

  test("senha guardada fica criptografada no banco", async () => {
    const a = await criarAluno(admin, { entrar: false });
    const { rows } = await pool.query("SELECT senha_acesso_cifrada FROM usuarios WHERE id = $1", [a.id]);
    assert.ok(!rows[0].senha_acesso_cifrada.includes(SENHA_ALUNO));
  });

  test("admin troca a senha: o login antigo do aluno cai", async () => {
    const a = await criarAluno(admin);
    await api("PUT", `/alunos/${a.id}/senha`, { token: admin, corpo: { senha: "novasenha9" } });
    assert.equal((await api("GET", "/ranking", { token: a.token })).status, 401);
  });

  test("envio automático desligado sem e-mail no .env (não finge que enviou)", async () => {
    const a = await criarAluno(admin, { entrar: false });
    const r = await api("POST", "/alunos/enviar-acessos", { token: admin, corpo: { ids: [a.id] } });
    assert.equal(r.status, 503);
  });
});

describe("Foto", () => {
  const JPEG = "data:image/jpeg;base64," + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]).toString("base64");
  test("sem aceitar o termo: recusa; com o termo: guarda a data e a versão", async () => {
    const a = await criarAluno(admin);
    assert.equal((await api("PUT", "/auth/foto", { token: a.token, corpo: { foto: JPEG, termoFoto: null } })).status, 400);
    const r = await api("PUT", "/auth/foto", { token: a.token, corpo: { foto: JPEG, termoFoto: "2026-12-08" } });
    assert.equal(r.status, 200);
    assert.equal(r.dados.termoFoto.versao, "2026-12-08");
    const sem = await api("DELETE", "/auth/foto", { token: a.token });
    assert.equal(sem.dados.foto, null);
    assert.equal(sem.dados.termoFoto.versao, "2026-12-08");
  });

  test("arquivo que não é JPEG de verdade: recusa", async () => {
    const a = await criarAluno(admin);
    const falso = "data:image/jpeg;base64," + Buffer.from("<svg onload=alert(1)>".repeat(10)).toString("base64");
    assert.equal((await api("PUT", "/auth/foto", { token: a.token, corpo: { foto: falso, termoFoto: "2026-12-08" } })).status, 400);
  });
});

describe("Proteções gerais", () => {
  test("CORS só para o site da plataforma", async () => {
    const outro = await api("GET", "/saude", { headers: { Origin: "https://site-do-atacante.com" } });
    assert.equal(outro.headers.get("access-control-allow-origin"), "http://localhost:5500");
  });

  test("cabeçalhos de segurança e sem x-powered-by", async () => {
    const r = await api("GET", "/saude");
    assert.equal(r.headers.get("x-powered-by"), null);
    assert.ok(r.headers.get("x-content-type-options"));
    assert.ok(r.headers.get("strict-transport-security"));
    assert.equal(r.headers.get("cache-control"), "no-store");
  });

  test("JSON quebrado ou grande demais: erro sem detalhes internos", async () => {
    const quebrado = await api("POST", "/auth/login", { ipCliente: novoIp(), corpo: "{isso não é json" });
    assert.equal(quebrado.status, 400);
    assert.deepEqual(quebrado.dados, { erro: "Dados inválidos" });
    const grande = await api("POST", "/auth/login", { ipCliente: novoIp(), corpo: JSON.stringify({ login: "x".repeat(400_000) }) });
    assert.equal(grande.status, 413);
  });

  test("8. Nenhuma resposta da API vazou hash, senha guardada ou detalhe interno", () => {
    const tudo = todasRespostas.join("\n");
    assert.ok(!/senha_hash|senhaHash|senha_acesso|token_versao|\$2[aby]\$/.test(tudo), "vazou campo secreto");
    assert.ok(!/at .*\.js:\d+|node_modules|SELECT |INSERT /.test(tudo), "vazou stack ou SQL");
  });
});
