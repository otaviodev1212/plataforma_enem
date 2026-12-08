// As respostas têm o mesmo formato do modo teste (frontend/js/api.js), para o front funcionar só trocando USE_MOCK.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { pool } from "../src/db/pool.js";
import { prefixoMatricula } from "../src/servicos/regras.js";
import { api, criarAluno, desligar, ligar, loginAdmin } from "./ajuda.js";

let admin;
before(async () => { await ligar(); admin = await loginAdmin(); });
after(desligar);

describe("Alunos (painel)", () => {
  test("matrícula = AAAAMMDD + ordem do dia", async () => {
    const a = await criarAluno(admin, { entrar: false });
    const b = await criarAluno(admin, { entrar: false });
    const p = prefixoMatricula();
    assert.equal(a.matricula, p + "01");
    assert.equal(b.matricula, p + "02");
  });

  test("e-mail repetido e dados inválidos são recusados", async () => {
    const a = await criarAluno(admin, { entrar: false });
    const rep = await api("POST", "/alunos", { token: admin, corpo: { nome: "Outro", email: a.email.toUpperCase(), senha: "123456", vencimento: "2099-01-10" } });
    assert.equal(rep.status, 409);
    for (const corpo of [
      { nome: "", email: "x1@t.com", senha: "123456", vencimento: "2099-01-10" },
      { nome: "X", email: "sem-arroba", senha: "123456", vencimento: "2099-01-10" },
      { nome: "X", email: "x2@t.com", senha: "123", vencimento: "2099-01-10" },
      { nome: "X", email: "x3@t.com", senha: "123456", vencimento: "2099-02-31" },
      { nome: "X", email: "x4@t.com", senha: "123456", vencimento: "2099-01-10", celular: "123" },
    ]) assert.equal((await api("POST", "/alunos", { token: admin, corpo })).status, 400, JSON.stringify(corpo));
  });

  test("lista no formato do painel", async () => {
    const a = await criarAluno(admin);
    await api("POST", "/respostas", { token: a.token, corpo: { questaoId: "enem-2020-101", alternativa: "A" } });
    await api("POST", "/auth/presenca", { token: a.token, corpo: { online: true } });
    await api("POST", `/alunos/${a.id}/acesso-enviado`, { token: admin, corpo: { por: "whatsapp" } });
    const lista = await api("GET", "/alunos", { token: admin });
    const x = lista.dados.find((y) => y.id === a.id);
    assert.equal(x.respondidas, 1);
    assert.equal(x.acertos, 1);
    assert.deepEqual(x.sequencia, { dias: 1, esperando: false });
    assert.equal(x.pagamento.estado, "em-dia");
    assert.equal(x.aparelhos.length, 1);
    assert.equal(x.saiu, false);
    assert.ok(x.ultimoAcesso);
    assert.equal(x.acessoEnviado.por, "whatsapp");
    assert.match(x.criadoEm, /^\d{4}-\d{2}-\d{2}T/);
  });

  test("editar, pagamento e remover", async () => {
    const a = await criarAluno(admin);
    const ed = await api("PUT", `/alunos/${a.id}`, { token: admin, corpo: { nome: "Ana Editada", email: "editada@teste.local", celular: "(11) 98765-4321" } });
    assert.equal(ed.dados.celular, "11987654321");
    const pg = await api("POST", `/alunos/${a.id}/pagamento`, { token: admin, corpo: { vencimento: "2099-03-10" } });
    assert.equal(pg.dados.pagamento.vencimento, "2099-03-10");
    assert.equal((await pool.query("SELECT count(*) AS n FROM pagamentos WHERE usuario_id = $1", [a.id])).rows[0].n, 1);
    assert.equal((await api("DELETE", `/alunos/${a.id}`, { token: admin })).status, 200);
    assert.equal((await api("GET", "/ranking", { token: a.token })).status, 401);
    assert.equal((await pool.query("SELECT count(*) AS n FROM respostas WHERE usuario_id = $1", [a.id])).rows[0].n, 0);
  });

  test("admin não remove outro admin pela rota de alunos", async () => {
    const r = await api("DELETE", "/alunos/1", { token: admin });
    assert.equal(r.status, 404);
  });
});

describe("Conta do aluno", () => {
  test("login devolve o usuário sem segredos; presença devolve os próprios dados", async () => {
    const a = await criarAluno(admin, { entrar: false });
    const l = await api("POST", "/auth/login", { corpo: { login: a.email, senha: "aluno123", aparelho: a.ap("a") } });
    assert.deepEqual(Object.keys(l.dados.usuario).sort(),
      ["celular", "criadoEm", "email", "foto", "id", "matricula", "nome", "papel", "termoFoto", "vencimento"]);
    const p = await api("POST", "/auth/presenca", { token: l.dados.token, corpo: { online: false } });
    assert.equal(p.dados.aparelhoLiberado, true);
    assert.equal(p.dados.dados.matricula, a.matricula);
  });

  test("celular: valida e apaga com vazio", async () => {
    const a = await criarAluno(admin);
    assert.equal((await api("PUT", "/auth/celular", { token: a.token, corpo: { celular: "+55 (21) 3456-7890" } })).dados.celular, "2134567890");
    assert.equal((await api("PUT", "/auth/celular", { token: a.token, corpo: { celular: "" } })).dados.celular, "");
  });

  test("pedido de código com aparelho já liberado", async () => {
    const a = await criarAluno(admin);
    const r = await api("POST", "/auth/pedir-codigo", { corpo: { login: a.email, senha: "aluno123", aparelho: a.ap("a") } });
    assert.deepEqual(r.dados, { ok: true, jaLiberado: true });
  });
});

describe("Questões e histórico", () => {
  test("anos, filtro por área e histórico com pontos", async () => {
    const a = await criarAluno(admin);
    assert.deepEqual((await api("GET", "/questoes/anos", { token: a.token })).dados, [2020]);
    assert.equal((await api("GET", "/questoes?ano=2020&area=humanas", { token: a.token })).dados.length, 0);
    assert.equal((await api("GET", "/questoes?ano=abc", { token: a.token })).status, 400);
    await api("POST", "/respostas", { token: a.token, corpo: { questaoId: "enem-2020-103", alternativa: "C", prova: "simulado" } });
    const h = await api("GET", "/respostas/historico", { token: a.token });
    const r = h.dados[0];
    assert.equal(r.questaoId, "enem-2020-103");
    assert.equal(r.prova, "simulado");
    assert.equal(r.gabarito, "C");
    assert.equal(r.correta, true);
    assert.equal(r.pontos, 20);
    assert.equal(r.area, "natureza");
  });

  test("ranking ordenado por pontos > acertos > nome", async () => {
    const r = await api("GET", "/ranking", { token: admin });
    for (let i = 1; i < r.dados.length; i++) {
      const [x, y] = [r.dados[i - 1], r.dados[i]];
      assert.ok(x.pontos > y.pontos || (x.pontos === y.pontos && (x.acertos > y.acertos || (x.acertos === y.acertos && x.nome.localeCompare(y.nome, "pt-BR") <= 0))));
    }
  });
});
