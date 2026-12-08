const usuario = protegerPagina("aluno");

// Filtros salvos para o aluno continuar de onde parou
const filtros = Object.assign({ area: "", assunto: "", prova: "enem" },
  JSON.parse(localStorage.getItem("enem_filtros") || "{}"));
delete filtros.ano; // os anos agora vêm misturados
delete filtros.teste; // sobra do filtro de teste de formato (tirado)

// Questões misturadas uma a uma: cada questão vem de um ano diferente da anterior,
// numa ordem sorteada por aluno (ex.: ENEM 2012, depois 2019, depois 2010...).
// Cada ano só é baixado da API quando chega a vez dele (os próximos já vão sendo carregados).
let ordemAnos = [];
let listas = {};   // ano -> questões daquele ano (filtradas e embaralhadas)
let atual = null;  // questão na tela
let indice = 0;
let escolhida = null;
let respondida = false;
let jaRespondidas = {}; // questaoId -> correta (última tentativa)
let carregandoId = 0;

const $ = (id) => document.getElementById(id);

async function iniciar() {
  iniciarPresenca();
  if (!usuario) return;
  montarPerfil($("tela-perfil"), usuario, { mostrarLingua: true });

  iniciarAbas((aba) => {
    $("barra-acao").classList.toggle("oculto", aba !== "questoes");
    if (aba === "home") carregarHome();
    if (aba === "questoes" && !atual) carregarQuestoes();
    if (aba === "desempenho") carregarDesempenho();
    if (aba === "simulado") carregarSimulado();
    if (aba === "ranking") montarRanking($("ranking"), usuario.id);
    if (aba === "detalhes") {
      document.querySelector('.tab[data-aba="perfil"]').classList.add("ativa");
      carregarDetalhes();
    }
  });
  $("detalhes-voltar").addEventListener("click", () => irPara("perfil"));

  // Home
  $("home-ranking").addEventListener("click", () => irPara("ranking"));
  montarAreasHome();
  aplicarTema(temaAtual());
  $("home-areas").querySelectorAll(".area-card").forEach((b) => b.addEventListener("click", () => {
    filtros.area = b.dataset.area;
    filtros.assunto = "";
    atualizarFiltrosUI();
    carregarQuestoes();
    irPara("questoes");
  }));

  // Filtro (folha inferior): primeiro a área, depois o assunto dela
  $("btn-assunto").addEventListener("click", abrirAssuntos);
  $("sheet-assunto").addEventListener("click", (e) => {
    if (e.target === e.currentTarget) return fecharAssuntos();
    const chip = e.target.closest(".chip");
    if (chip?.dataset.area !== undefined) { areaNaFolha = chip.dataset.area; materiaNaFolha = ""; return montarFolhaFiltro(); }
    if (chip?.dataset.materia !== undefined) { materiaNaFolha = chip.dataset.materia; return montarFolhaFiltro(); }
    const b = e.target.closest(".opcao-assunto");
    if (!b) return;
    fecharAssuntos();
    if (filtros.area === b.dataset.area && filtros.assunto === b.dataset.assunto) return;
    filtros.area = b.dataset.area;
    filtros.assunto = b.dataset.assunto;
    atualizarFiltrosUI();
    carregarQuestoes();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") fecharAssuntos(); });
  $("seg-prova").querySelectorAll("button").forEach((b) => b.addEventListener("click", async () => {
    if (filtros.prova === b.dataset.valor) return;
    filtros.prova = b.dataset.valor;
    atualizarFiltrosUI();
    carregarQuestoes();
  }));
  document.addEventListener("lingua-mudou", () => { atual = null; listas = {}; atualizarFiltrosUI(); montarAreasHome(); });

  // Navegação da questão
  $("btn-acao").addEventListener("click", () => {
    if (respondida) irParaQuestao(indice + 1, 1);
    else responder();
  });
  document.addEventListener("keydown", atalhoTeclado);

  // Imagem que não carregou → aviso no lugar
  document.addEventListener("error", (e) => {
    if (e.target.matches?.(".questao-img, .alt-img")) {
      const aviso = document.createElement("span");
      aviso.className = "img-indisponivel";
      aviso.innerHTML = `${icone("imagem")}Imagem indisponível`;
      e.target.replaceWith(aviso);
    }
  }, true);

  atualizarFiltrosUI();
  carregarHome();
}

/* ======================= HOME ======================= */
async function carregarHome() {
  const hist = await api.historico();
  mapearRespondidas(hist);
  const hoje = new Date().toDateString();
  $("h-hoje").textContent = hist.filter((r) => new Date(r.respondidaEm).toDateString() === hoje).length;

  histHome = hist;
  desenharGrafico();
  $("home-seq").innerHTML = seloSequencia(sequenciaDe(hist));

  // Cartão do aluno: foto com a moldura da patente e a colocação no ranking
  const pontos = pontosDe(hist), pat = patenteDe(pontos);
  $("home-nome").textContent = `Olá, ${usuario.nome.split(" ")[0]}`;
  $("home-patente").textContent = `${pat.titulo} · ${numeroPt(pontos)} pontos`;
  $("home-foto").innerHTML = `${avatarHTML(usuario)}<img class="moldura-quadro" src="${molduraSrc(pontos)}" alt="">`;
  try {
    const ranking = await api.ranking();
    const pos = ranking.findIndex((a) => a.id === usuario.id);
    $("home-pos").textContent = pos >= 0 && ranking[pos].respondidas ? `${pos + 1}º` : "–";
  } catch { /* ranking é opcional na home */ }
}

// Gráfico da Home: o aluno escolhe ver os últimos 7, 15 ou 30 dias, ou o Total (fica salvo)
let histHome = [];
const PERIODOS = ["7", "15", "30", "total"];
function periodoDoGrafico() {
  const p = localStorage.getItem("enem_grafico_dias");
  return PERIODOS.includes(p) ? p : "7";
}
function desenharGrafico() {
  const periodo = periodoDoGrafico();
  $("grafico-semana").innerHTML = graficoSemana(histHome, periodo);
  animarNumeros($("grafico-semana"));
  // "No total" e "Acerto" seguem o período escolhido no gráfico (7, 15, 30 dias ou Total)
  const barras = barrasDoPeriodo(histHome, periodo);
  const total = barras.reduce((s, d) => s + d.total, 0);
  const acertos = barras.reduce((s, d) => s + d.acertos, 0);
  const nome = periodo === "total" ? "" : ` em ${periodo} dias`;
  $("h-total-rotulo").textContent = periodo === "total" ? "No total" : `Em ${periodo} dias`;
  $("h-taxa-rotulo").textContent = `Acerto${nome}`;
  $("h-total").dataset.contar = total; $("h-total").dataset.sufixo = "";
  if (total) { $("h-taxa").dataset.contar = Math.round((acertos / total) * 100); $("h-taxa").dataset.sufixo = "%"; }
  else delete $("h-taxa").dataset.contar;
  animarNumeros($("h-total").closest(".stats"));
  if (!total) $("h-taxa").textContent = "–";
}
document.getElementById("grafico-semana")?.addEventListener("change", (e) => {
  if (e.target.id !== "gs-periodo") return;
  localStorage.setItem("enem_grafico_dias", e.target.value);
  desenharGrafico();
  document.getElementById("gs-periodo")?.focus();
});

const maiuscula = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// Barras do gráfico: um dia por barra (7, 15, 30) ou um mês por barra (Total)
function barrasDoPeriodo(hist, periodo) {
  const barras = [];
  if (periodo === "total") {
    const agora = new Date();
    let inicio = new Date(agora.getFullYear(), agora.getMonth() - 5, 1); // mostra pelo menos 6 meses
    hist.forEach((r) => {
      const d = new Date(r.respondidaEm);
      if (d < inicio) inicio = new Date(d.getFullYear(), d.getMonth(), 1);
    });
    for (let m = new Date(inicio); m <= agora; m.setMonth(m.getMonth() + 1)) {
      const data = new Date(m);
      barras.push({
        chave: `${data.getFullYear()}-${data.getMonth()}`, total: 0, acertos: 0,
        nome: maiuscula(data.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })),
        curto: maiuscula(data.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "")),
      });
    }
    const chaveDe = (d) => `${d.getFullYear()}-${d.getMonth()}`;
    const porChave = Object.fromEntries(barras.map((b) => [b.chave, b]));
    hist.forEach((r) => { const b = porChave[chaveDe(new Date(r.respondidaEm))]; if (b) { b.total++; if (r.correta) b.acertos++; } });
    // até 12 meses mostra o nome de todos; com mais, um sim e outro não (sempre o atual)
    const passo = barras.length > 12 ? 2 : 1;
    barras.forEach((b, i) => { if ((barras.length - 1 - i) % passo) b.curto = ""; });
    return barras;
  }
  const n = Number(periodo);
  const passo = n === 7 ? 1 : n === 15 ? 2 : 5;
  for (let k = n - 1; k >= 0; k--) {
    const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - k);
    barras.push({
      chave: d.toDateString(), total: 0, acertos: 0,
      nome: maiuscula(d.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "short" }).replace(".", "")),
      // com 15 ou 30 dias não cabe o nome de todo dia: mostra o número do dia de tempos em tempos
      curto: k === 0 ? "Hoje" : n === 7 ? maiuscula(d.toLocaleDateString("pt-BR", { weekday: "short" }).replace(".", "")) : k % passo === 0 ? String(d.getDate()) : "",
    });
  }
  const porChave = Object.fromEntries(barras.map((b) => [b.chave, b]));
  hist.forEach((r) => { const b = porChave[new Date(r.respondidaEm).toDateString()]; if (b) { b.total++; if (r.correta) b.acertos++; } });
  return barras;
}

function graficoSemana(hist, periodo = "7") {
  const barras = barrasDoPeriodo(hist, periodo);
  const total = barras.reduce((s, d) => s + d.total, 0);
  const acertos = barras.reduce((s, d) => s + d.acertos, 0);
  const maximo = Math.max(...barras.map((d) => d.total));
  const escala = Math.max(maximo, 5); // poucas questões não viram barras gigantes
  const iMax = barras.findIndex((d) => d.total === maximo);
  const ultimo = barras.length - 1;
  const titulo = periodo === "total" ? "Desde o início" : `Últimos ${periodo} dias`;

  const colunas = barras.map((d, i) => {
    const atual = i === ultimo;
    const altura = d.total ? Math.max(6, Math.round((d.total / escala) * 85)) /* 85%: sobra espaço para o número em cima */ : 0;
    const dica = d.total ? `${plural(d.total, "questão", "questões")} · ${plural(d.acertos, "acerto")}` : "Nenhuma questão";
    const mostrarValor = d.total && (atual || i === iMax); // número só na maior barra e na atual
    // caixinha de detalhe abre para dentro do cartão (perto das bordas não sai da tela)
    const lado = i < barras.length / 3 ? "esq" : i >= (barras.length * 2) / 3 ? "dir" : "";
    return `<button type="button" class="gs-coluna ${atual ? "hoje" : ""} ${lado}" aria-label="${escapar(d.nome)}: ${dica}">
      <span class="gs-dica" role="tooltip"><b>${escapar(d.nome)}</b>${dica}</span>
      <span class="gs-area">
        ${mostrarValor ? `<span class="gs-valor" style="bottom:${altura}%;--i:${i}">${numeroPt(d.total)}</span>` : ""}
        <span class="gs-barra" style="height:${altura}%;--i:${i}"></span>
      </span>
      ${d.curto ? `<span class="gs-dia">${escapar(d.curto)}</span>` : ""}
    </button>`;
  }).join("");

  return `
    <div class="gs-topo">
      <h3>Seu ritmo</h3>
      <label class="gs-periodo">
        <span class="sr-only">Período do gráfico</span>
        <select id="gs-periodo">
          ${PERIODOS.map((p) => `<option value="${p}" ${p === periodo ? "selected" : ""}>${p === "total" ? "Total" : `Últimos ${p} dias`}</option>`).join("")}
        </select>
      </label>
      <span class="gs-resumo">${total ? `${plural(total, "questão", "questões")} · <span data-contar="${Math.round((acertos / total) * 100)}" data-sufixo="%">${Math.round((acertos / total) * 100)}%</span> de acerto` : "Nenhuma questão ainda"}</span>
    </div>
    <div class="gs-grafico gs-n${barras.length > 20 ? 30 : barras.length > 10 ? 15 : 7} ${periodo === "total" ? "gs-meses" : ""}" role="group" aria-label="Questões respondidas: ${escapar(titulo.toLowerCase())}">${colunas}</div>
    ${total ? "" : `<p class="gs-vazio">Responda questões para acompanhar seu ritmo aqui.</p>`}`;
}

/* ======================= FILTROS ======================= */
function atualizarFiltrosUI() {
  // Filtro guardado que não existe mais (ou é de outra área) volta para "todos"
  if (filtros.assunto && (AREA_DO_FILTRO[filtros.assunto] !== filtros.area || LINGUAS[filtros.assunto] && filtros.assunto !== linguaPreferida())) filtros.assunto = "";
  const materia = filtros.assunto && (MATERIA_DO_ASSUNTO[filtros.assunto] || filtros.assunto);
  const umaMateria = filtros.area && materias(filtros.area).length === 1;
  const partes = ["Filtro", AREAS[filtros.area], !umaMateria && materia && nomeMateria(materia)].filter(Boolean);
  $("filtro-area").textContent = partes.join(" · ");
  $("assunto-nome").textContent = !filtros.area ? "Todas as áreas"
    : !filtros.assunto ? (umaMateria ? "Todos os assuntos" : "Todas as matérias")
    : MATERIA_DO_ASSUNTO[filtros.assunto] && materias(filtros.area).find(([m]) => m === materia)[2].length > 1 ? nomeAssunto(filtros.assunto)
    : "Todos os assuntos";
  $("btn-assunto").classList.toggle("ativo", !!filtros.area);
  $("seg-prova").querySelectorAll("button").forEach((b) => b.classList.toggle("ativo", b.dataset.valor === filtros.prova));
  localStorage.setItem("enem_filtros", JSON.stringify(filtros));
}

// Matérias de uma área, cada uma com seus assuntos (do que mais cai no ENEM para o que menos cai).
// Em língua estrangeira, só a língua que o aluno escolheu.
function materias(area) {
  return (ASSUNTOS[area] || []).map(([m, nome, assuntos]) => [m, nome, assuntos
    .filter(([v]) => !LINGUAS[v] || v === linguaPreferida())
    .map(([v, n]) => [v, n, qtdDoAssunto(v)])
    .sort((x, y) => y[2] - x[2])]);
}
function qtdDoAssunto(v) { return QTD_LINGUA[v] ?? (QUESTOES_POR_ASSUNTO[v] || []).length; }
function nomeMateria(m) { return Object.values(ASSUNTOS).flat().find(([x]) => x === m)?.[1] || ""; }
function nomeAssunto(a) { return Object.values(ASSUNTOS).flat().flatMap(([, , l]) => l).find(([x]) => x === a)?.[1] || ""; }

// Total de questões de uma área (ou de todas), já contando só a língua estrangeira escolhida
function qtdDaArea(area) {
  if (!area) return Object.keys(AREAS).reduce((s, a) => s + qtdDaArea(a), 0);
  return materias(area).reduce((s, [, , lista]) => s + lista.reduce((t, [, , q]) => t + q, 0), 0);
}
const numeroBR = (n) => n.toLocaleString("pt-BR");
function montarAreasHome() {
  $("total-questoes").textContent = `${numeroBR(qtdDaArea())} questões no total`;
  const cards = Object.entries(AREAS).map(([v, n]) => `
    <button class="area-card area-${v}" data-area="${v}">
      <span class="area-ico">${icone(v)}</span><span>${n}</span>
      <small class="area-qtd">${numeroBR(qtdDaArea(v))} questões</small>
    </button>`);
  const grade = $("home-areas");
  if (grade.children.length) [...grade.children].forEach((b, i) => { b.querySelector(".area-qtd").textContent = `${numeroBR(qtdDaArea(b.dataset.area))} questões`; });
  else grade.innerHTML = cards.join("");
}

// Quantas provas (anos) entram na conta da média por prova
const PROVAS_CONTADAS = new Set(Object.values(QUESTOES_POR_ASSUNTO).flat().map((id) => id.split("-")[0])).size;

// Folha do filtro: área -> matéria -> assunto
let areaNaFolha = "", materiaNaFolha = "";
function abrirAssuntos() {
  areaNaFolha = filtros.area;
  materiaNaFolha = filtros.assunto ? MATERIA_DO_ASSUNTO[filtros.assunto] || filtros.assunto : "";
  montarFolhaFiltro();
  $("sheet-assunto").classList.remove("oculto");
  $("lista-assuntos").querySelector(".ativo")?.scrollIntoView({ block: "center" });
}

function montarFolhaFiltro() {
  const area = areaNaFolha;
  const chips = (lista, campo, atual) => lista.map(([v, n]) =>
    `<button type="button" class="chip ${v === atual ? "ativo" : ""}" data-${campo}="${v}">${escapar(n)}</button>`).join("");
  $("chips-area").innerHTML = chips([["", "Todas"], ...Object.entries(AREAS)], "area", area);

  const ms = materias(area);
  // Matemática tem uma matéria só: vai direto para os assuntos
  const materia = ms.length === 1 ? ms[0][0] : materiaNaFolha;
  $("bloco-materia").classList.toggle("oculto", ms.length < 2);
  $("chips-materia").innerHTML = chips([["", "Todas"], ...ms], "materia", materia);

  const opcao = (assunto, nome, qtd = 0, destaque = false) => {
    const ativo = filtros.area === area && filtros.assunto === assunto;
    const media = Math.round(qtd / PROVAS_CONTADAS);
    return `<button type="button" class="opcao-assunto ${ativo ? "ativo" : ""}" data-area="${area}" data-assunto="${assunto}">
      <span class="opcao-texto"><span class="opcao-nome">${escapar(nome)}${destaque ? '<span class="selo-cobrado">Mais cobrado</span>' : ""}</span>
      ${CONTEUDO_ASSUNTO[assunto] ? `<small class="opcao-conteudo">${escapar(CONTEUDO_ASSUNTO[assunto])}</small>` : ""}</span>
      ${qtd ? `<span class="qtd">${plural(qtd, "questão", "questões")}<br>${media ? `~${media}` : "menos de 1"} por prova</span>` : ""}</button>`;
  };
  if (!area) {
    $("lista-assuntos").innerHTML = opcao("", "Todas as áreas", qtdDaArea());
    return;
  }
  // Sem matéria escolhida: mostra todos os assuntos da área, separados por matéria, com o que entra em cada um
  const assuntosDa = (lista) => {
    const destaques = Math.ceil(lista.length / 4);
    return lista.map(([v, n, qtd], i) => opcao(v, n, qtd, lista.length > 1 && i < destaques)).join("");
  };
  if (!materia) {
    $("lista-assuntos").innerHTML = opcao("", `Todas as matérias de ${AREAS[area]}`, qtdDaArea(area)) +
      ms.map(([, nome, lista]) => `<p class="filtro-grupo">${escapar(nome)}</p>` + assuntosDa(lista)).join("");
    return;
  }
  const [, nomeM, lista] = ms.find(([m]) => m === materia);
  const total = lista.reduce((s, [, , q]) => s + q, 0);
  const destaques = Math.ceil(lista.length / 4);
  $("lista-assuntos").innerHTML = (ms.length === 1 ? opcao("", `Todos os assuntos de ${nomeM}`)
      : opcao(materia, lista.length > 1 ? `Todos os assuntos de ${nomeM}` : `Todas as questões de ${nomeM}`, lista.length > 1 ? 0 : total)) +
    (lista.length > 1 ? lista.map(([v, n, qtd], i) => opcao(v, n, qtd, i < destaques)).join("") : "");
}
function fecharAssuntos() { $("sheet-assunto").classList.add("oculto"); }

function chaveFiltro() {
  return `enem_pos_v2_${filtros.area || "todas"}_${filtros.assunto || "todos"}_${linguaPreferida()}`;
}

/* ======================= QUESTÕES ======================= */
// Embaralhamento que dá sempre a mesma ordem para o mesmo aluno
function semente(texto) {
  let h = 2166136261;
  for (const c of texto) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}
function embaralhar(lista, texto) {
  let a = semente(texto);
  const aleatorio = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const r = [...lista];
  for (let i = r.length - 1; i > 0; i--) { const j = Math.floor(aleatorio() * (i + 1)); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

// Posição i → qual ano e qual questão dele.
// A cada rodada passa uma vez por cada ano, numa ordem sorteada só para aquela rodada,
// e nunca repete o ano na virada de uma rodada para a outra.
// A ordem dos anos também muda com o filtro: "Todas as áreas" e cada área/assunto começam por anos
// diferentes, e cada aluno tem a sua ordem (não existe "a primeira questão" igual para todos).
const rodadas = {};
function sementeDaRodada(r) { return `${usuario.id}-${filtros.area || "todas"}-${filtros.assunto || "todos"}-rodada-${r}`; }
function ordemDaRodada(r) {
  if (!rodadas[r]) {
    const ordem = embaralhar(ordemAnos, sementeDaRodada(r));
    if (r > 0 && ordem.length > 2) {
      const ultimoAntes = embaralhar(ordemAnos, sementeDaRodada(r - 1)).at(-1);
      if (ordem[0] === ultimoAntes) [ordem[0], ordem[1]] = [ordem[1], ordem[0]];
    }
    rodadas[r] = ordem;
  }
  return rodadas[r];
}
function vaga(i) {
  const n = ordemAnos.length;
  const rodada = Math.floor(i / n);
  return { ano: ordemDaRodada(rodada)[i % n], pos: rodada };
}
function limiteVagas() {
  return ordemAnos.length * (filtros.area ? 50 : 190); // nenhuma área passa de 50 questões por ano
}
async function listaDoAno(ano) {
  if (!listas[ano]) {
    const qs = await api.buscarQuestoes({ ...filtros, ano, lingua: linguaPreferida() });
    listas[ano] = embaralhar(qs, `${usuario.id}-${ano}-${filtros.area}-${filtros.assunto}`);
  }
  return listas[ano];
}
function carregarProximoAno(i) {
  // Os anos das próximas questões já vão sendo baixados (um por vez, ver api.js)
  for (let k = 1; k <= 2; k++) {
    const { ano } = vaga(i + k);
    if (!listas[ano]) listaDoAno(ano).catch(() => {}); // tenta de novo quando chegar a vez dele
  }
}

// Baixa já as imagens das próximas questões (enquanto o aluno lê a atual), para a próxima abrir na hora.
// O navegador guarda as imagens (cache de 1 ano, ver vercel.json), então elas não são baixadas de novo.
const imagensAdiantadas = new Set();
function adiantarImagens(i) {
  for (let k = 1, achadas = 0; k <= 10 && achadas < 2; k++) {
    const { ano, pos } = vaga(i + k);
    const q = listas[ano]?.[pos];
    if (!q || jaRespondidas[q.id] !== undefined) continue;
    achadas++;
    [q.recorte, ...(q.imagens || []), ...q.alternativas.map((a) => a.imagem)].forEach((src) => {
      if (!src || imagensAdiantadas.has(src)) return;
      imagensAdiantadas.add(src);
      new Image().src = src;
    });
  }
}

async function carregarQuestoes() {
  const meuId = ++carregandoId;
  atual = null;
  listas = {};
  atualizarBotoes();
  $("questao-box").innerHTML = `<div class="card carregando"><span class="spinner"></span>Carregando questões...</div>`;
  if (filtros.prova !== "enem") { mostrarQuestao(); return; }
  try {
    let anos;
    try { anos = await api.anosEnem(); } catch { anos = [2009, 2010, 2011, 2012, 2013, 2014, 2015, 2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025, 2026]; }
    if (meuId !== carregandoId) return;
    ordemAnos = [...anos].sort();
    Object.keys(rodadas).forEach((r) => delete rodadas[r]);
    const hist = await api.historico();
    mapearRespondidas(hist);
    contarPlacar(hist);
    pontosAtuais = pontosDe(hist);
    await irParaQuestao(Number(localStorage.getItem(chaveFiltro()) || 0), 1, meuId);
  } catch (err) {
    mostrarErro(err, meuId);
  }
}

function mostrarErro(err, meuId) {
  if (meuId !== carregandoId) return;
  $("questao-box").innerHTML = `
    <div class="card vazio">${escapar(err.message)}
      <div style="margin-top:14px"><button class="btn btn-contorno" id="btn-tentar">Tentar de novo</button></div>
    </div>`;
  $("btn-tentar").addEventListener("click", () => irParaQuestao(indice, 1));
}

// Vai para a vaga i (ou a próxima com questão, na direção dir).
// Questão já respondida não volta: cada questão só pode ser respondida uma vez.
let todasRespondidas = false;
async function irParaQuestao(i, dir = 1, meuId = ++carregandoId) {
  if (!ordemAnos.length || i < 0) return;
  const limite = limiteVagas();
  let carregando = false, puladas = 0;
  todasRespondidas = false;
  try {
    for (let passos = 0; passos < limite; passos++, i += dir) {
      if (i >= limite) i = 0;
      if (i < 0) return;
      const { ano, pos } = vaga(i);
      if (!listas[ano] && !carregando) {
        carregando = true;
        $("questao-box").innerHTML = `<div class="card carregando"><span class="spinner"></span>Carregando questões...</div>`;
      }
      const lista = await listaDoAno(ano);
      if (meuId !== carregandoId) return;
      if (pos < lista.length && jaRespondidas[lista[pos].id] !== undefined) { puladas++; continue; }
      if (pos < lista.length) {
        indice = i;
        atual = lista[pos];
        localStorage.setItem(chaveFiltro(), indice);
        mostrarQuestao();
        carregarProximoAno(i);
        adiantarImagens(i);
        return;
      }
    }
    atual = null;
    todasRespondidas = puladas > 0;
    mostrarQuestao();
  } catch (err) {
    indice = i;
    mostrarErro(err, meuId);
  }
}

// Placar de hoje na tela de Questões: atualiza na hora em que o aluno acerta ou erra.
// Segue o filtro: todas as áreas soma tudo; uma área soma só ela; uma matéria (ou assunto) soma só ela.
const placar = { ok: 0, erro: 0 };
function doFiltro(r) {
  if (!filtros.area) return true;
  if (r.area !== filtros.area) return false;
  if (!filtros.assunto) return true;
  return (FOLHAS[filtros.assunto] || [filtros.assunto]).includes(assuntoDaResposta(r));
}
function contarPlacar(hist) {
  const hoje = new Date().toDateString();
  const deHoje = hist.filter((r) => new Date(r.respondidaEm).toDateString() === hoje && doFiltro(r));
  placar.ok = deHoje.filter((r) => r.correta).length;
  placar.erro = deHoje.length - placar.ok;
  desenharPlacar();
}
function desenharPlacar(mudou = "") {
  const total = placar.ok + placar.erro;
  $("placar-hoje").innerHTML = `
    <span class="placar-rotulo">Hoje</span>
    <span class="placar-num ok ${mudou === "ok" ? "pulou" : ""}" title="Acertos hoje">${icone("check")}${placar.ok}</span>
    <span class="placar-num erro ${mudou === "erro" ? "pulou" : ""}" title="Erros hoje">${icone("x")}${placar.erro}</span>
    <span class="placar-pct ${mudou ? "pulou" : ""}" title="Acertos / questões respondidas hoje">${total ? `${placar.ok}/${total}<small>${Math.round((placar.ok / total) * 100)}%</small>` : "–"}</span>`;
}

function mapearRespondidas(hist) {
  jaRespondidas = {};
  [...hist].reverse().forEach((r) => { jaRespondidas[r.questaoId] = r.correta; });
}

function atualizarBotoes() {
  const b = $("btn-acao");
  if (!atual) { b.disabled = true; b.textContent = "Sem questões"; b.className = "btn btn-primario btn-principal"; return; }
  if (respondida) { b.disabled = false; b.innerHTML = `Próxima${icone("avancar")}`; b.className = "btn btn-limao btn-principal"; }
  else { b.disabled = !escolhida; b.textContent = escolhida ? `Responder ${escolhida}` : "Escolha uma alternativa"; b.className = "btn btn-primario btn-principal"; }
}

function htmlAlternativas(q) {
  const temConteudo = q.alternativas.some((a) => a.texto || a.imagem);
  if (!temConteudo) {
    // Questão em foto: só os botões A–E
    return `<div class="letras">${LETRAS.map((l) =>
      `<button class="alternativa so-letra" data-letra="${l}"><span class="letra">${l}</span></button>`).join("")}</div>`;
  }
  return `<div class="alternativas">${q.alternativas.map((a) => `
    <button class="alternativa" data-letra="${a.letra}">
      <span class="letra">${a.letra}</span>
      <span class="alt-conteudo">
        ${a.texto ? markdown(a.texto) : ""}
        ${a.imagem ? `<img class="alt-img" src="${a.imagem}" alt="Alternativa ${a.letra}" loading="lazy">` : ""}
      </span>
    </button>`).join("")}</div>`;
}

// Matéria da questão (Física, Química, História...) pelo assunto classificado. Matemática e língua
// estrangeira não precisam: a área (ou a tag da língua) já diz.
function materiaDaQuestao(q) {
  const m = MATERIA_DO_ASSUNTO[ASSUNTO_DA_QUESTAO[`${q.ano}-${q.numero}`]];
  if (!m || m === "matematica" || m === "lingua_estrangeira") return "";
  return nomeMateria(m);
}

function mostrarQuestao() {
  const box = $("questao-box");
  escolhida = null;
  respondida = false;
  window.scrollTo(0, 0);

  if (!atual) {
    box.innerHTML = filtros.prova === "ppl"
      ? `<div class="card vazio">Questões do PPL indisponíveis.</div>`
      : todasRespondidas ? `<div class="card vazio">Você já respondeu todas as questões deste filtro.</div>`
      : `<div class="card vazio">Nenhuma questão encontrada.</div>`;
    atualizarBotoes();
    return;
  }

  const q = atual;
  box.innerHTML = `
    <article class="card questao">
      <div class="questao-meta">
        ${tagArea(q.area)}
        ${materiaDaQuestao(q) ? `<span class="tag tag-neutra">${escapar(materiaDaQuestao(q))}</span>` : ""}
        <span class="tag tag-prova">${escapar(nomeProva(q))}</span>
        ${q.numero ? `<span class="tag tag-neutra">Questão ${q.numero}</span>` : ""}
        ${q.lingua ? `<span class="tag tag-neutra">${LINGUAS[q.lingua] || q.lingua}</span>` : ""}
      </div>
      ${q.recorte ? `<img class="questao-img questao-recorte" src="${q.recorte}" alt="Enunciado da questão ${q.numero} do ENEM ${q.ano}">` : ""}
      ${q.contexto ? `<div class="questao-texto">${markdown(q.contexto)}</div>` : ""}
      ${q.imagens.map((src) => `<img class="questao-img" src="${src}" alt="Imagem da questão" loading="lazy">`).join("")}
      ${q.introducao ? `<div class="questao-intro">${markdown(q.introducao)}</div>` : ""}
      ${htmlAlternativas(q)}
      <div id="resolucao"></div>
      <p class="fonte">Fonte: INEP</p>
    </article>`;

  box.querySelectorAll(".alternativa").forEach((b) => b.addEventListener("click", () => {
    if (respondida) return;
    box.querySelectorAll(".alternativa").forEach((x) => x.classList.remove("selecionada"));
    b.classList.add("selecionada");
    escolhida = b.dataset.letra;
    atualizarBotoes();
  }));
  atualizarBotoes();
}

async function responder() {
  if (!escolhida || respondida) return;
  const q = atual;
  $("btn-acao").disabled = true;
  try {
    const r = await api.responder(q, escolhida);
    respondida = true;
    jaRespondidas[q.id] = r.correta;
    placar[r.correta ? "ok" : "erro"]++;
    desenharPlacar(r.correta ? "ok" : "erro");
    conferirPatente(r.pontos);
    document.querySelectorAll(".alternativa").forEach((b) => {
      b.disabled = true;
      b.classList.remove("selecionada");
      if (b.dataset.letra === r.gabarito) b.classList.add("correta");
      else if (b.dataset.letra === escolhida) b.classList.add("errada");
    });
    $("resolucao").innerHTML = `
      <div class="feedback ${r.correta ? "ok" : "erro"}">
        ${icone(r.correta ? "check" : "x")}
        <strong>${r.correta ? "Resposta correta" : `Resposta incorreta · Gabarito: ${r.gabarito}`}</strong>
        ${r.pontos ? `<span class="feedback-pontos">+${r.pontos} pontos</span>` : ""}
      </div>`;
    $("resolucao").scrollIntoView({ behavior: "smooth", block: "center" });
  } catch (err) {
    toast(err.message);
  }
  atualizarBotoes();
}

function atalhoTeclado(e) {
  if ($("tela-questoes").classList.contains("oculto") || !atual) return;
  if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement.tagName)) return;
  if (document.querySelector(".zoom-fundo")) return;
  const tecla = e.key.toUpperCase();
  if (LETRAS.includes(tecla) && !respondida) {
    document.querySelector(`.alternativa[data-letra="${tecla}"]`)?.click();
  } else if (e.key === "Enter" && !$("btn-acao").disabled) {
    e.preventDefault();
    $("btn-acao").click();
  } else if (e.key === "ArrowLeft") {
    irParaQuestao(indice - 1, -1);
  } else if (e.key === "ArrowRight") {
    irParaQuestao(indice + 1, 1);
  }
}

/* ======================= SUBIU DE PATENTE ======================= */
// Os pontos do aluno ficam guardados aqui (carregados com o histórico) e somam a cada resposta.
// Se a resposta faz passar de nível (Bronze I -> Bronze II) ou de patente (Bronze III -> Prata I),
// aparece a comemoração no meio da tela, por cima da questão.
let pontosAtuais = null;
function conferirPatente(ganhos) {
  if (pontosAtuais === null || !ganhos) return;
  const antes = patenteDe(pontosAtuais);
  pontosAtuais += ganhos;
  const depois = patenteDe(pontosAtuais);
  if (antes.titulo !== depois.titulo) setTimeout(() => celebrarPatente(antes, depois, pontosAtuais), 600);
}
function celebrarPatente(antes, depois, pontos) {
  document.querySelector(".subiu-fundo")?.remove();
  const novaPatente = antes.id !== depois.id;
  const cores = { bronze: ["#e59866", "#a0522d", "#ffd2a6"], prata: ["#d5dbe4", "#9aa6b8", "#ffffff"],
    ouro: ["#ffd84d", "#e0a800", "#fff1a8"], platina: ["#5eead4", "#2aa89a", "#e6fffb"],
    diamante: ["#a78bfa", "#7c3aed", "#f3e8ff"], mestre: ["#ef4444", "#b91c1c", "#fecaca"] }[depois.id] || ["#fac42b"];
  // pedacinhos de confete saindo do centro em todas as direções
  const confete = Array.from({ length: 28 }, (_, i) => {
    const ang = (i / 28) * Math.PI * 2 + Math.random() * 0.3, dist = 120 + Math.random() * 110;
    return `<i style="--x:${Math.round(Math.cos(ang) * dist)}px;--y:${Math.round(Math.sin(ang) * dist)}px;--r:${Math.round(Math.random() * 540 - 270)}deg;--c:${cores[i % cores.length]};--d:${Math.round(Math.random() * 120)}ms"></i>`;
  }).join("");
  const fundo = document.createElement("div");
  fundo.className = `subiu-fundo subiu-${depois.id}`;
  fundo.innerHTML = `
    <div class="subiu" role="dialog" aria-modal="true" aria-labelledby="subiu-titulo">
      <div class="subiu-confete" aria-hidden="true">${confete}</div>
      <div class="subiu-raios" aria-hidden="true"></div>
      <div class="moldura-img subiu-foto">${avatarHTML(usuario)}<img class="moldura-quadro" src="img/molduras/${depois.nome}-${depois.nivel || "I"}.svg" alt=""></div>
      <p class="subiu-chamada">${novaPatente ? "Nova patente!" : "Subiu de nível!"}</p>
      <h2 id="subiu-titulo"><span class="selo-patente moldura-${depois.id}">${icone("ranking")}${escapar(depois.titulo)}</span></h2>
      <p class="subiu-texto">Você saiu de <b>${escapar(antes.titulo)}</b> e chegou em <b>${escapar(depois.titulo)}</b> com <b>${numeroPt(pontos)}</b> pontos.</p>
      ${depois.proximo ? `<p class="subiu-prox">Próxima: ${escapar(depois.proximo)} (faltam ${numeroPt(depois.fim - pontos)} pontos)</p>` : `<p class="subiu-prox">Patente máxima!</p>`}
      <button type="button" class="btn btn-primario subiu-ok">Continuar</button>
    </div>`;
  document.body.appendChild(fundo);
  const fechar = () => {
    if (!fundo.isConnected) return;
    fundo.classList.add("saindo");
    document.removeEventListener("keydown", tecla, true);
    setTimeout(() => fundo.remove(), 250);
  };
  // Enter e Esc fecham (sem passar para a tela de trás, onde Enter vai para a próxima questão)
  const tecla = (e) => { if (e.key === "Escape" || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); fechar(); } };
  document.addEventListener("keydown", tecla, true);
  fundo.addEventListener("click", (e) => { if (e.target === fundo || e.target.closest(".subiu-ok")) fechar(); });
  fundo.querySelector(".subiu-ok").focus();
}

/* ======================= DESEMPENHO ======================= */
function barras(grupos) {
  return grupos.map(([nome, lista]) => {
    const ok = lista.filter((r) => r.correta).length;
    const pct = lista.length ? Math.round((ok / lista.length) * 100) : 0;
    return `
      <div class="barra-linha">
        <div class="barra-info"><span>${nome}</span><span>${lista.length ? `<span data-contar="${pct}" data-sufixo="%">${pct}%</span> · ${ok}/${lista.length}` : "—"}</span></div>
        <div class="barra"><span data-pct="${pct}"></span></div>
      </div>`;
  }).join("");
}

async function carregarDesempenho() {
  const hist = await api.historico();
  const acertos = hist.filter((r) => r.correta).length;
  const taxa = hist.length ? Math.round((acertos / hist.length) * 100) : 0;
  $("st-total").textContent = hist.length;
  $("st-acertos").textContent = acertos;
  animarAnel($("anel"), taxa, $("st-taxa"));
  $("st-frase").textContent = `${acertos} de ${plural(hist.length, "questão", "questões")}`;

  $("por-area").innerHTML = barras(Object.entries(AREAS).map(([a, n]) => [n, hist.filter((r) => r.area === a)]));
  // "ENEM Digital" ainda não tem questões: aparece só para mostrar o próximo banco (fica com "—")
  const bancos = { ...PROVAS, digital: "ENEM Digital", simulado: "Simulados" };
  $("por-prova").innerHTML = barras(Object.entries(bancos).map(([p, n]) => [n, hist.filter((r) => r.prova === p)]));
  for (const id of ["por-area", "por-prova"]) { animarBarras($(id)); animarNumeros($(id)); }
}

// Aba Simulado: a evolução conta só as respostas dadas em simulados
async function carregarSimulado() {
  try { histEvolucao = (await api.historico()).filter((r) => r.prova === "simulado"); }
  catch { histEvolucao = []; }
  desenharEvolucao();
}

/* ---------------- Evolução nos simulados, de 2 em 2 meses (aba Simulado) ---------------- */
// Um bimestre por barra (jan–fev, mar–abr...), do primeiro bimestre com resposta até o atual.
// A altura é a % de acerto (escala fixa de 0 a 100%); a linha tracejada marca o acerto do começo.
let histEvolucao = [], areaEvolucao = "";
const MESES_CURTOS = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
const MESES_LONGOS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
function bimestres(hist) {
  const chave = (d) => d.getFullYear() * 6 + Math.floor(d.getMonth() / 2);
  const agora = chave(new Date());
  const inicio = hist.reduce((m, r) => Math.min(m, chave(new Date(r.respondidaEm))), agora);
  const lista = [];
  for (let k = inicio; k <= agora; k++) {
    const ano = Math.floor(k / 6), m = (k % 6) * 2;
    lista.push({ k, ano, curto: `${MESES_CURTOS[m]}–${MESES_CURTOS[m + 1]}`,
      nome: `${maiuscula(MESES_LONGOS[m])} e ${MESES_LONGOS[m + 1]} de ${ano}`, total: 0, acertos: 0 });
  }
  const porChave = Object.fromEntries(lista.map((b) => [b.k, b]));
  hist.forEach((r) => { const b = porChave[chave(new Date(r.respondidaEm))]; if (b) { b.total++; if (r.correta) b.acertos++; } });
  lista.forEach((b) => { b.pct = b.total ? Math.round((b.acertos / b.total) * 100) : null; });
  // Com mais de 6 barras não cabe o nome de todas: um sim e outro não (sempre o atual).
  // Anos diferentes no gráfico: o ano aparece embaixo do primeiro nome de cada ano.
  const ultimo = lista.length - 1, variosAnos = lista[0].ano !== lista[ultimo].ano;
  let anoMostrado = null;
  lista.forEach((b, i) => {
    b.rotulado = lista.length <= 6 || (ultimo - i) % 2 === 0;
    b.ano_rotulo = variosAnos && b.rotulado && b.ano !== anoMostrado ? String(b.ano) : "";
    if (b.rotulado) anoMostrado = b.ano;
  });
  return lista;
}
function desenharEvolucao() {
  const el = $("evolucao");
  if (!el) return;
  const hist = areaEvolucao ? histEvolucao.filter((r) => r.area === areaEvolucao) : histEvolucao;
  const lista = bimestres(hist);
  const comResposta = lista.filter((b) => b.total);
  const primeiro = comResposta[0], ultimo = comResposta[comResposta.length - 1];
  const atual = lista.length - 1;

  let resumo = "Faça simulados para acompanhar sua evolução aqui.";
  if (primeiro && primeiro !== ultimo) {
    const dif = ultimo.pct - primeiro.pct;
    const tendencia = dif > 0 ? `<span class="ev-tendencia sobe">${icone("subir")}+${dif} pontos</span>`
      : dif < 0 ? `<span class="ev-tendencia desce">${icone("descer")}${dif} pontos</span>`
      : `<span class="ev-tendencia igual">mesmo acerto</span>`;
    resumo = `Começou com <b>${primeiro.pct}%</b> (${primeiro.curto.toLowerCase()}) e está com <b>${ultimo.pct}%</b> (${ultimo.curto.toLowerCase()}) ${tendencia}`;
  } else if (primeiro) {
    resumo = `Primeiro bimestre: <b>${primeiro.pct}%</b> de acerto. A comparação aparece quando você fizer simulados no próximo bimestre.`;
  }

  const colunas = lista.map((b, i) => {
    const altura = b.total ? Math.max(3, b.pct) : 0;
    const dica = b.total ? `${plural(b.total, "questão", "questões")} · ${plural(b.acertos, "acerto")} · ${b.pct}%` : "Nenhuma questão";
    const lado = i < lista.length / 3 ? "esq" : i >= (lista.length * 2) / 3 ? "dir" : "";
    return `<button type="button" class="gs-coluna ${i === atual ? "hoje" : ""} ${lado}" aria-label="${escapar(b.nome)}: ${dica}">
      <span class="gs-dica" role="tooltip"><b>${escapar(b.nome)}</b>${dica}</span>
      <span class="gs-area">
        ${b.total ? `<span class="gs-valor" style="bottom:${altura}%;--i:${i}">${b.pct}%</span>` : ""}
        <span class="gs-barra" style="height:${altura}%;--i:${i}"></span>
      </span>
      <span class="gs-dia ev-rotulo">${b.rotulado ? b.curto : "&nbsp;"}${lista.length <= 6 ? `<small>${b.total ? `${numeroPt(b.acertos)}/${numeroPt(b.total)}` : "–"}</small>` : ""}${b.ano_rotulo ? `<small class="ev-ano">${b.ano_rotulo}</small>` : ""}</span>
    </button>`;
  }).join("");

  el.innerHTML = `
    <div class="gs-topo">
      <h3>Sua evolução nos simulados</h3>
      <label class="gs-periodo">
        <span class="sr-only">Área da evolução</span>
        <select id="ev-area">
          <option value="">Todas as áreas</option>
          ${Object.entries(AREAS).map(([a, n]) => `<option value="${a}" ${a === areaEvolucao ? "selected" : ""}>${escapar(n)}</option>`).join("")}
        </select>
      </label>
      <span class="gs-resumo ev-resumo">${resumo}</span>
    </div>
    ${primeiro ? `<div class="gs-grafico ev-grafico ${lista.some((b) => b.ano_rotulo) ? "com-anos" : ""} ${lista.length > 6 ? "sem-qtd" : ""}" role="group" aria-label="Acerto nos simulados a cada 2 meses">
      ${primeiro && primeiro !== ultimo ? `<span class="ev-inicio" style="--p:${primeiro.pct / 100}" aria-hidden="true"></span>` : ""}
      ${colunas}
    </div>
    <p class="dica ev-legenda">Cada barra é a % de acerto nos simulados de 2 meses; embaixo, acertos/questões feitas${primeiro && primeiro !== ultimo ? `; a linha tracejada é onde você começou (${primeiro.pct}%)` : ""}. Toque numa barra para ver o detalhe.</p>` : ""}`;
  $("ev-area").onchange = (e) => { areaEvolucao = e.target.value; desenharEvolucao(); $("ev-area").focus(); };
}

/* ---------------- Desempenho detalhado por matéria ---------------- */
// Descobre o assunto de uma resposta pelo id da questão (enem-ANO-NÚMERO[-língua])
function assuntoDaResposta(r) {
  if (r.assunto) return r.assunto;
  const m = /^[a-z]+-(\d+)-(\d+)(?:-([a-z]+))?$/.exec(r.questaoId || "");
  if (!m) return null;
  return m[3] || ASSUNTO_DA_QUESTAO[`${m[1]}-${m[2]}`] || null;
}
function nivel(pct) {
  if (pct >= 70) return ["bom", "Bom"];
  if (pct >= 50) return ["regular", "Regular"];
  return ["atencao", "Para reforçar"];
}
function contar(lista) {
  const ok = lista.filter((r) => r.correta).length;
  return { total: lista.length, ok, erro: lista.length - ok, pct: lista.length ? Math.round((ok / lista.length) * 100) : 0 };
}
function linhaDetalhe(nome, c, classe = "") {
  const [n, rotulo] = nivel(c.pct);
  return `
    <div class="det-linha ${classe}">
      <div class="det-topo">
        <span class="det-nome">${escapar(nome)}</span>
        ${c.total ? `<span class="det-nivel ${n}">${rotulo}</span>` : `<span class="det-nivel vazio">Sem respostas</span>`}
      </div>
      <div class="barra"><span data-pct="${c.pct}"></span></div>
      <div class="det-numeros">
        <span><b data-contar="${c.pct}" data-sufixo="%">${c.pct}%</b> de acerto</span>
        <span class="ok">${c.ok} ${c.ok === 1 ? "acerto" : "acertos"}</span>
        <span class="erro">${c.erro} ${c.erro === 1 ? "erro" : "erros"}</span>
      </div>
    </div>`;
}

async function carregarDetalhes() {
  const el = $("detalhes-conteudo");
  el.innerHTML = `<div class="carregando"><span class="spinner"></span>Carregando...</div>`;
  let hist;
  try { hist = await api.historico(); }
  catch (err) { el.innerHTML = `<div class="card vazio">${escapar(err.message)}</div>`; return; }
  const geral = contar(hist);

  // Agrupa por matéria e assunto
  const porMateria = {};
  for (const r of hist) {
    const a = assuntoDaResposta(r);
    const m = (a && (MATERIA_DO_ASSUNTO[a] || a)) || "outros";
    (porMateria[m] ||= { area: r.area, respostas: [], assuntos: {} }).respostas.push(r);
    if (a) (porMateria[m].assuntos[a] ||= []).push(r);
  }
  const nomeMateria = {};
  for (const lista of Object.values(ASSUNTOS)) for (const [m, nome] of lista) nomeMateria[m] = nome;

  const respondidas = Object.entries(porMateria).filter(([m]) => m !== "outros")
    .map(([m, d]) => ({ m, nome: nomeMateria[m] || m, ...contar(d.respostas) }));
  // Pontos fortes: 70% ou mais; para reforçar: abaixo de 50% (as mesmas faixas "Bom" e "Para reforçar"
  // das barras). Só matérias com pelo menos 5 questões; as faixas não se cruzam, então nenhuma aparece nos dois.
  const MINIMO = 5;
  const comBase = respondidas.filter((x) => x.total >= MINIMO);
  const fortes = comBase.filter((x) => x.pct >= 70).sort((a, b) => b.pct - a.pct || b.total - a.total).slice(0, 3);
  const fracas = comBase.filter((x) => x.pct < 50).sort((a, b) => a.pct - b.pct || b.total - a.total).slice(0, 3);
  const chip = (x) => `<span class="det-chip">${escapar(x.nome)} <b>${x.pct}%</b></span>`;

  el.innerHTML = `
    <div class="stats det-geral">
      <div class="stat"><div class="valor">${geral.total}</div><div class="rotulo">Questões</div></div>
      <div class="stat"><div class="valor txt-ok">${geral.ok}</div><div class="rotulo">Acertos</div></div>
      <div class="stat"><div class="valor txt-erro">${geral.erro}</div><div class="rotulo">Erros</div></div>
      <div class="stat"><div class="valor" ${geral.total ? `data-contar="${geral.pct}" data-sufixo="%"` : ""}>${geral.total ? geral.pct + "%" : "–"}</div><div class="rotulo">Acerto</div></div>
    </div>
    ${geral.total ? `
    <div class="det-destaques">
      <div class="card det-destaque bom"><h3>Pontos fortes</h3>
        <div class="det-chips">${fortes.length ? fortes.map(chip).join("")
          : `<span class="dica">${comBase.length ? "Nenhuma matéria com 70% ou mais por enquanto." : `Responda pelo menos ${MINIMO} questões de uma matéria.`}</span>`}</div></div>
      <div class="card det-destaque atencao"><h3>Para reforçar</h3>
        <div class="det-chips">${fracas.length ? fracas.map(chip).join("")
          : `<span class="dica">${comBase.length ? "Nenhuma matéria abaixo de 50%." : `Responda pelo menos ${MINIMO} questões de uma matéria.`}</span>`}</div></div>
    </div>` : `<div class="card vazio">Você ainda não respondeu nenhuma questão. Quando responder, o detalhe por matéria aparece aqui.</div>`}
    ${geral.total ? `
    <div class="card det-escolha">
      <h3>Escolha o que quer ver</h3>
      <div class="det-selects">
        <label class="campo"><span>Área</span><select id="det-areas"></select></label>
        <label class="campo" id="det-materias-campo"><span>Matéria</span><select id="det-materias"></select></label>
      </div>
      <div id="det-resultado"></div>
    </div>` : ""}`;
  animarNumeros(el);
  if (!geral.total) return;

  // Mostra uma matéria por vez: área -> matéria -> detalhe (com os assuntos dentro)
  const comResposta = (m) => porMateria[m]?.respostas.length || 0;
  const desenhar = () => {
    $("det-areas").innerHTML = Object.entries(AREAS).map(([a, n]) =>
      `<option value="${a}" ${a === detSel.area ? "selected" : ""}>${escapar(n)}</option>`).join("");
    const mats = ASSUNTOS[detSel.area] || [];
    if (!mats.some(([m]) => m === detSel.materia)) detSel.materia = (mats.find(([m]) => comResposta(m)) || mats[0])[0];
    $("det-materias-campo").classList.toggle("oculto", mats.length < 2);
    $("det-materias").innerHTML = mats.map(([m, n]) =>
      `<option value="${m}" ${m === detSel.materia ? "selected" : ""}>${escapar(n)}${comResposta(m) ? "" : " (sem respostas)"}</option>`).join("");
    const [m, nome, assuntos] = mats.find(([x]) => x === detSel.materia);
    const d = porMateria[m];
    const subs = assuntos.filter(([a]) => !LINGUAS[a] || a === linguaPreferida())
      .map(([a, n]) => linhaDetalhe(n, contar(d?.assuntos[a] || []), "det-sub")).join("");
    $("det-resultado").innerHTML = `
      <div class="det-materia-escolhida">${linhaDetalhe(nome, contar(d ? d.respostas : []))}</div>
      <h4 class="det-sub-titulo">Por assunto</h4>
      <div class="det-assuntos">${subs}</div>`;
    animarBarras($("det-resultado")); animarNumeros($("det-resultado"));
  };
  $("det-areas").onchange = (e) => { detSel.area = e.target.value; detSel.materia = ""; desenhar(); };
  $("det-materias").onchange = (e) => { detSel.materia = e.target.value; desenhar(); };
  if (!detSel.area) detSel.area = Object.keys(AREAS).find((a) => hist.some((r) => r.area === a)) || "linguagens";
  desenhar();
}
const detSel = { area: "", materia: "" };

// Aviso da mensalidade, só no Perfil: em dia (com o próximo vencimento), perto de vencer ou atrasada
// (o bloqueio é no dia do fim da tolerância)
function mostrarAvisoPagamento(p) {
  const data = (iso) => dataLocal(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
  const texto = p?.estado === "vence-logo" ? (p.dias === 0 ? "Sua mensalidade vence hoje." : `Sua mensalidade vence dia ${data(p.vencimento)}.`)
    : p?.estado === "atrasado" ? `Sua mensalidade venceu dia ${data(p.vencimento)}: o acesso será bloqueado dia ${data(p.bloqueiaEm)}. Fale com a coordenação.`
    : "";
  if (p?.vencimento && $("dados-vencimento")) $("dados-vencimento").textContent = vencimentoTela(p.vencimento);
  const perfil = $("perfil-pagamento");
  if (!perfil) return;
  const textoPerfil = texto || (p?.estado === "em-dia" ? `Mensalidade em dia. Próximo vencimento: ${data(p.vencimento)}.` : "");
  perfil.className = textoPerfil ? `aviso-pagamento aviso-perfil ${p.estado}` : "oculto";
  perfil.innerHTML = textoPerfil ? `${icone(texto ? "alerta" : "check")}<span>${escapar(textoPerfil)}</span>` : "";
}

// O admin editou os dados do aluno (nome, e-mail, celular, vencimento): a tela acompanha sem recarregar
function atualizarMeusDados(d) {
  const campos = ["nome", "email", "celular", "matricula", "vencimento"];
  if (campos.every((c) => (usuario[c] || "") === (d[c] || ""))) return;
  campos.forEach((c) => { if (d[c]) usuario[c] = d[c]; else delete usuario[c]; });
  // só grava se a sessão salva ainda é deste aluno (outra aba pode ter entrado com outra conta)
  const salvo = JSON.parse(localStorage.getItem("enem_usuario") || "null");
  if (salvo?.id === usuario.id) localStorage.setItem("enem_usuario", JSON.stringify({ ...salvo, ...usuario }));
  const texto = (id, valor) => { const el = document.getElementById(id); if (el) el.textContent = valor; };
  texto("home-nome", `Olá, ${usuario.nome.split(" ")[0]}`);
  texto("perfil-nome", nomeCurto(usuario.nome));
  texto("perfil-email", usuario.email);
  texto("dados-nome", usuario.nome);
  texto("dados-email", usuario.email);
  texto("dados-celular", usuario.celular ? formatarCelular(usuario.celular) : "Não informado");
  texto("btn-celular", usuario.celular ? "Alterar" : "Adicionar");
  if (usuario.vencimento) texto("dados-vencimento", vencimentoTela(usuario.vencimento));
}

// Presença: avisa que o aluno está online enquanto a plataforma está aberta e visível
function iniciarPresenca() {
  const avisar = (online) => api.presenca(online)
    .then((r) => {
      if (r && r.aparelhoLiberado === false) {
        sessionStorage.setItem("enem_aviso_login", "Este aparelho foi desconectado da sua conta pela coordenação.");
        sair();
        return;
      }
      if (r?.pagamento?.estado === "bloqueado") {
        sessionStorage.setItem("enem_aviso_login", MSG_BLOQUEIO_PAGAMENTO);
        sair();
        return;
      }
      mostrarAvisoPagamento(r?.pagamento);
      if (r?.dados) atualizarMeusDados(r.dados);
    })
    .catch(() => { /* presença é só informativa */ });
  avisar(document.visibilityState === "visible");
  setInterval(() => { if (document.visibilityState === "visible") avisar(true); }, 60 * 1000);
  document.addEventListener("visibilitychange", () => avisar(document.visibilityState === "visible"));
  window.addEventListener("pagehide", () => avisar(false));
}

iniciar();

/* ======================= HISTÓRICO DE QUESTÕES (Perfil) ======================= */
// Lista das questões respondidas, da mais recente para a mais antiga, com filtro por matéria
// e por resultado. Tocar numa questão mostra a imagem dela, a resposta do aluno e a certa.
const histSel = { materia: "", resultado: "", mostrar: 30 };
function materiaDaResposta(r) {
  const a = assuntoDaResposta(r);
  return a ? MATERIA_DO_ASSUNTO[a] || a : null;
}
async function montarHistorico(box) {
  box.innerHTML = `<div class="card carregando"><span class="spinner"></span>Carregando...</div>`;
  let hist;
  try { hist = await api.historico(); }
  catch (err) { box.innerHTML = `<div class="card vazio">${escapar(err.message)}</div>`; return; }
  if (!hist.length) {
    box.innerHTML = `<div class="card vazio">Você ainda não respondeu nenhuma questão.</div>`;
    return;
  }
  const lista = hist.map((r) => ({ r, materia: materiaDaResposta(r) }));
  // Matérias que o aluno já respondeu, na ordem das áreas
  const ordem = Object.values(ASSUNTOS).flat().map(([m, nome]) => [m, nome]);
  const mats = ordem.filter(([m]) => lista.some((x) => x.materia === m));
  if (histSel.materia && !mats.some(([m]) => m === histSel.materia)) histSel.materia = "";

  const desenhar = () => {
    const daMateria = lista.filter((x) => !histSel.materia || x.materia === histSel.materia);
    const filtrada = daMateria.filter((x) => !histSel.resultado || (histSel.resultado === "acertos") === x.r.correta);
    const ok = daMateria.filter((x) => x.r.correta).length;
    const chip = (v, n, qtd) => `<button type="button" class="chip ${histSel.materia === v ? "ativo" : ""}" data-hmat="${v}">${escapar(n)} <small>${qtd}</small></button>`;
    const seg = (v, n) => `<button type="button" data-hres="${v}" class="${histSel.resultado === v ? "ativo" : ""}">${n}</button>`;
    const data = (iso) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
    const linha = ({ r, materia }) => `
      <div class="hist-item ${r.correta ? "certa" : "errada"}">
        <button type="button" class="hist-linha" data-hid="${escapar(r.questaoId)}" aria-expanded="false">
          <span class="hist-ico">${icone(r.correta ? "check" : "x")}</span>
          <span class="hist-txt">
            <b>${escapar((PROVAS[r.prova] || "ENEM"))} ${r.ano} · Questão ${r.numero}</b>
            <small>${escapar(nomeMateria(materia) || AREAS[r.area] || "")} · ${data(r.respondidaEm)}</small>
          </span>
          <span class="hist-res">${r.correta ? "Acertou" : "Errou"}${r.alternativa ? `<small>marcou ${escapar(r.alternativa)}</small>` : ""}</span>
        </button>
        <div class="hist-abre oculto"></div>
      </div>`;
    box.innerHTML = `
      <div class="card hist-filtros">
        <h3 class="filtro-rotulo">Matéria</h3>
        <div class="chips-filtro hist-chips">${chip("", "Todas", lista.length)}${mats.map(([m, n]) => chip(m, n, lista.filter((x) => x.materia === m).length)).join("")}</div>
        <div class="segmentado hist-seg">${seg("", "Todas")}${seg("acertos", "Acertos")}${seg("erros", "Erros")}</div>
        <p class="hist-resumo">${plural(daMateria.length, "questão", "questões")} · <b class="txt-ok">${plural(ok, "acerto")}</b> · <b class="txt-erro">${plural(daMateria.length - ok, "erro")}</b></p>
      </div>
      <div class="card hist-lista">
        ${filtrada.length ? filtrada.slice(0, histSel.mostrar).map(linha).join("")
          : `<p class="vazio">Nenhuma questão ${histSel.resultado === "acertos" ? "acertada" : histSel.resultado === "erros" ? "errada" : ""} aqui.</p>`}
      </div>
      ${filtrada.length > histSel.mostrar ? `<button type="button" class="btn btn-contorno btn-bloco" id="hist-mais">Mostrar mais (${filtrada.length - histSel.mostrar})</button>` : ""}`;

    box.querySelectorAll("[data-hmat]").forEach((b) => b.addEventListener("click", () => { histSel.materia = b.dataset.hmat; histSel.mostrar = 30; desenhar(); }));
    box.querySelectorAll("[data-hres]").forEach((b) => b.addEventListener("click", () => { histSel.resultado = b.dataset.hres; histSel.mostrar = 30; desenhar(); }));
    box.querySelector("#hist-mais")?.addEventListener("click", () => { histSel.mostrar += 30; desenhar(); });
    box.querySelectorAll(".hist-linha").forEach((b) => {
      const r = lista.find((x) => x.r.questaoId === b.dataset.hid).r;
      // Começa a baixar a imagem já no toque (antes do clique terminar)
      b.addEventListener("pointerdown", () => { if (r.recorte) new Image().src = r.recorte; }, { once: true });
      b.addEventListener("click", () => abrirItemHistorico(b, r));
    });
  };
  desenhar();
}
// Abre (ou fecha) a questão no histórico: imagem da prova, a alternativa marcada e a certa
async function abrirItemHistorico(botao, r) {
  const abre = botao.nextElementSibling;
  const aberto = botao.getAttribute("aria-expanded") === "true";
  botao.setAttribute("aria-expanded", String(!aberto));
  abre.classList.toggle("oculto", aberto);
  if (aberto || abre.dataset.pronto) return;
  abre.dataset.pronto = "1";
  // A imagem e as letras vêm junto com o histórico: aparecem na hora. O texto das alternativas
  // (questões com alternativa escrita) chega depois, sem recarregar a imagem.
  let q = null;
  const texto = (letra) => q?.alternativas.find((a) => a.letra === letra)?.texto;
  const resp = (rotulo, letra, classe) => letra ? `<div class="hist-resp ${classe}"><span>${rotulo}</span><b>${escapar(letra)}</b>${texto(letra) ? ` ${escapar(texto(letra))}` : ""}</div>` : "";
  const respostas = () => `${resp("Sua resposta", r.alternativa, r.correta ? "certa" : "errada")}${r.correta ? "" : resp("Resposta certa", r.gabarito || q?.gabarito, "certa")}`;
  const img = (src) => src ? `<img class="questao-img hist-img" src="${escapar(src)}" alt="Questão ${r.numero} do ENEM ${r.ano}">` : "";
  abre.innerHTML = r.recorte
    ? `${img(r.recorte)}<div class="hist-respostas">${respostas()}</div>`
    : `<div class="carregando"><span class="spinner"></span>Carregando...</div>`;
  try {
    const qs = await questoesEnemDoAno(r.ano, r.lingua || linguaPreferida());
    q = qs.find((x) => x.id === r.questaoId) || null;
  } catch { /* sem a questão: fica só com a imagem e as letras */ }
  if (r.recorte) abre.querySelector(".hist-respostas").innerHTML = respostas();
  else abre.innerHTML = `${img(q?.recorte)}${respostas()}`;
}
