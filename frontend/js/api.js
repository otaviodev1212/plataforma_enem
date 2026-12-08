// Camada de acesso a dados.
// - Questões do ENEM regular (2009–2026): enunciado recortado das provas oficiais do INEP (js/recortes.js);
//   alternativas e gabarito da API pública enem.dev (2009–2023, salvos em dados/enem) e, de 2024 em diante,
//   das provas e gabaritos oficiais (dados/enem/2024-ingles.json etc.).
// - PPL: ainda sem fonte de questões (a enem.dev só tem o ENEM regular).
// - Usuários, respostas e ranking: backend (ou localStorage enquanto USE_MOCK = true).

const AREAS = {
  linguagens: "Linguagens",
  humanas: "Ciências Humanas",
  natureza: "Ciências da Natureza",
  matematica: "Matemática",
};
const PROVAS = { enem: "ENEM", ppl: "PPL" };
const LINGUAS = { ingles: "Inglês", espanhol: "Espanhol" };
const LETRAS = ["A", "B", "C", "D", "E"];

/* ------------------------------------------------------------------ */
/* API pública do ENEM (enem.dev)                                      */
/* ------------------------------------------------------------------ */
const ENEM_API = "https://api.enem.dev/v1";
const DISCIPLINAS = {
  "linguagens": "linguagens",
  "ciencias-humanas": "humanas",
  "ciencias-natureza": "natureza",
  "matematica": "matematica",
};
const memoriaEnem = {};

// A enem.dev limita consultas seguidas (429). Para quase nunca chegar nesse limite:
// - as consultas vão uma de cada vez, com um intervalo mínimo entre elas;
// - cada resposta fica guardada no navegador (Cache Storage) por 7 dias, então
//   quem já abriu um ano não baixa de novo;
// - se mesmo assim a API pedir calma, esperamos cada vez mais e tentamos de novo.
const CACHE_ENEM = "enem-dev-v1";
const VALIDADE_CACHE = 7 * 24 * 60 * 60 * 1000;
const INTERVALO_MINIMO = 400; // ms entre duas consultas
let ultimaConsulta = 0;
let filaEnem = Promise.resolve();
function enemGet(caminho) {
  const vez = filaEnem.then(() => enemGetAgora(caminho));
  filaEnem = vez.catch(() => {});
  return vez;
}
async function abrirCacheEnem() {
  try { return typeof caches !== "undefined" ? await caches.open(CACHE_ENEM) : null; } catch { return null; }
}
async function enemGetAgora(caminho) {
  const url = ENEM_API + caminho;
  const cache = await abrirCacheEnem();
  if (cache) {
    const salvo = await cache.match(url).catch(() => null);
    if (salvo && Date.now() - Number(salvo.headers.get("x-salvo-em") || 0) < VALIDADE_CACHE) {
      try { return await salvo.json(); } catch { /* cache estragado: baixa de novo */ }
    }
  }
  let resp;
  for (let tentativa = 0; ; tentativa++) {
    const espera = ultimaConsulta + INTERVALO_MINIMO - Date.now();
    if (espera > 0) await new Promise((ok) => setTimeout(ok, espera));
    ultimaConsulta = Date.now();
    try {
      resp = await fetch(url, { signal: AbortSignal.timeout(20000) });
    } catch {
      throw new Error("Não foi possível conectar ao banco de questões do ENEM. Verifique a internet e tente de novo.");
    }
    if (resp.status !== 429 || tentativa >= 4) break;
    // 2 s, 4 s, 8 s... (com um pouco de sorteio para não baterem todas juntas)
    await new Promise((ok) => setTimeout(ok, 2000 * 2 ** tentativa + Math.random() * 500));
  }
  if (resp.status === 429) throw new Error("Muitas consultas seguidas. Espere uns segundos e tente de novo.");
  if (!resp.ok) throw Object.assign(new Error("Não foi possível carregar as questões do ENEM agora."), { status: resp.status });
  const texto = await resp.text();
  if (cache) {
    cache.put(url, new Response(texto, { headers: { "Content-Type": "application/json", "x-salvo-em": String(Date.now()) } })).catch(() => {});
  }
  return JSON.parse(texto);
}

function urlSegura(u) {
  return typeof u === "string" && /^https:\/\//.test(u) ? imagemLocal(u) : null;
}

// Imagens de alternativas da enem.dev ficam salvas na plataforma (dados/enem/img).
// Se a cópia salva falhar, a tela tenta a original (imagemOnline) antes de avisar.
const IMG_ENEM = /^https:\/\/enem\.dev\/(\d{4})\/questions\/(\d+[a-z-]*)\/([\w-]+)\.(png|jpe?g|gif|webp|svg|bmp|latex)$/i;
const TROCA_EXT = { bmp: "png", latex: "gif" }; // a cópia salva foi convertida
const IMG_LOCAL = /^dados\/enem\/img\/(\d{4})\/(\d+[a-z-]*)\/([\w-]+\.(?:png|jpe?g|gif|webp|svg))$/i;
function imagemLocal(u) {
  const m = IMG_ENEM.exec(u);
  if (!m) return u;
  const ext = m[4].toLowerCase();
  return `dados/enem/img/${m[1]}/${m[2]}/${m[3]}.${TROCA_EXT[ext] || ext}`;
}
function imagemOnline(caminho) {
  const m = IMG_LOCAL.exec(caminho);
  return m ? `https://enem.dev/${m[1]}/questions/${m[2]}/${m[3]}` : null;
}
function trocarImagensDoTexto(t) {
  // (algumas imagens vêm com legenda: ![x](url "legenda"))
  return (t || "").replace(/!\[([^\]]*)\]\((https:\/\/[^)\s]+)(?:\s+"[^"]*")?\)/g, (_, alt, u) => `![${alt}](${imagemLocal(u)})`);
}

// A área vem do número da questão (a classificação da enem.dev tem erros).
// Desde 2017: 1–45 Linguagens, 46–90 Humanas, 91–135 Natureza, 136–180 Matemática.
// 2009: 1–45 Natureza, 46–90 Humanas. 2010–2016:  1–45 Humanas, 46–90 Natureza, 91–135 Linguagens, 136–180 Matemática.
function areaPorNumero(ano, numero) {
  const bloco = Math.floor((numero - 1) / 45);
  if (bloco < 0 || bloco > 3) return null;
  // Ordem das áreas na prova: mudou em 2010 e de novo em 2017.
  const ordem = ano >= 2017 ? ["linguagens", "humanas", "natureza", "matematica"]
    : ano === 2009 ? ["natureza", "humanas", "linguagens", "matematica"]
    : ["humanas", "natureza", "linguagens", "matematica"];
  return ordem[bloco];
}

// Questão cortada na API que tem o enunciado recortado da prova oficial (js/recortes.js)
function chaveRecorte(q) { return `${q.year}-${q.index}${q.language ? "-" + q.language : ""}`; }
function recorteCompleto(q) {
  return typeof RECORTES_COMPLETOS !== "undefined" && RECORTES_COMPLETOS.has(chaveRecorte(q));
}
function temRecorte(q) {
  return recorteCompleto(q) || (typeof RECORTES !== "undefined" && RECORTES.has(chaveRecorte(q)));
}

function normalizarEnem(q) {
  // Algumas questões de língua estrangeira vêm sem a língua marcada pela API: a língua sai do mapa de assuntos
  const assunto = q.language || (typeof ASSUNTO_DA_QUESTAO !== "undefined" ? ASSUNTO_DA_QUESTAO[`${q.year}-${q.index}`] : null) || null;
  const lingua = q.language || (assunto === "ingles" || assunto === "espanhol" ? assunto : null);
  return {
    id: `enem-${q.year}-${q.index}${q.language ? "-" + q.language : ""}`,
    fonte: "enem.dev",
    prova: "enem",
    ano: q.year,
    numero: q.index,
    area: areaPorNumero(q.year, q.index) || DISCIPLINAS[q.discipline] || null,
    lingua,
    ...(temRecorte(q)
      ? { recorte: `img/questoes/${IMAGEM_QUESTAO[chaveRecorte(q)]}.avif`, contexto: "", imagens: [], introducao: "" }
      : {
        contexto: trocarImagensDoTexto(q.context),
        imagens: (q.files || []).filter((f) => !(q.context || "").includes(f)) // evita repetir imagens que já estão no texto
          .map(urlSegura).filter(Boolean),
        introducao: trocarImagensDoTexto(q.alternativesIntroduction),
      }),
    alternativas: recorteCompleto(q)
      ? LETRAS.map((letra) => ({ letra, texto: "", imagem: null }))
      : (q.alternatives || []).map((a) => ({ letra: a.letter, texto: a.text || "", imagem: urlSegura(a.file) })),
    gabarito: q.correctAlternative,
    assunto,
  };
}

// Baixa (e guarda) todas as questões de um ano do ENEM
// A API só manda as questões de inglês quando pede language=ingles (sem isso, manda as de espanhol)
function questoesEnemDoAno(ano, lingua = "ingles") {
  // Guarda a promessa: duas buscas ao mesmo tempo do mesmo ano viram uma só
  const k = `${ano}-${lingua}`;
  if (!memoriaEnem[k]) {
    memoriaEnem[k] = baixarAnoEnem(ano, lingua).catch((err) => { delete memoriaEnem[k]; throw err; });
  }
  return memoriaEnem[k];
}

// Apaga caches de versões antigas (assuntos desatualizados e espaço ocupado à toa)
Object.keys(sessionStorage)
  .filter((k) => k.startsWith("enem_cache_") && !k.startsWith("enem_cache_v23_"))
  .forEach((k) => sessionStorage.removeItem(k));

async function baixarAnoEnem(ano, lingua) {
  // v16: todas as questões recortadas da prova oficial. Página sem js/recortes.js guarda em outra chave,
  // para não estragar o que a página do aluno usa.
  const chave = `enem_cache_v23_${typeof RECORTES === "undefined" ? "sem_recortes_" : ""}${ano}_${lingua}`;
  const guardado = sessionStorage.getItem(chave);
  if (guardado) return JSON.parse(guardado);

  // 1º) Questões salvas dentro da plataforma (dados/enem):
  //     rápido e não depende da enem.dev estar no ar
  const salvas = await questoesSalvas(`${ano}-${lingua}`);
  if (salvas) {
    const todas = arrumarQuestoes(salvas.concat(await extrasDoAno(ano, lingua)));
    try { sessionStorage.setItem(chave, JSON.stringify(todas)); } catch { /* sem espaço: só memória */ }
    return todas;
  }

  // 2º) Se o ano não estiver salvo, busca na enem.dev
  let brutas = [];
  let offset = 0;
  // Algumas provas (ex.: 2011) não têm a lista de línguas na API e respondem 400 ao pedir uma:
  // nesse caso pede sem a língua, e a língua de cada questão sai do mapa de assuntos
  // Anos que já responderam 400 ficam anotados, para não repetir o erro toda vez
  const semLingua = JSON.parse(localStorage.getItem("enem_anos_sem_lingua") || "[]");
  let comLingua = semLingua.includes(ano) ? "" : `&language=${lingua}`;
  for (let i = 0; i < 6; i++) {
    let r;
    try {
      r = await enemGet(`/exams/${ano}/questions?limit=50&offset=${offset}${comLingua}`);
    } catch (err) {
      if (err.status !== 400 || !comLingua || offset) throw err;
      comLingua = "";
      try { localStorage.setItem("enem_anos_sem_lingua", JSON.stringify([...semLingua, ano])); } catch { /* sem espaço */ }
      r = await enemGet(`/exams/${ano}/questions?limit=50&offset=0`);
    }
    brutas = brutas.concat(r.questions);
    if (!r.metadata?.hasMore) break;
    offset += 50;
  }
  const todas = arrumarQuestoes(brutas.concat(await extrasDoAno(ano, lingua)));
  try { sessionStorage.setItem(chave, JSON.stringify(todas)); } catch { /* sem espaço: só memória */ }
  return todas;
}

// Lê um arquivo de dados/enem (null se não existir)
async function questoesSalvas(nome) {
  try {
    const r = await fetch(`dados/enem/${nome}.json`);
    return r.ok ? await r.json() : null;
  } catch { return null; }
}

// Questões de 2009–2023 que a enem.dev não tem (dados/enem/extras.json): recortadas inteiras da
// prova oficial, com o gabarito oficial do INEP. Questões anuladas não entram.
let extrasEnem = null;
async function extrasDoAno(ano, lingua) {
  if (!extrasEnem) extrasEnem = questoesSalvas("extras").then((l) => l || []);
  return (await extrasEnem).filter((q) => q.year === Number(ano) && (!q.language || q.language === lingua));
}

// Questões anuladas pelo INEP (a API ainda traz uma resposta para elas)
const QUESTOES_ANULADAS = new Set(["2009-101", "2020-135", "2020-157", "2023-164"]);

// Questões que dependem de um texto compartilhado ("Texto para as questões X a Y") ficam de fora:
// o texto fica longe do comando e não cabe no recorte de cada questão. Chave como em chaveRecorte.
const QUESTOES_TEXTO_COMPARTILHADO = new Set(["2009-96", "2009-97", "2009-100", "2009-107", "2009-108", "2009-116", "2009-117", "2009-121", "2009-122", "2009-126", "2009-127", "2009-132", "2009-133", "2009-138", "2009-139", "2010-5", "2010-6", "2010-92-espanhol", "2010-93-espanhol", "2010-125", "2010-126", "2011-122", "2011-123", "2011-133", "2011-134", "2025-6", "2025-7", "2025-8", "2025-9", "2025-10", "2026-9", "2026-10", "2026-11", "2026-12", "2026-13", "2026-46", "2026-47", "2026-48", "2026-49", "2026-50"]);

// Do jeito que a API manda para o jeito do site
function arrumarQuestoes(brutas) {
  // Só entram questões com o recorte da prova oficial (js/recortes.js)
  let todas = brutas
    .filter((q) => !QUESTOES_ANULADAS.has(`${q.year}-${q.index}`))
    .filter((q) => typeof QUESTOES_REMOVIDAS === "undefined" || !QUESTOES_REMOVIDAS.has(`${q.year}-${q.index}`))
    .filter(temRecorte)
    .filter((q) => !QUESTOES_TEXTO_COMPARTILHADO.has(chaveRecorte(q))).map(normalizarEnem);
  // A API às vezes repete a mesma questão em duas páginas
  const vistos = new Set();
  todas = todas.filter((q) => !vistos.has(q.id) && vistos.add(q.id));
  return todas.sort((a, b) => a.numero - b.numero);
}

async function anosEnem() {
  const guardado = sessionStorage.getItem("enem_anos");
  if (guardado) return JSON.parse(guardado);
  const anos = (await questoesSalvas("anos")) || (await enemGet("/exams")).map((e) => e.year).sort((a, b) => b - a);
  sessionStorage.setItem("enem_anos", JSON.stringify(anos));
  return anos;
}

/* ------------------------------------------------------------------ */
/* Backend real (fetch)                                                */
/* ------------------------------------------------------------------ */
const http = {
  async req(metodo, caminho, corpo) {
    const token = localStorage.getItem("enem_token");
    const resp = await fetch(CONFIG.API_URL + caminho, {
      method: metodo,
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: corpo ? JSON.stringify(corpo) : undefined,
    });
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
  explicacaoDaQuestao: (questaoId) => http.req("GET", "/explicacoes/" + encodeURIComponent(questaoId)),
  responder: (q, alternativa) => http.req("POST", "/respostas", {
    questaoId: q.id, alternativa, prova: q.prova, ano: q.ano, numero: q.numero, area: q.area,
  }),
  historico: () => http.req("GET", "/respostas/historico"),
  ranking: () => http.req("GET", "/ranking"),
};

/* ------------------------------------------------------------------ */
/* Mock (localStorage) — só para desenvolver o frontend                */
/* ------------------------------------------------------------------ */
/* ---------------- Celular ----------------
   Guardado só com os números (DDD + número: 10 ou 11 dígitos). Na tela: (11) 98765-4321.
   No backend, validar do mesmo jeito no servidor. */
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

const db = {
  ler(tabela) { return JSON.parse(localStorage.getItem("enem_" + tabela) || "[]"); },
  gravar(tabela, dados) {
    try { localStorage.setItem("enem_" + tabela, JSON.stringify(dados)); }
    catch { throw new Error("Armazenamento do navegador cheio (modo teste)."); }
  },
  proximoId(lista) { return lista.reduce((m, x) => Math.max(m, x.id), 0) + 1; },
};

/* ---------------- Pontos (XP) ----------------
   Acerto: 10 (fácil), 15 (médio) ou 20 (difícil). Erro: 2 (vale treinar).
   No backend real os pontos são calculados no servidor. */
const PONTOS_ACERTO = { facil: 10, medio: 15, dificil: 20 };
const PONTOS_ERRO = 2;
// Sequência de estudo: dias seguidos com pelo menos uma questão. Se estudou ontem e ainda não hoje,
// continua valendo até o fim do dia (esperando = true). No backend, calcular igual no servidor.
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
   No backend, conferir no servidor em TODA requisição do aluno (não só no login). */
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
function situacaoPagamento(u, hoje = new Date()) {
  if (!u || u.papel !== "aluno" || !u.vencimento) return { estado: "sem-controle" };
  const h = isoData(hoje), vencimento = u.vencimento, bloqueiaEm = somarDias(vencimento, TOLERANCIA_PAGAMENTO);
  const dias = Math.round((dataLocal(vencimento) - dataLocal(h)) / 864e5); // dias até vencer (negativo = atrasado)
  const estado = h >= bloqueiaEm ? "bloqueado" : h > vencimento ? "atrasado" : dias <= 5 ? "vence-logo" : "em-dia";
  return { estado, vencimento, bloqueiaEm, dias };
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

function dificuldadeDe(r) {
  return (typeof DIFICULDADE !== "undefined" && DIFICULDADE[`${r.ano}-${r.numero}`]) || "medio";
}
function pontosDaResposta(r) { return r.correta ? PONTOS_ACERTO[dificuldadeDe(r)] : PONTOS_ERRO; }
function pontosDe(lista) { return lista.reduce((s, r) => s + pontosDaResposta(r), 0); }

// Hash simples apenas para o mock. No backend real será bcrypt.
function hashMock(texto) {
  let h = 5381;
  for (const c of texto) h = ((h << 5) + h + c.charCodeAt(0)) | 0;
  return "mock$" + (h >>> 0).toString(16);
}

function seedMock() {
  if (localStorage.getItem("enem_seed_v2")) return;
  const usuarios = db.ler("usuarios");
  if (!usuarios.some((u) => u.papel === "admin")) {
    usuarios.push({ id: db.proximoId(usuarios), nome: "Coordenação", email: "admin@cursinho.com", senha: hashMock("admin123"), papel: "admin" });
  }
  db.gravar("usuarios", usuarios);
  db.gravar("respostas", []);
  localStorage.removeItem("enem_assuntos");
  localStorage.removeItem("enem_questoes");
  localStorage.removeItem("enem_seed_v1");
  localStorage.setItem("enem_seed_v2", "1");
}

/* ---------------- Aparelho ----------------
   Cada navegador ganha um código aleatório guardado nele (não identifica a pessoa, só o aparelho).
   A conta do aluno fica presa aos aparelhos registrados: no máximo LIMITE_APARELHOS.
   No backend a trava é feita no servidor (aqui no modo teste é só demonstração). */
const LIMITE_APARELHOS = 2;
// Guarda quando e por onde os dados de acesso foram enviados ao aluno (mock)
function marcarEnviadoMock(id, por) {
  const usuarios = db.ler("usuarios");
  const u = usuarios.find((x) => x.id === id && x.papel === "aluno");
  if (!u) throw new Error("Aluno não encontrado");
  u.acessoEnviado = { em: new Date().toISOString(), por };
  db.gravar("usuarios", usuarios);
}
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
// Registra o aparelho na conta do aluno (se couber). Devolve false se o aparelho não está liberado.
function registrarAparelhoMock(u, aparelho) {
  if (u.papel !== "aluno") return true;
  u.aparelhos = u.aparelhos || [];
  const agora = new Date().toISOString();
  const ja = u.aparelhos.find((a) => a.id === aparelho.id);
  if (ja) { ja.ultimoAcesso = agora; ja.nome = aparelho.nome; return true; }
  if (u.aparelhos.length >= (u.limiteAparelhos || LIMITE_APARELHOS)) return false;
  u.aparelhos.push({ id: aparelho.id, nome: aparelho.nome, primeiroAcesso: agora, ultimoAcesso: agora });
  return true;
}

function conferirCredenciaisMock(login, senha) {
  const chave = String(login || "").trim().toLowerCase();
  const porMatricula = /^\d{10,}$/.test(chave);
  const u = db.ler("usuarios").find((x) => (porMatricula ? x.matricula === chave : x.email === chave));
  if (!u || u.senha !== hashMock(senha)) throw new Error("E-mail, matrícula ou senha incorretos");
  return u;
}

/* Código de liberação: o admin gera 4 dígitos, vale 15 minutos e uma vez só.
   Ao usar, este aparelho entra na conta; se a conta já tem o limite, sai o aparelho
   usado há mais tempo. Errou 5 vezes, o código é cancelado. */
const CODIGO_VALIDADE_MIN = 15;
const CODIGO_TENTATIVAS = 5;
function erroBloqueado(msg) {
  const e = new Error(msg);
  e.codigo = "APARELHO_BLOQUEADO";
  return e;
}
function usarCodigoAparelhoMock(u, codigo, aparelho, usuarios) {
  const c = u.codigoAparelho;
  if (!c || Date.parse(c.expira) < Date.now()) {
    delete u.codigoAparelho;
    db.gravar("usuarios", usuarios);
    throw erroBloqueado("Este código não vale (venceu ou já foi usado). Peça um novo à coordenação.");
  }
  if (!/^\d{4}$/.test(codigo) || hashMock(codigo) !== c.hash) {
    c.tentativas = (c.tentativas || 0) + 1;
    const restam = CODIGO_TENTATIVAS - c.tentativas;
    if (restam <= 0) delete u.codigoAparelho;
    db.gravar("usuarios", usuarios);
    throw erroBloqueado(restam > 0
      ? `Código incorreto. ${restam === 1 ? "Resta 1 tentativa" : `Restam ${restam} tentativas`}.`
      : "Código incorreto. O código foi cancelado; peça um novo à coordenação.");
  }
  delete u.codigoAparelho;
  delete u.pedidoAparelho;
  const limite = u.limiteAparelhos || LIMITE_APARELHOS;
  u.aparelhos = (u.aparelhos || []).sort((x, y) => (y.ultimoAcesso || "").localeCompare(x.ultimoAcesso || ""))
    .slice(0, limite - 1);
  registrarAparelhoMock(u, aparelho);
}

/* ---------------- Matrícula ----------------
   Ano + mês + dia do cadastro + ordem do aluno naquele dia: 6/12/2026, 1º do dia -> "2026120601".
   No backend a matrícula é gerada no servidor (única). */
function prefixoMatricula(data) {
  const d = new Date(data);
  return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}${String(d.getDate()).padStart(2, "0")}`;
}
function novaMatricula(usuarios, data) {
  const prefixo = prefixoMatricula(data);
  const doDia = usuarios.filter((u) => u.matricula?.startsWith(prefixo)).map((u) => Number(u.matricula.slice(8)));
  return prefixo + String((doDia.length ? Math.max(...doDia) : 0) + 1).padStart(2, "0");
}
// Alunos cadastrados antes da matrícula existir ganham uma (pela data de cadastro, na ordem)
function garantirMatriculas() {
  const usuarios = db.ler("usuarios");
  const sem = usuarios.filter((u) => u.papel === "aluno" && !u.matricula)
    .sort((a, b) => (a.criadoEm || "").localeCompare(b.criadoEm || "") || a.id - b.id);
  if (!sem.length) return;
  sem.forEach((u) => {
    if (!u.criadoEm) u.criadoEm = new Date().toISOString();
    u.matricula = novaMatricula(usuarios, u.criadoEm);
  });
  db.gravar("usuarios", usuarios);
  // atualiza a sessão de quem já estava logado
  const atual = usuarioAtual();
  const eu = atual && usuarios.find((u) => u.id === atual.id);
  if (eu?.matricula && !atual.matricula) localStorage.setItem("enem_usuario", JSON.stringify({ ...atual, matricula: eu.matricula }));
}

function exigirLogin() {
  const u = usuarioAtual();
  if (!u) throw new Error("Faça login para continuar");
  return u;
}
function exigirAdmin() {
  const u = exigirLogin();
  if (u.papel !== "admin") throw new Error("Acesso restrito a administradores");
  return u;
}
const espera = (v) => new Promise((r) => setTimeout(() => r(v), 120));

const apiMock = {
  // Entra com o e-mail ou com a matrícula (só números, ex.: 2026120601)
  async pedirCodigoAparelho({ login, senha }) {
    const u = conferirCredenciaisMock(login, senha);
    const usuarios = db.ler("usuarios");
    const r = usuarios.find((x) => x.id === u.id);
    const ap = aparelhoAtual();
    if ((r.aparelhos || []).some((a) => a.id === ap.id)) return espera({ ok: true, jaLiberado: true });
    r.pedidoAparelho = { id: ap.id, nome: ap.nome, quando: new Date().toISOString() };
    db.gravar("usuarios", usuarios);
    return espera({ ok: true });
  },
  async recusarPedidoAparelho(alunoId) {
    exigirAdmin();
    const usuarios = db.ler("usuarios");
    const u = usuarios.find((x) => x.id === alunoId && x.papel === "aluno");
    if (!u) throw new Error("Aluno não encontrado");
    delete u.pedidoAparelho;
    delete u.codigoAparelho;
    db.gravar("usuarios", usuarios);
    return espera({ ok: true });
  },
  async login({ login, senha, codigo }) {
    const u = conferirCredenciaisMock(login, senha);
    if (situacaoPagamento(u).estado === "bloqueado") throw new Error(MSG_BLOQUEIO_PAGAMENTO);
    // Conta presa ao aparelho: aparelho novo só entra se ainda houver vaga
    const usuarios = db.ler("usuarios");
    const registro = usuarios.find((x) => x.id === u.id);
    const ap = aparelhoAtual();
    if (!registrarAparelhoMock(registro, ap)) {
      if (!codigo) {
        db.gravar("usuarios", usuarios);
        throw erroBloqueado("Esta conta já está sendo usada em outro aparelho. Para entrar neste, peça um código à coordenação.");
      }
      usarCodigoAparelhoMock(registro, String(codigo).trim(), ap, usuarios); // lança erro se o código não servir
    }
    // Primeiro login: a senha de acesso guardada para o envio não é mais necessária
    delete registro.senhaAcesso;
    db.gravar("usuarios", usuarios);
    Object.assign(u, registro);
    const { senha: _, senhaAcesso: _s, aparelhos: _a, ...usuario } = u;
    salvarSessao({ token: "mock-" + u.id, usuario });
    return espera(usuario);
  },
  async trocarSenha({ atual, nova }) {
    const eu = exigirAdmin(); // aluno não troca a própria senha: só a equipe de T.I. (admin)
    if (!nova || nova.length < 6) throw new Error("A nova senha precisa ter pelo menos 6 caracteres");
    const usuarios = db.ler("usuarios");
    const u = usuarios.find((x) => x.id === eu.id);
    if (!u || u.senha !== hashMock(atual)) throw new Error("Senha atual incorreta");
    u.senha = hashMock(nova);
    db.gravar("usuarios", usuarios);
    return espera({ ok: true });
  },

  async presenca(online) {
    const eu = exigirLogin();
    const usuarios = db.ler("usuarios");
    const u = usuarios.find((x) => x.id === eu.id);
    if (!u) return { aparelhoLiberado: false };
    // Presença só confere: aparelho fora da lista (removido pelo admin) perde a sessão.
    // Quem entrou antes de existir o registro (lista nunca criada) é registrado agora.
    const ap = aparelhoAtual();
    const liberado = u.papel !== "aluno" || u.aparelhos === undefined
      ? registrarAparelhoMock(u, ap)
      : u.aparelhos.some((a) => a.id === ap.id) && registrarAparelhoMock(u, ap);
    u.ultimoAcesso = new Date().toISOString();
    const pagamento = situacaoPagamento(u);
    u.saiu = !online || !liberado || pagamento.estado === "bloqueado";
    db.gravar("usuarios", usuarios);
    // Os próprios dados de agora (o admin pode ter editado nome, e-mail, celular ou vencimento)
    const dados = { nome: u.nome, email: u.email, celular: u.celular || "", matricula: u.matricula || "", vencimento: u.vencimento || "" };
    return { aparelhoLiberado: liberado, pagamento, dados };
  },
  async gerarCodigoAparelho(alunoId) {
    exigirAdmin();
    const usuarios = db.ler("usuarios");
    const u = usuarios.find((x) => x.id === alunoId && x.papel === "aluno");
    if (!u) throw new Error("Aluno não encontrado");
    const n = crypto.getRandomValues(new Uint32Array(1))[0] % 10000;
    const codigo = String(n).padStart(4, "0");
    const expira = new Date(Date.now() + CODIGO_VALIDADE_MIN * 60000).toISOString();
    u.codigoAparelho = { hash: hashMock(codigo), expira, tentativas: 0 }; // guarda só o hash
    db.gravar("usuarios", usuarios);
    return espera({ codigo, expira });
  },
  async removerAparelho(alunoId, aparelhoId) {
    exigirAdmin();
    const usuarios = db.ler("usuarios");
    const u = usuarios.find((x) => x.id === alunoId && x.papel === "aluno");
    if (!u) throw new Error("Aluno não encontrado");
    u.aparelhos = (u.aparelhos || []).filter((a) => a.id !== aparelhoId);
    db.gravar("usuarios", usuarios);
    return espera({ ok: true });
  },
  async trocarFoto(foto, aceitouTermo) {
    const eu = exigirLogin();
    if (typeof foto !== "string" || !foto.startsWith("data:image/jpeg;base64,") || foto.length > 200000)
      throw new Error("Foto inválida");
    const usuarios = db.ler("usuarios");
    const u = usuarios.find((x) => x.id === eu.id);
    if (!u) throw new Error("Usuário não encontrado");
    // Aluno só põe foto aceitando o termo (a foto aparece no ranking para os outros alunos)
    if (u.papel === "aluno" && u.termoFoto?.versao !== TERMO_FOTO_VERSAO) {
      if (!aceitouTermo) throw new Error("Para usar foto, aceite o termo");
      u.termoFoto = { em: new Date().toISOString(), versao: TERMO_FOTO_VERSAO };
    }
    u.foto = foto;
    db.gravar("usuarios", usuarios);
    const { senha: _, senhaAcesso: _s, ...usuario } = u;
    localStorage.setItem("enem_usuario", JSON.stringify(usuario));
    return espera(usuario);
  },

  async removerFoto() {
    const eu = exigirLogin();
    const usuarios = db.ler("usuarios");
    const u = usuarios.find((x) => x.id === eu.id);
    if (!u) throw new Error("Usuário não encontrado");
    delete u.foto;
    db.gravar("usuarios", usuarios);
    const { senha: _, senhaAcesso: _s, ...usuario } = u;
    localStorage.setItem("enem_usuario", JSON.stringify(usuario));
    return espera(usuario);
  },

  async trocarCelular(celular) {
    const eu = exigirLogin();
    const usuarios = db.ler("usuarios");
    const u = usuarios.find((x) => x.id === eu.id);
    if (!u) throw new Error("Usuário não encontrado");
    u.celular = limparCelular(celular);
    db.gravar("usuarios", usuarios);
    const { senha: _, senhaAcesso: _s, aparelhos: _a, ...usuario } = u;
    localStorage.setItem("enem_usuario", JSON.stringify(usuario));
    return espera(usuario);
  },

  // ---- Gestão de alunos (só admin dá acesso) ----
  async listarAlunos() {
    exigirAdmin();
    const respostas = db.ler("respostas");
    return espera(db.ler("usuarios").filter((u) => u.papel === "aluno").map(({ senha, senhaAcesso, codigoAparelho, ...u }) => {
      if (codigoAparelho && Date.parse(codigoAparelho.expira) > Date.now()) u.codigoAtivoAte = codigoAparelho.expira;
      const minhas = respostas.filter((r) => r.usuarioId === u.id);
      return { ...u, respondidas: minhas.length, acertos: minhas.filter((r) => r.correta).length, sequencia: sequenciaDe(minhas),
        pagamento: situacaoPagamento(u) };
    }));
  },
  async criarAluno({ nome, email, senha, vencimento, celular }) {
    exigirAdmin();
    if (!nome?.trim()) throw new Error("Informe o nome do aluno");
    if (!senha || senha.length < 6) throw new Error("A senha precisa ter pelo menos 6 caracteres");
    const usuarios = db.ler("usuarios");
    email = email.trim().toLowerCase();
    if (usuarios.some((u) => u.email === email)) throw new Error("Este e-mail já tem acesso");
    const criadoEm = new Date().toISOString();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(vencimento || "")) throw new Error("Informe a data do vencimento");
    celular = limparCelular(celular);
    const novo = { id: db.proximoId(usuarios), nome: nome.trim(), email, senha: hashMock(senha), senhaAcesso: senha, papel: "aluno",
      matricula: novaMatricula(usuarios, criadoEm), criadoEm, vencimento, ...(celular ? { celular } : {}) };
    usuarios.push(novo);
    db.gravar("usuarios", usuarios);
    const { senha: _, senhaAcesso: _s, ...aluno } = novo;
    return espera(aluno);
  },
  async editarAluno(id, { nome, email, celular }) {
    exigirAdmin();
    if (!nome?.trim()) throw new Error("Informe o nome do aluno");
    email = (email || "").trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(email)) throw new Error("Digite um e-mail válido");
    celular = limparCelular(celular);
    const usuarios = db.ler("usuarios");
    const u = usuarios.find((x) => x.id === id && x.papel === "aluno");
    if (!u) throw new Error("Aluno não encontrado");
    if (usuarios.some((x) => x.id !== id && x.email === email)) throw new Error("Este e-mail já é de outra conta");
    u.nome = nome.trim();
    u.email = email;
    if (celular) u.celular = celular; else delete u.celular;
    db.gravar("usuarios", usuarios);
    const { senha: _, senhaAcesso: _s, ...aluno } = u;
    return espera(aluno);
  },
  async redefinirSenhaAluno(id, senha) {
    exigirAdmin();
    if (!senha || senha.length < 6) throw new Error("A senha precisa ter pelo menos 6 caracteres");
    const usuarios = db.ler("usuarios");
    const u = usuarios.find((x) => x.id === id && x.papel === "aluno");
    if (!u) throw new Error("Aluno não encontrado");
    u.senha = hashMock(senha);
    u.senhaAcesso = senha; // guardada até o primeiro login, para "Enviar acesso" mandar a mesma senha
    db.gravar("usuarios", usuarios);
    return espera({ ok: true });
  },
  // Senha que ainda está guardada para envio (aluno que ainda não entrou). null = já entrou (senha nova só em Editar).
  // No backend: guardada CRIPTOGRAFADA (AES-256-GCM, chave no .env), só o admin lê e é apagada no primeiro login.
  async senhaDeAcesso(id) {
    exigirAdmin();
    const u = db.ler("usuarios").find((x) => x.id === id && x.papel === "aluno");
    if (!u) throw new Error("Aluno não encontrado");
    return espera({ senha: u.senhaAcesso || null });
  },
  // Vários de uma vez. No back-end real o SERVIDOR manda o e-mail com a senha guardada do cadastro.
  // Nunca gera senha: aluno que já entrou (sem senha guardada) fica de fora.
  // No mock nada é enviado e a senha NÃO muda (senão os alunos de teste não entram mais): só marca.
  async enviarAcessos(ids) {
    exigirAdmin();
    const enviados = [];
    for (const id of ids || []) { try { marcarEnviadoMock(id, "email"); enviados.push(id); } catch { /* aluno sumiu */ } }
    return espera({ ok: true, simulado: true, enviados });
  },
  async marcarAcessoEnviado(id, por) {
    exigirAdmin();
    marcarEnviadoMock(id, ["email", "gmail", "whatsapp"].includes(por) ? por : "email");
    return espera({ ok: true });
  },
  async registrarPagamento(id, vencimento) {
    exigirAdmin();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(vencimento || "")) throw new Error("Informe a data do próximo vencimento");
    const usuarios = db.ler("usuarios");
    const u = usuarios.find((x) => x.id === id && x.papel === "aluno");
    if (!u) throw new Error("Aluno não encontrado");
    u.vencimento = vencimento;
    (u.pagamentos ||= []).push({ em: new Date().toISOString(), ate: vencimento });
    db.gravar("usuarios", usuarios);
    return espera({ ok: true, pagamento: situacaoPagamento(u) });
  },
  async excluirAluno(id) {
    exigirAdmin();
    db.gravar("usuarios", db.ler("usuarios").filter((u) => !(u.id === id && u.papel === "aluno")));
    db.gravar("respostas", db.ler("respostas").filter((r) => r.usuarioId !== id));
    return espera({ ok: true });
  },

  // ---- Explicação da questão (gerada por IA no backend; o mock ainda não tem) ----
  async explicacaoDaQuestao(questaoId) {
    exigirLogin();
    return espera(null);
  },

  // ---- Respostas ----
  async responder(q, alternativa) {
    const u = exigirLogin();
    const gabarito = q.gabarito; // gabarito oficial da enem.dev (o backend real confere do lado dele)
    const correta = gabarito === alternativa;
    const respostas = db.ler("respostas");
    // Cada questão só pode ser respondida uma vez (o backend real também vai barrar)
    if (respostas.some((r) => r.usuarioId === u.id && r.questaoId === q.id)) throw new Error("Você já respondeu esta questão.");
    respostas.push({
      id: db.proximoId(respostas), usuarioId: u.id, questaoId: q.id, prova: q.prova, ano: q.ano,
      numero: q.numero, area: q.area, assunto: q.assunto || null, lingua: q.lingua || null, alternativa, gabarito, correta,
      respondidaEm: new Date().toISOString(),
    });
    db.gravar("respostas", respostas);
    return espera({ correta, gabarito, pontos: pontosDaResposta(respostas[respostas.length - 1]),
      dificuldade: dificuldadeDe(respostas[respostas.length - 1]) });
  },
  async historico() {
    const u = exigirLogin();
    return espera(db.ler("respostas").filter((r) => r.usuarioId === u.id)
      .sort((a, b) => b.respondidaEm.localeCompare(a.respondidaEm)));
  },
  async ranking() {
    const eu = exigirLogin();
    const curto = eu.papel !== "admin"; // nome completo só para o admin
    const respostas = db.ler("respostas");
    const lista = db.ler("usuarios").filter((u) => u.papel === "aluno").map((u) => {
      const minhas = respostas.filter((r) => r.usuarioId === u.id);
      const acertos = minhas.filter((r) => r.correta).length;
      return { id: u.id, nome: curto ? nomeCurto(u.nome) : u.nome, foto: u.foto || null, respondidas: minhas.length, acertos, pontos: pontosDe(minhas),
        taxa: minhas.length ? Math.round((acertos / minhas.length) * 100) : 0 };
    });
    lista.sort((a, b) => b.pontos - a.pontos || b.acertos - a.acertos || a.nome.localeCompare(b.nome));
    return espera(lista);
  },
};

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
/* Busca unificada de questões (o que o aluno usa)                     */
/* ------------------------------------------------------------------ */
const base = CONFIG.USE_MOCK ? apiMock : apiReal;

const _explicacoes = {};
function explicacoesDoAno(ano) {
  if (!_explicacoes[ano]) {
    _explicacoes[ano] = fetch(`explicacoes/${ano}.json`)
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => { delete _explicacoes[ano]; return {}; });
  }
  return _explicacoes[ano];
}

const api = {
  ...base,
  anosEnem,
  // Explicações escritas com IA e guardadas em explicacoes/ANO.json (uma por questão).
  // Se não tiver no arquivo, pergunta ao backend (no mock volta null).
  async explicacaoDaQuestao(questaoId) {
    const ano = (String(questaoId).match(/^enem-(\d{4})-/) || [])[1];
    if (ano) {
      const tabela = await explicacoesDoAno(ano);
      if (tabela[questaoId]) return { texto: tabela[questaoId] };
    }
    return base.explicacaoDaQuestao(questaoId);
  },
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
    .replace(/!\[[^\]]*\]\((https:\/\/[^)\s]+|dados\/enem\/img\/[\w./-]+)\)/g, (_, url) => { imagens.push(url); return `\u0000${imagens.length - 1}\u0000`; })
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

if (CONFIG.USE_MOCK) { seedMock(); garantirMatriculas(); }
