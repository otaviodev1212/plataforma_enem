// Camada de acesso a dados: tudo vem do backend (API em CONFIG.API_URL).
// - Questões: GET /questoes (sem gabarito; o servidor confere a resposta).
// - Usuários, respostas, pontos e ranking: calculados no servidor.
// Nada de senha, chave ou gabarito fica aqui.

const AREAS = {
  linguagens: "Linguagens",
  humanas: "Ciências Humanas",
  natureza: "Ciências da Natureza",
  matematica: "Matemática",
};
const PROVAS = { enem: "ENEM", ppl: "PPL" };
const LINGUAS = { ingles: "Inglês", espanhol: "Espanhol" };
const LETRAS = ["A", "B", "C", "D", "E"];

// Versões antigas guardavam as provas (com gabarito) no navegador: apaga o que sobrou
Object.keys(sessionStorage).filter((k) => k.startsWith("enem_cache_") || k === "enem_anos").forEach((k) => sessionStorage.removeItem(k));
["enem_usuarios", "enem_respostas", "enem_seed_v2", "enem_anos_sem_lingua", "enem_limpa_prof_v1"].forEach((k) => localStorage.removeItem(k));

/* ------------------------------------------------------------------ */
/* Backend (fetch)                                                     */
/* ------------------------------------------------------------------ */
const http = {
  async req(metodo, caminho, corpo) {
    const token = localStorage.getItem("enem_token");
    let resp;
    try {
      resp = await fetch(CONFIG.API_URL + caminho, {
        method: metodo,
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: "Bearer " + token } : {}),
        },
        body: corpo ? JSON.stringify(corpo) : undefined,
      });
    } catch {
      throw new Error("Não foi possível conectar ao servidor. Verifique a internet e tente de novo.");
    }
    const dados = await resp.json().catch(() => ({}));
    if (resp.status === 401) { sair(); throw new Error("Sessão expirada"); }
    if (!resp.ok) {
      const erro = new Error(dados.erro || "Erro na requisição");
      erro.codigo = dados.codigo; // ex.: "APARELHO_BLOQUEADO" (mostra o campo do código no login)
      throw erro;
    }
    return dados;
  },
};

const apiReal = {
  // { login, senha }: login é o e-mail ou a matrícula; o servidor descobre qual é
  async login(d) { const r = await http.req("POST", "/auth/login", { ...d, aparelho: aparelhoAtual() }); salvarSessao(r); return r.usuario; },
  trocarSenha: (d) => http.req("PUT", "/auth/senha", d),
  trocarFoto: async (foto, aceitouTermo) => { const u = await http.req("PUT", "/auth/foto", { foto, termoFoto: aceitouTermo ? TERMO_FOTO_VERSAO : null }); localStorage.setItem("enem_usuario", JSON.stringify(u)); return u; },
  removerFoto: async () => { const u = await http.req("DELETE", "/auth/foto"); localStorage.setItem("enem_usuario", JSON.stringify(u)); return u; },
  trocarCelular: async (celular) => { const u = await http.req("PUT", "/auth/celular", { celular: limparCelular(celular) }); localStorage.setItem("enem_usuario", JSON.stringify(u)); return u; },
  // Presença: o aluno avisa que está com a plataforma aberta (online) ou que saiu
  presenca: (online) => http.req("POST", "/auth/presenca", { online: !!online, aparelho: aparelhoAtual() }),
  // Aluno bloqueado pede o código: precisa de login + senha certos (o servidor confere e limita)
  pedirCodigoAparelho: (d) => http.req("POST", "/auth/pedir-codigo", { ...d, aparelho: aparelhoAtual() }),
  recusarPedidoAparelho: (alunoId) => http.req("DELETE", "/alunos/" + alunoId + "/aparelhos/pedido"),
  gerarCodigoAparelho: (alunoId) => http.req("POST", "/alunos/" + alunoId + "/aparelhos/codigo"),
  removerAparelho: (alunoId, aparelhoId) => http.req("DELETE", "/alunos/" + alunoId + "/aparelhos/" + encodeURIComponent(aparelhoId)),
  listarAlunos: () => http.req("GET", "/alunos"),
  criarAluno: (d) => http.req("POST", "/alunos", d),
  redefinirSenhaAluno: (id, senha) => http.req("PUT", "/alunos/" + id + "/senha", { senha }),
  senhaDeAcesso: (id) => http.req("GET", "/alunos/" + id + "/acesso"),
  enviarAcessos: (ids) => http.req("POST", "/alunos/enviar-acessos", { ids }),
  marcarAcessoEnviado: (id, por) => http.req("POST", "/alunos/" + id + "/acesso-enviado", { por }),
  editarAluno: (id, d) => http.req("PUT", "/alunos/" + id, { nome: d.nome, email: d.email, celular: limparCelular(d.celular) }),
  excluirAluno: (id) => http.req("DELETE", "/alunos/" + id),
  registrarPagamento: (id, vencimento) => http.req("POST", "/alunos/" + id + "/pagamento", { vencimento }),
  responder: (q, alternativa) => http.req("POST", "/respostas", {
    questaoId: q.id, alternativa, prova: q.prova, ano: q.ano, numero: q.numero, area: q.area,
  }),
  historico: () => http.req("GET", "/respostas/historico"),
  ranking: () => http.req("GET", "/ranking"),
};

/* ------------------------------------------------------------------ */
/* Questões (do servidor)                                              */
/* ------------------------------------------------------------------ */
// Um ano de cada vez; guardado só na memória da página (duas buscas iguais viram uma)
const memoriaQuestoes = {};
function questoesEnemDoAno(ano, lingua = "ingles") {
  const k = `${ano}-${lingua}`;
  if (!memoriaQuestoes[k]) {
    memoriaQuestoes[k] = http.req("GET", `/questoes?ano=${encodeURIComponent(ano)}&lingua=${encodeURIComponent(lingua)}`)
      .catch((err) => { delete memoriaQuestoes[k]; throw err; });
  }
  return memoriaQuestoes[k];
}
let promessaAnos = null;
function anosEnem() {
  if (!promessaAnos) promessaAnos = http.req("GET", "/questoes/anos").catch((err) => { promessaAnos = null; throw err; });
  return promessaAnos;
}

/* ---------------- Celular ----------------
   Guardado só com os números (DDD + número: 10 ou 11 dígitos). Na tela: (11) 98765-4321.
   O servidor valida do mesmo jeito. */
// Nome que os outros veem (ranking e Perfil): primeiro + segundo nome, pulando "de/da/do/dos/das/e".
// "Ana Beatriz Souza" -> "Ana Beatriz"; "Maria de Souza" -> "Maria Souza". O nome completo fica só nos dados.
function nomeCurto(nome) {
  const partes = String(nome || "").trim().split(/\s+/).filter(Boolean);
  const segundo = partes.slice(1).find((p) => !/^(de|da|do|das|dos|e|d')$/i.test(p));
  return [partes[0], segundo].filter(Boolean).join(" ");
}
// Versão do termo da foto: se o texto mudar, troque a data e todos aceitam de novo
const TERMO_FOTO_VERSAO = "2026-12-08";

function limparCelular(valor) {
  const d = String(valor || "").replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, ""); // tira o +55 se vier junto
  if (!d) return "";
  if (!/^[1-9][1-9]\d{8,9}$/.test(d)) throw new Error("Celular inválido: use DDD + número, ex.: (11) 98765-4321");
  return d;
}
function formatarCelular(d) {
  if (!d) return "";
  return d.length === 11 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}` : `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
}

/* ---------------- Pontos ----------------
   Calculados no SERVIDOR (cada resposta do histórico já vem com os pontos). Aqui só soma para mostrar. */
function pontosDe(lista) { return lista.reduce((s, r) => s + (Number(r.pontos) || 0), 0); }
// Sequência de estudo: dias seguidos com pelo menos uma questão. Se estudou ontem e ainda não hoje,
// continua valendo até o fim do dia (esperando = true). O servidor calcula igual (painel do admin).
function sequenciaDe(hist) {
  const dia = (d) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
  const dias = new Set(hist.map((r) => dia(new Date(r.respondidaEm))));
  const hoje = new Date(), d = new Date();
  const estudouHoje = dias.has(dia(hoje));
  if (!estudouHoje) d.setDate(d.getDate() - 1);
  let dias_ = 0;
  while (dias.has(dia(d))) { dias_++; d.setDate(d.getDate() - 1); }
  return { dias: dias_, esperando: dias_ > 0 && !estudouHoje };
}
/* Mensalidade: 1 mês de acesso por pagamento. Vence todo mês no mesmo dia (ex.: dia 10) e tem
   5 dias de tolerância: sem pagamento, o acesso bloqueia no dia 15. O admin registra o pagamento no painel.
   O servidor confere em TODA requisição do aluno (não só no login). */
const TOLERANCIA_PAGAMENTO = 5;
function dataLocal(iso) { const [a, m, d] = String(iso).slice(0, 10).split("-").map(Number); return new Date(a, m - 1, d); }
function isoData(d) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }
function somarMeses(iso, n, dia = dataLocal(iso).getDate()) {
  const d = dataLocal(iso);
  const alvo = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const ultimo = new Date(alvo.getFullYear(), alvo.getMonth() + 1, 0).getDate();
  alvo.setDate(Math.min(dia, ultimo)); // dia 31 em mês de 30 dias vira 30
  return isoData(alvo);
}
function somarDias(iso, n) { const d = dataLocal(iso); d.setDate(d.getDate() + n); return isoData(d); }
// Primeiro vencimento ao liberar: 1 mês de acesso, no dia de pagamento (padrão 10)
function primeiroVencimento(dia = 10, hoje = new Date()) {
  const daquiUmMes = somarMeses(isoData(hoje), 1);
  let v = somarMeses(isoData(new Date(hoje.getFullYear(), hoje.getMonth(), 1)), 0, dia);
  while (v < daquiUmMes) v = somarMeses(v, 1, dia);
  return v;
}
// Pagamento registrado: mais 1 mês a partir do vencimento. Se estava atrasado há mais de um mês,
// o próximo vencimento é o primeiro depois de hoje (no mesmo dia do mês).
function vencimentoDepoisDoPagamento(vencimento, hoje = new Date()) {
  const dia = dataLocal(vencimento).getDate();
  let v = somarMeses(vencimento, 1, dia);
  while (v < isoData(hoje)) v = somarMeses(v, 1, dia);
  return v;
}
const MSG_BLOQUEIO_PAGAMENTO = "Seu acesso está bloqueado porque a mensalidade não foi paga. Fale com a coordenação do cursinho.";

/* ---------------- Aparelho ----------------
   Cada navegador ganha um código aleatório guardado nele (não identifica a pessoa, só o aparelho).
   A conta do aluno fica presa aos aparelhos registrados: no máximo LIMITE_APARELHOS.
   A trava de verdade é feita no servidor. */
const LIMITE_APARELHOS = 2;
function idDoAparelho() {
  let id = localStorage.getItem("enem_aparelho_id");
  if (!id) {
    id = crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
    localStorage.setItem("enem_aparelho_id", id);
  }
  return id;
}
// Nome legível do aparelho: "iPhone · Safari", "Windows · Chrome"...
function nomeDoAparelho(ua = navigator.userAgent) {
  const sistema = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "iPad"
    : /Android/.test(ua) ? (/Mobile/.test(ua) ? "Celular Android" : "Tablet Android")
    : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /CrOS/.test(ua) ? "Chromebook" : /Linux/.test(ua) ? "Linux" : "Aparelho";
  const navegador = /Edg\//.test(ua) ? "Edge" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /OPR\//.test(ua) ? "Opera"
    : /Firefox|FxiOS/.test(ua) ? "Firefox" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "Navegador";
  return `${sistema} · ${navegador}`;
}
function tipoDoAparelho(nome) {
  return /iPhone|Celular|Android|iPad|Tablet/.test(nome) ? "celular" : "computador";
}
function aparelhoAtual() { return { id: idDoAparelho(), nome: nomeDoAparelho() }; }
/* ------------------------------------------------------------------ */
/* Sessão                                                              */
/* ------------------------------------------------------------------ */
function salvarSessao({ token, usuario }) {
  localStorage.setItem("enem_token", token);
  localStorage.setItem("enem_usuario", JSON.stringify(usuario));
}
function usuarioAtual() {
  return JSON.parse(localStorage.getItem("enem_usuario") || "null");
}
function sair() {
  localStorage.removeItem("enem_token");
  localStorage.removeItem("enem_usuario");
  location.href = "index.html";
}
function paginaDoPapel(papel) {
  return papel === "admin" ? "admin.html" : "aluno.html";
}
function protegerPagina(papel) {
  const u = usuarioAtual();
  if (!u) { location.href = "index.html"; return null; }
  if (papel && u.papel !== papel) { location.href = paginaDoPapel(u.papel); return null; }
  return u;
}

/* ------------------------------------------------------------------ */
/* API usada pelas telas                                               */
/* ------------------------------------------------------------------ */
const api = {
  ...apiReal,
  anosEnem,
  // filtros: { prova: "enem"|"ppl", ano, area, assunto, lingua }
  async buscarQuestoes({ prova, ano, area, assunto, lingua }) {
    if (prova !== "enem" || !ano) return [];
    return (await questoesEnemDoAno(ano, lingua || "ingles"))
      .filter((q) => !area || q.area === area)
      .filter((q) => !assunto || (FOLHAS[assunto] || [assunto]).includes(q.assunto)) // matéria ou assunto
      .filter((q) => !q.lingua || q.lingua === (lingua || "ingles"));
  },
};

/* ------------------------------------------------------------------ */
/* Helpers de UI compartilhados                                        */
/* ------------------------------------------------------------------ */
function escapar(t) {
  return String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
// Markdown simples (o que a enem.dev usa): **negrito**, *itálico*, imagens e quebras de linha
function markdown(texto) {
  if (!texto) return "";
  const imagens = [];
  const texto0 = String(texto)
    // potências vindas quebradas da API: "10^{-2}​−2​​" vira 10 com expoente
    .replace(/\^\{\s*([^}]*?)\s*\}(?:\d+)?​[^​\n]*​+/g, (_, e) => `\u0001${e.replace(/-/g, "−")}\u0002`)
    .replace(/\x05/g, "|") // barras de módulo que vieram como caractere de controle
    .replace(/[\x00\x03\x04\x06-\x08\x0b\x0c\x0e-\x1f]/g, "");
  let t = escapar(texto0)
    // guarda as imagens para não mexer nos endereços delas
    .replace(/!\[[^\]]*\]\((https:\/\/[^)\s]+|img\/alternativas\/[\w./-]+)\)/g, (_, url) => { imagens.push(url); return `\u0000${imagens.length - 1}\u0000`; })
    // caracteres "escapados" (\- \* \_ ...) viram o próprio caractere
    .replace(/\\([\\`*_{}\[\]()#+\-.!|~=])/g, (_, c) => `&#${c.charCodeAt(0)};`)
    .replace(/\u00a0/g, " ")
    // poucas quest\u00f5es trazem HTML no texto: \u00edndice/expoente viram de verdade, o resto some
    .replace(/&lt;(sub|sup)&gt;([^&<]{1,12})&lt;\/\1&gt;/gi, (_, tag, v) => `<${tag.toLowerCase()}>${v}</${tag.toLowerCase()}>`)
    .replace(/&lt;\/?(strong|b)&gt;/gi, "**")
    .replace(/&lt;\/?(p|span|div|em|i)(\s[^&]*?)?&gt;/gi, "")
    .replace(/&amp;([aeiou])(acute|grave|circ|tilde);/gi, (m, l, a) => ({ acute: "\u0301", grave: "\u0300", circ: "\u0302", tilde: "\u0303" }[a] ? (l + { acute: "\u0301", grave: "\u0300", circ: "\u0302", tilde: "\u0303" }[a]).normalize("NFC") : m))
    .replace(/&amp;ccedil;/g, "\u00e7")
    .replace(/\u0001([^\u0002]*)\u0002/g, "<sup>$1</sup>");

  const inline = (s) => s
    .replace(/\*\*([^*\n]+?)\*\*/g, "<b>$1</b>")
    .replace(/__([^_\n]+?)__/g, "<b>$1</b>")
    .replace(/(^|[^*\p{L}\d])\*(?!\s)([^*\n]+?)\*(?![\p{L}\d])/gu, "$1<i>$2</i>")
    .replace(/(^|[^_\p{L}\d])_(?!\s)([^_\n]+?)_(?![\p{L}\d])/gu, "$1<i>$2</i>")
    .replace(/(\d)_(\p{L})_(?![\p{L}\d])/gu, "$1<i>$2</i>"); // variável depois de número: 2_h_

  t = t.split(/\n{2,}/).map((bloco) => {
    const linhas = bloco.split("\n").filter((l) => l.trim());
    if (!linhas.length) return "";
    if (linhas.every((l) => /^\s*[*\-•]\s+/.test(l))) {
      return `<ul>${linhas.map((l) => `<li>${inline(l.replace(/^\s*[*\-•]\s+/, "").replace(/^&#45;\s*/, ""))}</li>`).join("")}</ul>`;
    }
    const titulo = bloco.match(/^#{1,6}\s+(.*)$/s);
    if (titulo) return `<p class="md-titulo">${inline(titulo[1])}</p>`;
    return `<p>${inline(bloco.trim()).replace(/ {2,}\n|\n/g, "<br>")}</p>`;
  }).join("");

  return t.replace(/\u0000(\d+)\u0000/g, (_, i) =>
    `<img class="questao-img" src="${imagens[i]}" alt="Imagem da questão" loading="lazy">`);
}
function gerarSenha() {
  const c = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint32Array(8)), (n) => c[n % c.length]).join("");
}
function toast(msg) {
  let t = document.getElementById("toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; t.className = "toast"; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add("visivel");
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove("visivel"), 2500);
}
function tagArea(area) {
  return `<span class="tag tag-${area || "neutra"}">${escapar(AREAS[area] || "Sem área")}</span>`;
}
function nomeProva(q) {
  return `${PROVAS[q.prova] || "Prova"} ${q.ano || ""}`.trim();
}
