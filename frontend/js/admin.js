const usuario = protegerPagina("admin");

let alunos = [];


const $ = (id) => document.getElementById(id);

async function iniciar() {
  if (!usuario) return;
  montarPerfil($("tela-perfil"), usuario);

  iniciarAbas((aba) => {
    $("fab").classList.toggle("oculto", aba !== "alunos");
    abaAtual = aba;
    atualizarFabEnviar();
    if (aba === "ranking") montarRanking($("ranking"), null);
  });
  $("fab").addEventListener("click", abrirAluno);
  $("fab-enviar").addEventListener("click", enviarParaTodos);
  // Envio manual (Gmail / WhatsApp / outro app): conta como enviado
  [["btn-email", "gmail"], ["btn-whats", "whatsapp"]].forEach(([id, por]) =>
    $(id).addEventListener("click", () => {
      if (!credAtual?.alunoId) return;
      api.marcarAcessoEnviado(credAtual.alunoId, por).then(carregarAlunos).catch(() => {});
    }));

  // Fechar folhas
  document.querySelectorAll(".sheet-fundo").forEach((f) => f.addEventListener("click", (e) => {
    if (e.target === f || e.target.closest("[data-fechar]")) f.classList.add("oculto");
  }));

  $("btn-gerar").addEventListener("click", () => { $("a-senha").value = gerarSenha(); });
  $("form-aluno").addEventListener("submit", salvarAluno);
  mascaraCelular($("a-celular"));
  mascaraCelular($("e-celular"));
  $("form-editar").addEventListener("submit", salvarEdicao);
  $("btn-editar-senha").addEventListener("click", () => {
    $("e-senha").value = gerarSenha();
    $("editar-alerta").classList.add("oculto");
  });
  $("form-pagamento").addEventListener("submit", salvarPagamento);
  $("busca-aluno").addEventListener("input", renderAlunos);
  // Atualiza quem está online a cada 30 segundos (só na aba Alunos)
  setInterval(() => {
    if (!document.querySelector('[data-tela="alunos"]').classList.contains("oculto") && document.visibilityState === "visible") carregarAlunos();
  }, 30 * 1000);
  $("btn-copiar").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText($("cred-texto").innerText); toast("Copiado"); }
    catch { toast("Não foi possível copiar. Selecione o texto manualmente."); }
  });

  carregarAlunos();
}

async function carregarAlunos() {
  alunos = await api.listarAlunos();
  $("qtd-alunos").textContent = alunos.length;
  renderAlunos();
}

// Online: abriu a plataforma nos últimos 2 minutos e não saiu
const ONLINE_MS = 2 * 60 * 1000;
function estaOnline(a) {
  return !!a.ultimoAcesso && !a.saiu && Date.now() - new Date(a.ultimoAcesso).getTime() < ONLINE_MS;
}
function textoPresenca(a) {
  if (estaOnline(a)) return "Online agora";
  if (!a.ultimoAcesso) return "Ainda não entrou";
  const min = Math.max(1, Math.round((Date.now() - new Date(a.ultimoAcesso).getTime()) / 60000));
  if (min < 60) return `Visto há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `Visto há ${h} h`;
  const d = new Date(a.ultimoAcesso);
  const dias = Math.round(h / 24);
  return dias === 1 ? `Visto ontem às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`
    : `Visto em ${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" })}`;
}

let abaAtual = "alunos";
const naoEnviados = () => alunos.filter((a) => !a.acessoEnviado);
function atualizarFabEnviar() {
  const n = naoEnviados().length;
  $("fab-enviar").classList.toggle("oculto", abaAtual !== "alunos" || !n);
  $("fab-enviar-texto").textContent = `Enviar para ${n}`;
  $("fab-enviar").setAttribute("aria-label", `Enviar acesso para ${plural(n, "aluno")} que ainda não ${n === 1 ? "recebeu" : "receberam"}`);
}
const POR_ENVIO = { email: "e-mail", gmail: "Gmail", whatsapp: "WhatsApp" };
function tagEnvio(a) {
  return a.acessoEnviado
    ? `<div class="item-sub envio-tag enviado">${icone("check")}Acesso enviado ${diaMes(a.acessoEnviado.em)} · ${POR_ENVIO[a.acessoEnviado.por] || "e-mail"}</div>`
    : `<div class="item-sub envio-tag pendente">${icone("enviar")}Acesso ainda não enviado</div>`;
}

async function enviarParaTodos() {
  const lista = naoEnviados();
  if (!lista.length) return;
  const nomes = lista.slice(0, 6).map((a) => `<li>${escapar(a.nome)}</li>`).join("") + (lista.length > 6 ? `<li>e mais ${lista.length - 6}</li>` : "");
  const ok = await confirmar({
    icone: "enviar", titulo: `Enviar para ${plural(lista.length, "aluno")}?`,
    texto: `Quem ainda não recebeu o acesso ganha uma <b>senha nova</b> e recebe tudo por e-mail, da conta do cursinho:<ul class="lista-envio">${nomes}</ul>`,
    botao: "Enviar",
  });
  if (!ok) return;
  const b = $("fab-enviar");
  b.disabled = true;
  $("fab-enviar-texto").textContent = "Enviando…";
  try {
    const r = await api.enviarAcessos(lista.map((a) => a.id));
    const n = r?.enviados?.length || 0, falhas = r?.falharam?.length || 0;
    toast(falhas ? `Enviado para ${plural(n, "aluno")}; ${plural(falhas, "falhou", "falharam")}. Tente de novo.`
      : `Acesso enviado para ${plural(n, "aluno")}`);
  } catch (err) {
    toast(err.message || "Não foi possível enviar");
  } finally {
    b.disabled = false;
    carregarAlunos();
  }
}

function renderAlunos() {
  const termo = $("busca-aluno").value.trim().toLowerCase();
  const lista = alunos.filter((a) => !termo || a.nome.toLowerCase().includes(termo) || a.email.includes(termo) || (a.matricula || "").includes(termo)
    || (termo.replace(/\D/g, "") && (a.celular || "").includes(termo.replace(/\D/g, ""))));
  // online primeiro, depois quem foi visto mais recentemente
  lista.sort((x, y) => (estaOnline(y) - estaOnline(x)) || (new Date(y.ultimoAcesso || 0) - new Date(x.ultimoAcesso || 0)));
  const online = alunos.filter(estaOnline).length;
  renderPedidos();
  atualizarFabEnviar();
  $("resumo-online").innerHTML = `<span class="ponto-presenca ${online ? "on" : ""}"></span>${online ? plural(online, "aluno online agora", "alunos online agora") : "Nenhum aluno online agora"}`;
  if (!lista.length) {
    $("lista-alunos").innerHTML = `<div class="card vazio">${alunos.length ? "Nenhum aluno encontrado." : "Nenhum aluno cadastrado."}</div>`;
    return;
  }
  $("lista-alunos").innerHTML = lista.map((a) => {
    // O cartão fica enxuto: o resto está no botão Informações
    return `
      <div class="item vertical">
        <div style="display:flex;gap:12px;align-items:center">
          <div class="avatar-presenca">${avatarHTML(a)}<span class="ponto-presenca ${estaOnline(a) ? "on" : ""}" title="${estaOnline(a) ? "Online" : "Offline"}"></span></div>
          <div class="item-corpo">
            <div class="item-titulo">${escapar(a.nome)} ${seloSequencia(a.sequencia, true)}</div>
            <div class="presenca ${estaOnline(a) ? "on" : ""}">${textoPresenca(a)}</div>
            ${tagEnvio(a)}
            ${a.pagamento && a.pagamento.estado !== "em-dia" ? tagPagamento(a.pagamento) : ""}
            ${pedidoValido(a) ? `<div class="item-sub pedido-tag">${icone("enviar")}Pediu código para ${escapar(a.pedidoAparelho.nome)}</div>` : ""}
          </div>
        </div>
        <div class="item-acoes acoes-aluno">
          <button class="btn btn-contorno btn-pequeno" data-info="${a.id}">${icone("info")}Informações</button>
          <button class="btn btn-contorno btn-pequeno" data-aparelhos="${a.id}">${icone("celular")}Aparelhos (${(a.aparelhos || []).length})</button>
          <button class="btn btn-contorno btn-pequeno" data-pagamento="${a.id}">${icone("pagamento")}Pagamento</button>
          <button class="btn btn-contorno btn-pequeno" data-enviar="${a.id}">${icone("enviar")}Enviar acesso</button>
          <button class="btn btn-perigo btn-pequeno" data-remover="${a.id}">${icone("lixeira")}Remover acesso</button>
        </div>
      </div>`;
  }).join("");
  $("lista-alunos").querySelectorAll("[data-info]").forEach((b) =>
    b.addEventListener("click", () => abrirInfo(Number(b.dataset.info))));
  $("lista-alunos").querySelectorAll("[data-aparelhos]").forEach((b) =>
    b.addEventListener("click", () => abrirAparelhos(Number(b.dataset.aparelhos))));
  $("lista-alunos").querySelectorAll("[data-pagamento]").forEach((b) =>
    b.addEventListener("click", () => abrirPagamento(alunos.find((a) => a.id === Number(b.dataset.pagamento)))));
  $("lista-alunos").querySelectorAll("[data-enviar]").forEach((b) =>
    b.addEventListener("click", () => reenviarAcesso(alunos.find((a) => a.id === Number(b.dataset.enviar)))));
  $("lista-alunos").querySelectorAll("[data-remover]").forEach((b) =>
    b.addEventListener("click", () => removerAluno(alunos.find((a) => a.id === Number(b.dataset.remover)))));
}

function abrirAluno() {
  $("form-aluno").reset();
  $("aluno-alerta").classList.add("oculto");
  $("a-senha").value = gerarSenha();
  $("a-vencimento").value = primeiroVencimento(10);
  $("sheet-aluno").classList.remove("oculto");
}

function mostrarCredenciais(titulo, nome, email, senha, quem = "Aluno", matricula = "", novaSenha = false, vencimento = "", celular = "", alunoId = null) {
  // novaSenha: aluno que já tinha acesso e ganhou senha nova ("Sua nova senha");
  // sem ela é o primeiro acesso (cadastro), com a mensagem de boas-vindas.
  $("cred-titulo").textContent = titulo;
  $("cred-texto").innerHTML = `
    <div><b>${quem}:</b> ${escapar(nome)}</div>
    ${matricula ? `<div><b>Matrícula:</b> ${escapar(matricula)}</div>` : ""}
    <div><b>Site:</b> ${escapar(location.origin + location.pathname.replace(/[^/]*$/, ""))}</div>
    <div><b>E-mail:</b> ${escapar(email)}</div>
    <div><b>${novaSenha ? "Sua nova senha" : "Senha"}:</b> ${escapar(senha)}</div>
    ${vencimento ? `<div><b>Vencimento da mensalidade:</b> <span class="sem-quebra">${escapar(dataLocal(vencimento).toLocaleDateString("pt-BR"))}</span> ${escapar(vencimentoTela(vencimento).replace(/^\S+ /, ""))}</div>` : ""}`;
  const linhaVenc = vencimento ? `\nVencimento da mensalidade: ${textoVencimento(vencimento)}` : "";
  const site = location.origin + location.pathname.replace(/[^/]*$/, "");
  const assunto = novaSenha ? "Sua nova senha do Objetivo Pré-ENEM" : "Seu acesso ao Objetivo Pré-ENEM";
  const corpo = novaSenha
    ? `Olá, ${nome.split(" ")[0]}!\n\n` +
      `Sua senha da plataforma Objetivo Pré-ENEM foi trocada. A senha antiga não funciona mais.\n\n` +
      `${matricula ? `Matrícula: ${matricula}\n` : ""}Site: ${site}\nE-mail: ${email}\nSua nova senha: ${senha}${linhaVenc}\n\n` +
      `Guarde essa senha. Se precisar trocar, fale com a equipe de T.I.\n\nBons estudos!`
    : `Olá, ${nome.split(" ")[0]}!\n\n` +
      `Seu acesso à plataforma Objetivo Pré-ENEM foi liberado.\n\n` +
      `${matricula ? `Matrícula: ${matricula}\n` : ""}Site: ${site}\nE-mail: ${email}\nSenha: ${senha}${linhaVenc}\n\n` +
      `Guarde essa senha. Se precisar trocar, fale com a equipe de T.I.\n\nBons estudos!`;
  // Abre a mensagem pronta no Gmail (nova aba)
  const q = (v) => encodeURIComponent(v);
  $("btn-email").href = `https://mail.google.com/mail/?view=cm&fs=1&to=${q(email)}&su=${q(assunto)}&body=${q(corpo)}`;
  // WhatsApp: abre a conversa com o celular do aluno (ou deixa escolher o contato, se não tiver celular)
  const numero = (celular || "").replace(/\D/g, "");
  $("btn-whats").href = `https://wa.me/${numero ? "55" + numero : ""}?text=${q(corpo)}`;
  $("cred-envio").classList.toggle("oculto", quem !== "Aluno");
  credAtual = { alunoId }; // para marcar "Acesso enviado" ao tocar em Gmail ou WhatsApp
  $("sheet-credenciais").classList.remove("oculto");
}

let credAtual = null;

async function salvarAluno(e) {
  e.preventDefault();
  const dados = { nome: $("a-nome").value, email: $("a-email").value, senha: $("a-senha").value.trim(), vencimento: $("a-vencimento").value, celular: $("a-celular").value };
  try {
    if (!/^\S+@\S+\.\S+$/.test(dados.email.trim())) throw new Error("Digite um e-mail válido");
    const aluno = await api.criarAluno(dados);
    $("sheet-aluno").classList.add("oculto");
    mostrarCredenciais("Acesso liberado", aluno.nome, aluno.email, dados.senha, "Aluno", aluno.matricula, false, aluno.vencimento, aluno.celular, aluno.id);
    // No cadastro não tem envio: o aluno entra na conta do botão "Enviar para N", lá embaixo no painel
    $("cred-envio").classList.add("oculto");
    carregarAlunos();
  } catch (err) {
    $("aluno-alerta").textContent = err.message;
    $("aluno-alerta").classList.remove("oculto");
  }
}

/* ---------------- Mensalidade ---------------- */
const diaMes = (iso) => dataLocal(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
function tagPagamento(p) {
  if (!p) return "";
  const t = {
    "em-dia": `Mensalidade em dia · vence ${diaMes(p.vencimento)}`,
    "vence-logo": p.dias === 0 ? "Mensalidade vence hoje" : `Mensalidade vence ${diaMes(p.vencimento)} (em ${plural(p.dias, "dia")})`,
    "atrasado": `Mensalidade venceu ${diaMes(p.vencimento)} · bloqueia ${diaMes(p.bloqueiaEm)}`,
    "bloqueado": `Bloqueado: mensalidade de ${diaMes(p.vencimento)} não paga`,
    "sem-controle": "Sem vencimento cadastrado",
  }[p.estado];
  return `<div class="item-sub pag-tag pag-${p.estado}">${icone("pagamento")}${t}</div>`;
}
let alunoPagamento = null;
function abrirPagamento(aluno) {
  alunoPagamento = aluno;
  const p = aluno.pagamento || {};
  $("pag-alerta").classList.add("oculto");
  $("pag-dica").textContent = p.vencimento
    ? `${aluno.nome} · vencimento atual: ${dataLocal(p.vencimento).toLocaleDateString("pt-BR")}`
    : `${aluno.nome} · sem vencimento cadastrado`;
  $("p-vencimento").value = p.vencimento ? vencimentoDepoisDoPagamento(p.vencimento) : primeiroVencimento(10);
  $("sheet-pagamento").classList.remove("oculto");
}
async function salvarPagamento(e) {
  e.preventDefault();
  try {
    await api.registrarPagamento(alunoPagamento.id, $("p-vencimento").value);
    $("sheet-pagamento").classList.add("oculto");
    carregarAlunos();
  } catch (err) {
    $("pag-alerta").textContent = err.message;
    $("pag-alerta").classList.remove("oculto");
  }
}

/* ---------------- Editar informações do aluno ---------------- */
let alunoEditando = null;
function abrirEditar(aluno) {
  alunoEditando = aluno;
  $("editar-alerta").classList.add("oculto");
  $("editar-dica").textContent = aluno.matricula ? `Matrícula: ${aluno.matricula}` : "";
  $("e-nome").value = aluno.nome;
  $("e-email").value = aluno.email;
  $("e-celular").value = formatarCelular(aluno.celular || "");
  $("e-senha").value = "";
  $("sheet-editar").classList.remove("oculto");
  $("e-nome").focus();
}
async function salvarEdicao(e) {
  e.preventDefault();
  const dados = { nome: $("e-nome").value, email: $("e-email").value, celular: $("e-celular").value };
  const senha = $("e-senha").value.trim();
  try {
    if (!/^\S+@\S+\.\S+$/.test(dados.email.trim())) throw new Error("Digite um e-mail válido");
    if (senha && senha.length < 6) throw new Error("A senha precisa ter pelo menos 6 caracteres");
    const aluno = await api.editarAluno(alunoEditando.id, dados);
    // Senha nova (gerada ou digitada): salva junto e já mostra os dados para enviar ao aluno
    if (senha) await api.redefinirSenhaAluno(alunoEditando.id, senha);
    $("sheet-editar").classList.add("oculto");
    if (senha) mostrarCredenciais("Sua nova senha", aluno.nome, aluno.email, senha, "Aluno", aluno.matricula, true,
      alunoEditando.pagamento?.vencimento || aluno.vencimento, aluno.celular, alunoEditando.id);
    else toast("Informações salvas");
    carregarAlunos();
  } catch (err) {
    $("editar-alerta").textContent = err.message;
    $("editar-alerta").classList.remove("oculto");
  }
}

// "Enviar acesso" só envia: manda a MESMA senha do cadastro (guardada até o primeiro login do aluno).
// Nunca gera senha. Senha nova só em Informações > Editar.
async function reenviarAcesso(aluno) {
  if (!aluno) return;
  try {
    const { senha } = await api.senhaDeAcesso(aluno.id);
    if (!senha) {
      toast(`${aluno.nome.split(" ")[0]} já entrou na plataforma. Para mandar uma senha nova, use Informações > Editar.`);
      return;
    }
    mostrarCredenciais("Dados de acesso", aluno.nome, aluno.email, senha, "Aluno", aluno.matricula, false,
      aluno.pagamento?.vencimento || aluno.vencimento, aluno.celular, aluno.id);
  } catch (err) {
    toast(err.message || "Não foi possível preparar o envio");
  }
}

async function removerAluno(aluno) {
  const ok = await confirmar({
    icone: "lixeira", titulo: "Remover acesso?", perigo: true,
    texto: `<b>${escapar(aluno.nome)}</b> não vai mais conseguir entrar e o histórico de respostas será apagado. Não dá para desfazer.`,
    botao: "Remover",
  });
  if (!ok) return;
  await api.excluirAluno(aluno.id);
  toast("Acesso removido");
  carregarAlunos();
}

/* ---------------- Pedidos de código (aluno bloqueado em aparelho novo) ---------------- */
const PEDIDO_VALIDADE_MS = 24 * 60 * 60 * 1000;
const codigosGerados = {}; // alunoId -> { codigo, expira } (só nesta tela, para não sumir ao atualizar)
function pedidoValido(a) {
  return a.pedidoAparelho && Date.now() - Date.parse(a.pedidoAparelho.quando) < PEDIDO_VALIDADE_MS;
}
function haQuanto(iso) {
  const min = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  return `há ${Math.round(min / 60)} h`;
}
function renderPedidos() {
  const pedidos = alunos.filter(pedidoValido).sort((x, y) => y.pedidoAparelho.quando.localeCompare(x.pedidoAparelho.quando));
  const caixa = $("pedidos-aparelho");
  if (!pedidos.length) { caixa.innerHTML = ""; return; }
  caixa.innerHTML = `
    <section class="card pedidos-card">
      <h3>${icone("celular")}Pedidos de código <span class="badge-num">${pedidos.length}</span></h3>
      ${pedidos.map((a) => {
        const c = codigosGerados[a.id];
        const ativo = c && Date.parse(c.expira) > Date.now();
        return `
        <div class="pedido-item">
          ${avatarHTML(a)}
          <div class="item-corpo">
            <div class="item-titulo">${escapar(a.nome)}</div>
            <div class="item-sub">Quer entrar em <b>${escapar(a.pedidoAparelho.nome)}</b> · ${haQuanto(a.pedidoAparelho.quando)}</div>
            ${ativo ? `<div class="pedido-codigo">Código: <strong>${c.codigo}</strong> <span>vale até ${hora(c.expira)}</span></div>` : ""}
          </div>
          <div class="pedido-acoes">
            <button type="button" class="btn btn-primario btn-pequeno" data-pedido-gerar="${a.id}">${icone("chave")}${ativo ? "Gerar outro" : "Gerar código"}</button>
            <button type="button" class="btn btn-contorno btn-pequeno" data-pedido-recusar="${a.id}">Recusar</button>
          </div>
        </div>`;
      }).join("")}
      <p class="dica">Gere o código e passe para o aluno (pessoalmente, WhatsApp...). Ele digita na tela de login do aparelho novo.</p>
    </section>`;
  caixa.querySelectorAll("[data-pedido-gerar]").forEach((b) => b.addEventListener("click", async () => {
    const aluno = alunos.find((a) => a.id === Number(b.dataset.pedidoGerar));
    const limite = aluno.limiteAparelhos || LIMITE_APARELHOS;
    if ((aluno.aparelhos || []).length >= limite) {
      const ok = await confirmar({
        icone: "celular", titulo: "Gerar código?",
        texto: `${escapar(aluno.nome)} já usa ${limite} aparelhos. Quando usar o código, o aparelho usado há mais tempo sai da conta.`,
        botao: "Gerar código",
      });
      if (!ok) return;
    }
    try {
      codigosGerados[aluno.id] = await api.gerarCodigoAparelho(aluno.id);
      renderPedidos();
    } catch (err) { toast(err.message); }
  }));
  caixa.querySelectorAll("[data-pedido-recusar]").forEach((b) => b.addEventListener("click", async () => {
    const aluno = alunos.find((a) => a.id === Number(b.dataset.pedidoRecusar));
    const ok = await confirmar({
      icone: "celular", titulo: "Recusar pedido?", perigo: true,
      texto: `O aparelho <b>${escapar(aluno.pedidoAparelho.nome)}</b> continua sem acesso à conta de ${escapar(aluno.nome)}.`,
      botao: "Recusar",
    });
    if (!ok) return;
    try {
      await api.recusarPedidoAparelho(aluno.id);
      delete codigosGerados[aluno.id];
      toast("Pedido recusado");
      carregarAlunos();
    } catch (err) { toast(err.message); }
  }));
}

/* ---------------- Aparelhos do aluno ---------------- */
function dataHora(iso) {
  const d = new Date(iso);
  return `${d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" })} às ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}
function hora(iso) {
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}
// Linha do cartão: o aparelho usado por último
// Folha só de leitura: tudo sobre o aluno num lugar, para conferir
function abrirInfo(id) {
  const a = alunos.find((x) => x.id === id);
  if (!a) return;
  const linha = (rotulo, valor) => `<div class="dados-linha"><span>${rotulo}</span><b>${valor}</b></div>`;
  const nada = '<span class="info-vazio">Não informado</span>';
  const pct = a.respondidas ? Math.round((a.acertos / a.respondidas) * 100) : 0;
  const aps = (a.aparelhos || []).slice().sort((x, y) => (y.ultimoAcesso || "").localeCompare(x.ultimoAcesso || ""));
  const limite = a.limiteAparelhos || LIMITE_APARELHOS;
  const tagPag = tagPagamento(a.pagamento).replace(/<[^>]+>/g, "").trim()
    .replace(/^Mensalidade (\S)/, (_, c) => c.toUpperCase()); // "Mensalidade em dia" vira "Em dia"
  const fundo = document.createElement("div");
  fundo.className = "sheet-fundo";
  fundo.innerHTML = `
    <div class="sheet info-sheet" role="dialog" aria-modal="true" aria-labelledby="info-titulo">
      <div class="info-topo">
        ${avatarHTML(a)}
        <div>
          <h2 id="info-titulo">${escapar(a.nome)}</h2>
          <div class="presenca ${estaOnline(a) ? "on" : ""}">${textoPresenca(a)}</div>
        </div>
      </div>
      <h3 class="info-secao">Dados pessoais</h3>
      <div class="card dados-lista">
        ${linha("Nome", escapar(a.nome))}
        ${linha("Matrícula", a.matricula ? escapar(a.matricula) : nada)}
        ${linha("E-mail", escapar(a.email))}
        ${linha("Celular", a.celular ? escapar(formatarCelular(a.celular)) : nada)}
        ${a.criadoEm ? linha("Aluno desde", escapar(new Date(a.criadoEm).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" }))) : ""}
      </div>
      <h3 class="info-secao">Mensalidade</h3>
      <div class="card dados-lista">
        ${linha("Vencimento", a.vencimento ? `<span id="info-vencimento">${escapar(vencimentoTela(a.vencimento))}</span>` : nada)}
        ${linha("Situação", tagPag ? escapar(tagPag) : nada)}
      </div>
      <h3 class="info-secao">Estudos</h3>
      <div class="card dados-lista">
        ${linha("Questões respondidas", numeroPt(a.respondidas || 0))}
        ${linha("Acertos", a.respondidas ? `${numeroPt(a.acertos)} (${pct}%)` : "–")}
        ${linha("Sequência de estudo", !a.sequencia?.dias ? "Sem sequência" : a.sequencia.dias === 1 ? "1 dia" : `${a.sequencia.dias} dias seguidos`)}
      </div>
      <h3 class="info-secao">Acesso</h3>
      <div class="card dados-lista">
        ${linha("Dados de acesso", a.acessoEnviado ? `Enviados ${escapar(dataHora(a.acessoEnviado.em))} (${POR_ENVIO[a.acessoEnviado.por] || "e-mail"})` : "Ainda não enviados")}
        ${linha("Último acesso", a.ultimoAcesso ? escapar(dataHora(a.ultimoAcesso)) : "Ainda não entrou")}
        ${linha("Aparelhos", `${aps.length} de ${limite}`)}
        ${aps.map((ap) => linha(escapar(ap.nome), escapar(dataHora(ap.ultimoAcesso)))).join("")}
      </div>
      <div class="sheet-acoes">
        <button type="button" class="btn btn-contorno" data-fechar-info>Fechar</button>
        <button type="button" class="btn btn-primario" data-editar-info>${icone("lapis")}Editar</button>
      </div>
    </div>`;
  const fechar = () => { document.removeEventListener("keydown", tecla); fundo.remove(); };
  const tecla = (e) => { if (e.key === "Escape") fechar(); };
  document.addEventListener("keydown", tecla);
  fundo.addEventListener("click", (e) => {
    if (e.target === fundo || e.target.closest("[data-fechar-info]")) return fechar();
    if (e.target.closest("[data-editar-info]")) { fechar(); abrirEditar(a); }
  });
  document.body.appendChild(fundo);
  fundo.querySelector("[data-fechar-info]").focus();
}

function abrirAparelhos(id) {
  const aluno = alunos.find((a) => a.id === id);
  if (!aluno) return;
  const limite = aluno.limiteAparelhos || LIMITE_APARELHOS;
  const lista = (aluno.aparelhos || []).slice().sort((x, y) => (y.ultimoAcesso || "").localeCompare(x.ultimoAcesso || ""));
  const fundo = document.createElement("div");
  fundo.className = "sheet-fundo";
  fundo.innerHTML = `
    <div class="sheet aparelhos-sheet" role="dialog" aria-modal="true" aria-labelledby="ap-titulo">
      <h2 id="ap-titulo">Aparelhos de ${escapar(aluno.nome.split(" ")[0])}</h2>
      <p class="dica" style="margin:-8px 0 14px">${lista.length} de ${limite} aparelhos usados. A conta só entra nos aparelhos desta lista. Para liberar um aparelho novo, gere um código e passe para o aluno.</p>
      <div class="codigo-ap" id="codigo-ap">
        <button type="button" class="btn btn-primario btn-bloco" data-gerar-codigo>${icone("chave")}Gerar código de liberação</button>
        ${aluno.codigoAtivoAte ? `<p class="dica codigo-ap-ativo">Já existe um código valendo até ${hora(aluno.codigoAtivoAte)}. Gerar outro cancela o anterior.</p>` : ""}
      </div>
      ${lista.length ? `<div class="lista">${lista.map((ap) => `
        <div class="item aparelho-item">
          <span class="icone-caixa">${icone(tipoDoAparelho(ap.nome))}</span>
          <div class="item-corpo">
            <div class="item-titulo">${escapar(ap.nome)}</div>
            <div class="item-sub">Primeiro acesso: ${dataHora(ap.primeiroAcesso)}</div>
            <div class="item-sub">Último acesso: ${dataHora(ap.ultimoAcesso)}</div>
          </div>
          <button type="button" class="btn btn-perigo btn-pequeno" data-remover-ap="${escapar(ap.id)}">${icone("lixeira")}Remover</button>
        </div>`).join("")}</div>`
        : `<div class="card vazio">Nenhum aparelho ainda. O primeiro aparelho em que ${escapar(aluno.nome.split(" ")[0])} entrar fica registrado.</div>`}
      <div class="sheet-acoes"><button type="button" class="btn btn-contorno" data-fechar-ap>Fechar</button></div>
    </div>`;
  const fechar = () => { document.removeEventListener("keydown", tecla); fundo.remove(); };
  const tecla = (e) => { if (e.key === "Escape") fechar(); };
  document.addEventListener("keydown", tecla);
  fundo.addEventListener("click", async (e) => {
    if (e.target === fundo || e.target.closest("[data-fechar-ap]")) return fechar();
    if (e.target.closest("[data-gerar-codigo]")) {
      try {
        const { codigo, expira } = await api.gerarCodigoAparelho(aluno.id);
        fundo.querySelector("#codigo-ap").innerHTML = `
          <div class="codigo-ap-caixa">
            <span class="codigo-ap-rotulo">Código de liberação</span>
            <strong class="codigo-ap-num" aria-label="${codigo.split("").join(" ")}">${codigo}</strong>
            <span class="codigo-ap-validade">Vale até ${hora(expira)} (15 minutos) e só uma vez</span>
          </div>
          <p class="dica codigo-ap-ativo">${escapar(aluno.nome.split(" ")[0])} digita esse código na tela de login do aparelho novo.${lista.length >= limite ? " Como a conta já está no limite, o aparelho usado há mais tempo sai da lista." : ""}</p>`;
        aluno.codigoAtivoAte = expira;
      } catch (err) { toast(err.message); }
      return;
    }
    const b = e.target.closest("[data-remover-ap]");
    if (!b) return;
    const ap = lista.find((x) => x.id === b.dataset.removerAp);
    const ok = await confirmar({
      icone: "celular", titulo: "Remover aparelho?", perigo: true,
      texto: `<b>${escapar(ap.nome)}</b> sai da conta de ${escapar(aluno.nome)}. Se estiver usando agora, será desconectado. A vaga fica livre para outro aparelho.`,
      botao: "Remover",
    });
    if (!ok) return;
    try {
      await api.removerAparelho(aluno.id, ap.id);
      fechar();
      toast("Aparelho removido");
      await carregarAlunos();
      abrirAparelhos(aluno.id);
    } catch (err) { toast(err.message); }
  });
  document.body.appendChild(fundo);
}

// Mensagem de confirmação da própria plataforma (no lugar da janelinha do navegador)
function confirmar({ icone: ic = "alerta", titulo, texto, botao = "Confirmar", perigo = false }) {
  return new Promise((ok) => {
    const fundo = document.createElement("div");
    fundo.className = "sheet-fundo";
    fundo.innerHTML = `
      <div class="sheet mensagem" role="alertdialog" aria-modal="true" aria-labelledby="msg-titulo" aria-describedby="msg-texto">
        <div class="mensagem-ico ${perigo ? "perigo" : ""}">${icone(ic)}</div>
        <h2 id="msg-titulo">${escapar(titulo)}</h2>
        <p id="msg-texto">${texto}</p>
        <div class="sheet-acoes">
          <button type="button" class="btn btn-contorno" data-r="0">Cancelar</button>
          <button type="button" class="btn ${perigo ? "btn-perigo-cheio" : "btn-primario"}" data-r="1">${escapar(botao)}</button>
        </div>
      </div>`;
    const fechar = (r) => { document.removeEventListener("keydown", tecla); fundo.remove(); ok(r); };
    const tecla = (e) => { if (e.key === "Escape") fechar(false); };
    fundo.addEventListener("click", (e) => {
      if (e.target === fundo) return fechar(false);
      const b = e.target.closest("[data-r]");
      if (b) fechar(b.dataset.r === "1");
    });
    document.addEventListener("keydown", tecla);
    document.body.appendChild(fundo);
    fundo.querySelector('[data-r="1"]').focus();
  });
}

iniciar();
