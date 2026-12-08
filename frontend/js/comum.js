// Partes usadas tanto pelo aluno quanto pelo admin: abas, perfil, ranking e zoom de imagem.

// Tema claro/escuro (salvo no navegador; o <head> de cada página já aplica antes de desenhar)
function temaAtual() { return document.documentElement.dataset.tema === "escuro" ? "escuro" : "claro"; }
function aplicarTema(tema) {
  if (tema === "escuro") document.documentElement.dataset.tema = "escuro";
  else delete document.documentElement.dataset.tema;
  try { localStorage.setItem("enem_tema", tema); } catch { /* sem armazenamento: vale só nesta visita */ }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = tema === "escuro" ? "#070d22" : "#0b1a45";
  document.querySelectorAll("[data-tema]").forEach((b) => { if (b.tagName === "BUTTON") b.classList.toggle("ativo", b.dataset.tema === tema); });
}

function plural(n, singular, pluralForma = singular + "s") {
  return `${n.toLocaleString("pt-BR")} ${n === 1 ? singular : pluralForma}`;
}

/* ---------------- Abas (menu de baixo / lateral) ---------------- */
let _aoTrocarAba = () => {};
function iniciarAbas(aoTrocar) {
  _aoTrocarAba = aoTrocar;
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => irPara(t.dataset.aba)));
}
function irPara(aba) {
  document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("ativa", x.dataset.aba === aba));
  document.querySelectorAll("[data-tela]").forEach((s) => s.classList.toggle("oculto", s.dataset.tela !== aba));
  window.scrollTo(0, 0);
  _aoTrocarAba(aba);
}

/* ---------------- Perfil ---------------- */
function linguaPreferida() {
  return localStorage.getItem("enem_lingua") || "ingles";
}
// Só aceita foto em imagem (data:image/... ou https); senão mostra a primeira letra do nome.
function fotoValida(foto) {
  return typeof foto === "string" && /^(data:image\/(png|jpe?g|webp);base64,|https:\/\/)/i.test(foto);
}
function avatarHTML(usuario, classe = "") {
  return fotoValida(usuario.foto)
    ? `<img class="avatar avatar-foto ${classe}" src="${escapar(usuario.foto)}" alt="">`
    : `<div class="avatar ${classe}">${escapar(usuario.nome.charAt(0).toUpperCase())}</div>`;
}
// Reduz a foto escolhida para 256x256 (recorte quadrado no centro), em JPEG.
// Abre a imagem escolhida e mostra o editor para o aluno ajustar o tamanho (zoom) e a posição.
// Devolve a foto recortada (quadrada, 320px) ou null se cancelar.
function prepararFoto(arquivo, moldura = "", pedirTermo = false) {
  return new Promise((ok, falha) => {
    if (!arquivo.type.startsWith("image/")) return falha(new Error("Escolha um arquivo de imagem"));
    if (arquivo.size > 8 * 1024 * 1024) return falha(new Error("Imagem muito grande (máx. 8 MB)"));
    const img = new Image();
    img.onload = () => editorFoto(img, moldura, pedirTermo).then(ok, falha).finally(() => URL.revokeObjectURL(img.src));
    img.onerror = () => falha(new Error("Não deu para abrir essa imagem"));
    img.src = URL.createObjectURL(arquivo);
  });
}

function editorFoto(img, moldura, pedirTermo = false) {
  return new Promise((ok) => {
    const fundo = document.createElement("div");
    fundo.className = "sheet-fundo";
    fundo.innerHTML = `
      <div class="sheet editor-foto" role="dialog" aria-modal="true" aria-labelledby="editor-foto-titulo">
        <h2 id="editor-foto-titulo">Ajustar foto</h2>
        <div class="editor-palco">
          <div class="editor-janela"><img alt="" draggable="false"></div>
          ${moldura ? `<img class="moldura-quadro" src="${escapar(moldura)}" alt="">` : ""}
        </div>
        <p class="dica editor-dica">Arraste a foto para mudar a posição.</p>
        <label class="editor-zoom">
          <span>Tamanho</span>
          <input type="range" min="1" max="4" step="0.01" value="1" aria-label="Tamanho da foto">
        </label>
        ${pedirTermo ? `
        <div class="termo-foto">
          <label class="termo-check"><input type="checkbox" id="termo-foto-ok">
            <span>Aceito que minha foto apareça no meu perfil e no ranking, para os alunos e a coordenação do cursinho.</span></label>
          <details class="termo-texto"><summary>Ler o termo</summary>
            <p>A foto fica visível só para quem tem login na plataforma (alunos e coordenação), no seu perfil e no ranking, junto com seu primeiro e segundo nome, sua patente e seus pontos. Ela não é mostrada fora da plataforma nem usada para outra coisa.</p>
            <p>Você pode tirar a foto quando quiser em Perfil, Informações pessoais, Foto: aí aparece só a letra do seu nome. Guardamos a data em que você aceitou este termo.</p>
          </details>
        </div>` : ""}
        <div class="sheet-acoes">
          <button type="button" class="btn btn-contorno" data-acao="cancelar">Cancelar</button>
          <button type="button" class="btn btn-primario" data-acao="salvar" ${pedirTermo ? "disabled" : ""}>Salvar foto</button>
        </div>
      </div>`;
    document.body.appendChild(fundo);
    const janela = fundo.querySelector(".editor-janela");
    const foto = janela.querySelector("img");
    const zoom = fundo.querySelector('input[type="range"]');
    foto.src = img.src;

    const W = () => janela.clientWidth;
    let escala = 0, x = 0, y = 0;
    const base = () => W() / Math.min(img.width, img.height);
    const limitar = () => {
      const w = W(), dw = img.width * escala, dh = img.height * escala;
      x = Math.min(0, Math.max(w - dw, x));
      y = Math.min(0, Math.max(w - dh, y));
    };
    const desenhar = () => {
      limitar();
      foto.style.width = img.width * escala + "px";
      foto.style.height = img.height * escala + "px";
      foto.style.transform = `translate(${x}px, ${y}px)`;
    };
    const mudarZoom = (z) => {
      const w = W(), nova = base() * z;
      // mantém o centro da janela no mesmo ponto da foto
      const cx = (w / 2 - x) / escala, cy = (w / 2 - y) / escala;
      escala = nova; x = w / 2 - cx * nova; y = w / 2 - cy * nova;
      desenhar();
    };
    escala = base();
    x = (W() - img.width * escala) / 2; y = (W() - img.height * escala) / 2;
    desenhar();

    zoom.addEventListener("input", () => mudarZoom(+zoom.value));
    janela.addEventListener("wheel", (e) => {
      e.preventDefault();
      zoom.value = Math.min(4, Math.max(1, +zoom.value - e.deltaY * 0.002));
      mudarZoom(+zoom.value);
    }, { passive: false });

    // Arrastar (mouse e dedo); com dois dedos dá para dar zoom
    const dedos = new Map();
    let pinca = 0, zoomInicio = 1;
    janela.addEventListener("pointerdown", (e) => {
      janela.setPointerCapture(e.pointerId);
      dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (dedos.size === 2) {
        const [a, b] = [...dedos.values()];
        pinca = Math.hypot(a.x - b.x, a.y - b.y); zoomInicio = +zoom.value;
      }
    });
    janela.addEventListener("pointermove", (e) => {
      const antes = dedos.get(e.pointerId);
      if (!antes) return;
      dedos.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (dedos.size === 2 && pinca) {
        const [a, b] = [...dedos.values()];
        zoom.value = Math.min(4, Math.max(1, zoomInicio * Math.hypot(a.x - b.x, a.y - b.y) / pinca));
        mudarZoom(+zoom.value);
      } else if (dedos.size === 1) {
        x += e.clientX - antes.x; y += e.clientY - antes.y;
        desenhar();
      }
    });
    const soltar = (e) => { dedos.delete(e.pointerId); if (dedos.size < 2) pinca = 0; };
    janela.addEventListener("pointerup", soltar);
    janela.addEventListener("pointercancel", soltar);

    const fechar = (resultado) => {
      document.removeEventListener("keydown", tecla);
      fundo.remove();
      ok(resultado);
    };
    const tecla = (e) => { if (e.key === "Escape") fechar(null); };
    document.addEventListener("keydown", tecla);
    fundo.addEventListener("click", (e) => { if (e.target === fundo) fechar(null); });
    fundo.querySelector('[data-acao="cancelar"]').addEventListener("click", () => fechar(null));
    fundo.querySelector('[data-acao="salvar"]').addEventListener("click", () => {
      const c = document.createElement("canvas"), lado = W() / escala;
      c.width = c.height = 320;
      c.getContext("2d").drawImage(img, -x / escala, -y / escala, lado, lado, 0, 0, 320, 320);
      fechar(c.toDataURL("image/jpeg", 0.85));
    });
    const termo = fundo.querySelector("#termo-foto-ok");
    termo?.addEventListener("change", () => { fundo.querySelector('[data-acao="salvar"]').disabled = !termo.checked; });
    (termo || fundo.querySelector('[data-acao="salvar"]')).focus();
  });
}

// "10/01/2027 (todo dia 10)": a data do próximo vencimento e o dia em que vence todo mês
// Linha "Foto" em Informações pessoais: se tem foto e quando aceitou o termo
function textoFoto(u) {
  if (!fotoValida(u.foto)) return "Sem foto";
  return u.termoFoto?.em ? `No perfil e no ranking (termo aceito em ${new Date(u.termoFoto.em).toLocaleDateString("pt-BR")})` : "No perfil e no ranking";
}

function textoVencimento(iso) {
  const d = dataLocal(iso);
  return `${d.toLocaleDateString("pt-BR")} (todo dia ${d.getDate()})`;
}
// Na tela: "(todo dia 10)" nunca quebra no meio (no e-mail fica o texto normal)
function vencimentoTela(iso) {
  return textoVencimento(iso).replace(/\(.*\)/, (m) => m.replace(/ /g, "\u00a0"));
}

// Enquanto digita o celular, já mostra no formato (11) 98765-4321
function mascaraCelular(input) {
  input.addEventListener("input", () => {
    const d = input.value.replace(/\D/g, "").slice(0, 11);
    input.value = d.length > 10 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
      : d.length > 6 ? `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
      : d.length > 2 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : d.length ? `(${d}` : "";
  });
}

function montarPerfil(el, usuario, { mostrarLingua = false } = {}) {
  const aluno = usuario.papel === "aluno";
  // Linha de menu (estilo aplicativo): ícone, título, valor atual e seta
  const item = (attrs, ic, titulo, sub = "", idSub = "", cls = "") => `
    <button type="button" class="menu-item ${cls}" ${attrs}>
      <span class="menu-ico">${icone(ic)}</span>
      <span class="menu-txt"><b>${titulo}</b>${sub || idSub ? `<small ${idSub ? `id="${idSub}"` : ""}>${sub}</small>` : ""}</span>
      <span class="menu-seta">${icone("seta")}</span>
    </button>`;
  const sub = (id, titulo, conteudo) => `
    <div class="perfil-sub oculto" data-sub="${id}">
      <div class="sub-topo">
        <button type="button" class="btn-voltar" data-voltar aria-label="Voltar">${icone("voltar")}</button>
        <h2>${titulo}</h2>
      </div>
      ${conteudo}
    </div>`;
  const nomeTema = () => (temaAtual() === "escuro" ? "Escuro" : "Claro");

  el.innerHTML = `
    <div class="perfil-menu">
      <div class="card perfil">
        <div class="perfil-foto">
          ${avatarHTML(usuario)}
          <label class="perfil-trocar-foto" title="Trocar foto">${icone("imagem")}<span class="sr-only">Trocar foto</span>
            <input type="file" accept="image/*" id="input-foto" hidden>
          </label>
          <img class="moldura-quadro oculto" id="moldura-quadro" alt="">
        </div>
        <h2 id="perfil-nome">${escapar(aluno ? nomeCurto(usuario.nome) : usuario.nome)}</h2>
        ${aluno ? `<div id="perfil-seq"></div>` : ""}
        ${aluno && usuario.matricula ? `<p class="perfil-matricula">Matrícula: ${escapar(usuario.matricula)}</p>` : ""}
        ${mostrarLingua ? `<p class="perfil-matricula">Língua estrangeira: <span id="perfil-lingua">${escapar(LINGUAS[linguaPreferida()] || "")}</span></p>` : ""}
        <p class="perfil-matricula" id="perfil-email">${escapar(usuario.email)}</p>
        ${aluno ? `<div class="perfil-selos" id="perfil-selos"></div>
        <div class="patente-progresso oculto" id="patente-progresso">
          <div class="barra"><span id="patente-barra"></span></div>
          <div class="patente-legenda" id="patente-legenda"></div>
        </div>` : ""}
        <div id="foto-alerta" class="alerta erro oculto" style="margin-top:12px"></div>
      </div>

      ${aluno ? `
      <div class="stats perfil-resumo">
        <div class="stat"><div class="valor" id="p-total">–</div><div class="rotulo">Questões</div></div>
        <div class="stat"><div class="valor" id="p-pontos">–</div><div class="rotulo">Pontos</div></div>
        <div class="stat"><div class="valor" id="p-taxa">–</div><div class="rotulo">Acerto</div></div>
        <div class="stat"><div class="valor" id="p-posicao">–</div><div class="rotulo">Posição</div></div>
      </div>
      <div id="perfil-pagamento" class="oculto" role="status"></div>
      <div class="menu-grupo">
        <h3 class="menu-titulo">Meus estudos</h3>
        <div class="card menu-lista">
          ${item('id="btn-detalhes"', "desempenho", "Desempenho por matéria", "Acertos em cada área e assunto")}
          ${item('data-abrir="historico"', "questoes", "Histórico de questões", "O que você acertou e errou")}
          ${item('data-abrir="patentes"', "ranking", "Patentes", "Carregando…", "menu-patente")}
        </div>
      </div>` : ""}

      <div class="menu-grupo">
      <h3 class="menu-titulo">Configurações</h3>
      <div class="card menu-lista">
        ${item('data-abrir="dados"', "perfil", "Informações pessoais", aluno ? "Nome, e-mail, celular e matrícula" : "Nome e e-mail")}
        ${mostrarLingua ? item('data-abrir="lingua"', "linguagens", "Língua estrangeira", escapar(LINGUAS[linguaPreferida()] || ""), "menu-lingua") : ""}
        ${item('data-abrir="aparencia"', temaAtual() === "escuro" ? "lua" : "sol", "Aparência", nomeTema(), "menu-tema")}
        ${usuario.papel === "admin" ? item('data-abrir="senha"', "cadeado", "Senha", "Trocar a senha") : ""}
      </div>
      </div>

      <div class="card menu-lista menu-sair-lista">
        <button type="button" class="menu-item menu-sair" id="btn-sair">
          <span class="menu-ico">${icone("sair")}</span>
          <span class="menu-txt"><b>Sair da conta</b></span>
        </button>
      </div>
    </div>

    ${aluno ? sub("historico", "Histórico de questões", `<div id="historico-q"></div>`) : ""}

    ${aluno ? sub("patentes", "Patentes", `
      <div class="card">
        <div id="patentes-lista"><div class="carregando"><span class="spinner"></span>Carregando...</div></div>
      </div>`) : ""}

    ${sub("aparencia", "Aparência", `
      <div class="card">
        <div class="segmentado segmentado-tema" role="group" aria-label="Tema">
          <button type="button" data-tema="claro" class="${temaAtual() === "claro" ? "ativo" : ""}">${icone("sol")}Claro</button>
          <button type="button" data-tema="escuro" class="${temaAtual() === "escuro" ? "ativo" : ""}">${icone("lua")}Escuro</button>
        </div>
      </div>`)}

    ${mostrarLingua ? sub("lingua", "Língua estrangeira", `
      <div class="card">
        <p class="dica" style="margin-bottom:12px">Vale para as questões 1 a 5 de Linguagens.</p>
        <div class="segmentado" id="seg-lingua">
          ${Object.entries(LINGUAS).map(([v, n]) =>
            `<button type="button" data-valor="${v}" class="${linguaPreferida() === v ? "ativo" : ""}">${n}</button>`).join("")}
        </div>
      </div>`) : ""}

    ${sub("dados", "Informações pessoais", `
      <div class="card dados-lista">
        ${[
          ["Nome", `<span id="dados-nome">${escapar(usuario.nome)}</span>`],
          ["E-mail", `<span id="dados-email">${escapar(usuario.email)}</span>`],
          aluno ? ["Celular", `<span id="dados-celular">${usuario.celular ? escapar(formatarCelular(usuario.celular)) : "Não informado"}</span>
            <button type="button" class="btn-link" id="btn-celular">${usuario.celular ? "Alterar" : "Adicionar"}</button>`] : null,
          aluno ? ["Foto", `<span id="dados-foto">${textoFoto(usuario)}</span>
            <button type="button" class="btn-link ${usuario.foto ? "" : "oculto"}" id="btn-remover-foto">Remover</button>`] : null,
          aluno && usuario.matricula ? ["Matrícula", escapar(usuario.matricula)] : null,
          mostrarLingua ? ["Língua estrangeira", `<span id="dados-lingua">${escapar(LINGUAS[linguaPreferida()] || "")}</span>`] : null,
          aluno ? ["Vencimento da mensalidade", `<span id="dados-vencimento">${usuario.vencimento ? escapar(vencimentoTela(usuario.vencimento)) : "–"}</span>`] : null,
          usuario.criadoEm ? [aluno ? "Aluno desde" : "Conta criada em", escapar(new Date(usuario.criadoEm).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" }))] : null,
        ].filter(Boolean).map(([rotulo, valor]) => `<div class="dados-linha"><span>${rotulo}</span><b>${valor}</b></div>`).join("")}
      </div>
      ${aluno ? `<form class="card dados-celular-form oculto" id="form-celular" novalidate>
        <div id="celular-alerta" class="alerta erro oculto"></div>
        <div class="campo">
          <label for="campo-celular">Seu celular</label>
          <input type="tel" id="campo-celular" inputmode="tel" autocomplete="tel" placeholder="(11) 98765-4321" maxlength="16">
        </div>
        <div class="sheet-acoes">
          <button type="button" class="btn btn-contorno" id="celular-cancelar">Cancelar</button>
          <button type="submit" class="btn btn-primario">Salvar</button>
        </div>
      </form>
      <p class="dica dados-dica">O celular você mesmo pode mudar. Algum outro dado errado? Fale com a coordenação para corrigir.</p>` : ""}`)}

    ${usuario.papel === "admin" ? sub("senha", "Senha", `
      <div class="card">
        <div id="senha-alerta" class="alerta oculto"></div>
        <form id="form-senha" novalidate>
          <div class="campo">
            <label for="senha-atual">Senha atual</label>
            <input type="password" id="senha-atual" autocomplete="current-password">
          </div>
          <div class="campo">
            <label for="senha-nova">Nova senha</label>
            <input type="password" id="senha-nova" autocomplete="new-password" placeholder="mín. 6 caracteres">
          </div>
          <button class="btn btn-contorno btn-bloco" type="submit">Salvar nova senha</button>
        </form>
      </div>`) : ""}`;

  // Navegação entre o menu e as telas internas (o botão voltar do celular também funciona)
  const mostrar = (id) => {
    if (id && !el.querySelector(`.perfil-sub[data-sub="${CSS.escape(id)}"]`)) id = null; // tela que não existe: volta ao menu
    el.querySelector(".perfil-menu").classList.toggle("oculto", !!id);
    el.querySelectorAll(".perfil-sub").forEach((s) => s.classList.toggle("oculto", s.dataset.sub !== id));
    window.scrollTo(0, 0);
  };
  el.querySelectorAll("[data-abrir]").forEach((b) => b.addEventListener("click", () => {
    mostrar(b.dataset.abrir);
    history.pushState({ perfilSub: b.dataset.abrir }, "");
  }));
  el.querySelectorAll("[data-voltar]").forEach((b) => b.addEventListener("click", () => {
    if (history.state?.perfilSub) history.back(); else mostrar(null);
  }));
  if (history.state?.perfilSub) history.replaceState(null, ""); // ao recarregar, começa no menu
  window.addEventListener("popstate", (e) => mostrar(e.state?.perfilSub || null));
  // Tocar de novo na aba Perfil volta para o menu
  document.querySelectorAll('.tab[data-aba="perfil"]').forEach((t) => t.addEventListener("click", () => mostrar(null)));

  el.querySelectorAll(".segmentado-tema button").forEach((b) => b.addEventListener("click", () => {
    el.querySelector("#menu-tema").textContent = b.dataset.tema === "escuro" ? "Escuro" : "Claro";
    el.querySelector('[data-abrir="aparencia"] .menu-ico').innerHTML = icone(b.dataset.tema === "escuro" ? "lua" : "sol");
  }));
  el.querySelectorAll(".segmentado-tema button").forEach((b) => b.addEventListener("click", () => aplicarTema(b.dataset.tema)));

  el.querySelector("#input-foto").addEventListener("change", async (e) => {
    const arquivo = e.target.files[0];
    const alerta = el.querySelector("#foto-alerta");
    e.target.value = "";
    if (!arquivo) return;
    alerta.classList.add("oculto");
    try {
      const quadro = el.querySelector("#moldura-quadro");
      const pedirTermo = aluno && usuario.termoFoto?.versao !== TERMO_FOTO_VERSAO;
      const recortada = await prepararFoto(arquivo, quadro && !quadro.classList.contains("oculto") ? quadro.getAttribute("src") : "", pedirTermo);
      if (!recortada) return;
      const atualizado = await api.trocarFoto(recortada, pedirTermo);
      Object.assign(usuario, atualizado);
      fotoMudou();
    } catch (err) {
      alerta.textContent = err.message;
      alerta.classList.remove("oculto");
    }
  });

  function fotoMudou() {
    el.querySelector(".perfil-foto .avatar").outerHTML = avatarHTML(usuario);
    const df = el.querySelector("#dados-foto");
    if (df) {
      df.textContent = textoFoto(usuario);
      el.querySelector("#btn-remover-foto").classList.toggle("oculto", !usuario.foto);
    }
    document.dispatchEvent(new CustomEvent("foto-mudou"));
  }
  el.querySelector("#btn-remover-foto")?.addEventListener("click", async () => {
    try {
      const atualizado = await api.removerFoto();
      delete usuario.foto;
      Object.assign(usuario, atualizado);
      fotoMudou();
      toast("Foto removida");
    } catch (err) { toast(err.message || "Não foi possível remover a foto"); }
  });

  el.querySelector("#btn-detalhes")?.addEventListener("click", () => irPara("detalhes"));
  el.querySelector('[data-abrir="historico"]')?.addEventListener("click", () => {
    if (typeof montarHistorico === "function") montarHistorico(el.querySelector("#historico-q"));
  });
  if (aluno) carregarResumoPerfil(el, usuario);

  el.querySelector("#btn-sair").addEventListener("click", sair);

  // Celular (Informações pessoais): o próprio aluno adiciona ou altera
  const formCel = el.querySelector("#form-celular");
  if (formCel) {
    const campo = formCel.querySelector("#campo-celular"), alertaCel = formCel.querySelector("#celular-alerta");
    mascaraCelular(campo);
    const abrirCel = (abrir) => {
      formCel.classList.toggle("oculto", !abrir);
      el.querySelector("#btn-celular").classList.toggle("oculto", abrir);
      alertaCel.classList.add("oculto");
      if (abrir) { campo.value = formatarCelular(usuario.celular || ""); campo.focus(); }
    };
    el.querySelector("#btn-celular").addEventListener("click", () => abrirCel(true));
    formCel.querySelector("#celular-cancelar").addEventListener("click", () => abrirCel(false));
    formCel.addEventListener("submit", async (e) => {
      e.preventDefault();
      try {
        const atualizado = await api.trocarCelular(campo.value);
        usuario.celular = atualizado.celular || "";
        el.querySelector("#dados-celular").textContent = usuario.celular ? formatarCelular(usuario.celular) : "Não informado";
        el.querySelector("#btn-celular").textContent = usuario.celular ? "Alterar" : "Adicionar";
        abrirCel(false);
      } catch (err) {
        alertaCel.textContent = err.message;
        alertaCel.classList.remove("oculto");
      }
    });
  }
  el.querySelectorAll("#seg-lingua button").forEach((b) => b.addEventListener("click", () => {
    localStorage.setItem("enem_lingua", b.dataset.valor);
    el.querySelector("#menu-lingua").textContent = LINGUAS[b.dataset.valor] || "";
    el.querySelector("#perfil-lingua").textContent = LINGUAS[b.dataset.valor] || "";
    el.querySelector("#dados-lingua").textContent = LINGUAS[b.dataset.valor] || "";
    el.querySelectorAll("#seg-lingua button").forEach((x) => x.classList.toggle("ativo", x === b));
    document.dispatchEvent(new CustomEvent("lingua-mudou"));
  }));
  el.querySelector("#form-senha")?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const alerta = el.querySelector("#senha-alerta");
    try {
      await api.trocarSenha({
        atual: el.querySelector("#senha-atual").value,
        nova: el.querySelector("#senha-nova").value,
      });
      e.target.reset();
      alerta.className = "alerta ok";
      alerta.textContent = "Senha alterada.";
    } catch (err) {
      alerta.className = "alerta erro";
      alerta.textContent = err.message;
    }
  });
}

/* ---------------- Patentes ----------------
   Cada patente (menos Mestre) tem 3 níveis: I, II e III. A moldura da foto é a da patente. */
const PATENTES = [
  { id: "bronze", nome: "Bronze", min: 0 },
  { id: "prata", nome: "Prata", min: 500 },
  { id: "ouro", nome: "Ouro", min: 1500 },
  { id: "platina", nome: "Platina", min: 3500 },
  { id: "diamante", nome: "Diamante", min: 7000 },
  { id: "mestre", nome: "Mestre", min: 12000 },
];
function patenteDe(pontos) {
  let i = PATENTES.length - 1;
  while (i > 0 && pontos < PATENTES[i].min) i--;
  const p = PATENTES[i], prox = PATENTES[i + 1];
  if (!prox) return { ...p, nivel: "", titulo: p.nome, inicio: p.min, fim: null, proximo: null };
  const passo = (prox.min - p.min) / 3;
  const n = Math.min(2, Math.floor((pontos - p.min) / passo));
  const inicio = Math.round(p.min + n * passo), fim = Math.round(p.min + (n + 1) * passo);
  const proximo = n < 2 ? `${p.nome} ${["I", "II", "III"][n + 1]}` : `${prox.nome}${prox.id === "mestre" ? "" : " I"}`;
  return { ...p, nivel: ["I", "II", "III"][n], titulo: `${p.nome} ${["I", "II", "III"][n]}`, inicio, fim, proximo };
}
// Moldura animada da patente (img/molduras/Bronze-I.svg ... Mestre-I.svg)
function molduraSrc(pontos) {
  const p = patenteDe(pontos);
  return `img/molduras/${p.nome}-${p.nivel || "I"}.svg`;
}
function numeroPt(n) { return n.toLocaleString("pt-BR"); }
// Tabela com os pontos de cada nível (I, II, III) de cada patente
function niveisPatentes() {
  const niveis = [];
  PATENTES.forEach((p, i) => {
    const prox = PATENTES[i + 1];
    if (!prox) return niveis.push({ id: p.id, titulo: p.nome, min: p.min });
    const passo = (prox.min - p.min) / 3;
    ["I", "II", "III"].forEach((n, k) => niveis.push({ id: p.id, titulo: `${p.nome} ${n}`, min: Math.round(p.min + k * passo) }));
  });
  return niveis;
}
function htmlTabelaPatentes(pontos) {
  const niveis = niveisPatentes();
  const atual = niveis.filter((n) => pontos >= n.min).length - 1;
  return PATENTES.map((p) => `
    <div class="patente-linha">
      <span class="selo-patente moldura-${p.id}">${icone("ranking")}${escapar(p.nome)}</span>
      <span class="patente-niveis">${niveis.map((n, i) => n.id !== p.id ? "" : `
        <span class="patente-nivel ${i < atual ? "feito" : i === atual ? "atual" : ""}">
          <small>${escapar(n.titulo.replace(p.nome, "").trim() || "Única")}</small>${numeroPt(n.min)}
        </span>`).join("")}</span>
    </div>`).join("") +
    `<p class="dica patente-dica">Acerto vale 10, 15 ou 20 pontos (questão fácil, média ou difícil) e erro vale 2. Cada questão só conta uma vez.</p>`;
}

async function carregarResumoPerfil(el, usuario) {
  try {
    const [hist, ranking] = await Promise.all([api.historico(), api.ranking()]);
    const acertos = hist.filter((r) => r.correta).length;
    el.querySelector("#p-total").textContent = hist.length.toLocaleString("pt-BR");
    el.querySelector("#p-taxa").textContent = hist.length ? Math.round((acertos / hist.length) * 100) + "%" : "–";
    el.querySelector("#perfil-seq").innerHTML = seloSequencia(sequenciaDe(hist), true); // só o foguinho e os dias, no canto do cartão
    const pos = ranking.findIndex((a) => a.id === usuario.id);
    el.querySelector("#p-posicao").textContent = pos >= 0 && hist.length ? pos + 1 + "º" : "–";
    // Patente (pela pontuação) e moldura da foto
    const pontos = pontosDe(hist), pat = patenteDe(pontos);
    el.querySelector("#p-pontos").textContent = numeroPt(pontos);
    const foto = el.querySelector(".perfil-foto");
    foto.classList.add("moldura-img");
    const quadro = el.querySelector("#moldura-quadro");
    quadro.src = molduraSrc(pontos);
    quadro.classList.remove("oculto");
    el.querySelector("#perfil-selos").innerHTML =
      `<span class="selo-patente moldura-${pat.id}">${icone("ranking")}${escapar(pat.titulo)}</span>` +
      (hist.length && pos >= 0 && pos < 3 ? `<span class="selo-top">${pos + 1}º no ranking</span>` : "");
    const prog = el.querySelector("#patente-progresso");
    prog.classList.remove("oculto");
    if (pat.fim) {
      el.querySelector("#patente-barra").dataset.pct = Math.round(((pontos - pat.inicio) / (pat.fim - pat.inicio)) * 100);
      el.querySelector("#patente-legenda").innerHTML =
        `<b>${numeroPt(pontos)}</b> / ${numeroPt(pat.fim)} pontos · faltam <b>${numeroPt(pat.fim - pontos)}</b> para <b class="sem-quebra">${escapar(pat.proximo)}</b>`;
    } else {
      el.querySelector("#patente-barra").dataset.pct = 100;
      el.querySelector("#patente-legenda").innerHTML = `<b>${numeroPt(pontos)}</b> pontos · patente máxima`;
    }
    animarBarras(prog);
    el.querySelector("#patentes-lista").innerHTML = htmlTabelaPatentes(pontos);
    const menuPat = el.querySelector("#menu-patente");
    if (menuPat) menuPat.textContent = `${pat.titulo} · ${numeroPt(pontos)} pontos`;
  } catch { /* resumo é só informativo */ }
}

/* ---------------- Ranking ---------------- */
async function montarRanking(el, meuId) {
  el.innerHTML = `<div class="carregando"><span class="spinner"></span>Carregando...</div>`;
  let lista;
  try { lista = await api.ranking(); }
  catch (err) { el.innerHTML = `<div class="card vazio">${escapar(err.message)}</div>`; return; }

  if (!lista.length) {
    el.innerHTML = `<div class="card vazio">Nenhum aluno no ranking.</div>`;
    return;
  }
  const top = lista.slice(0, 3);
  const ordemPodio = [top[1], top[0], top[2]].filter(Boolean);
  const minhaPos = lista.findIndex((a) => a.id === meuId);

  el.innerHTML = `
    ${minhaPos >= 0 ? `
      <div class="minha-posicao">
        <div class="pos-num">${minhaPos + 1}º</div>
        <div><b>Sua posição</b><br><span>${numeroPt(lista[minhaPos].pontos)} pontos · ${escapar(patenteDe(lista[minhaPos].pontos).titulo)}</span></div>
      </div>` : ""}
    <div class="podio">
      ${ordemPodio.map((a) => {
        const pos = lista.indexOf(a);
        return `
          <div class="podio-item p${pos + 1} ${a.id === meuId ? "eu" : ""}">
            <div class="moldura-img">${avatarHTML(a)}<img class="moldura-quadro" src="${molduraSrc(a.pontos)}" alt=""></div>
            <div class="podio-nome">${escapar(a.nome.split(" ")[0])}</div>
            <div class="podio-pts">${numeroPt(a.pontos)} pts</div>
            <div class="podio-base">${pos + 1}º</div>
          </div>`;
      }).join("")}
    </div>
    <div class="lista">
      ${lista.map((a, i) => `
        <div class="item ranking-item ${a.id === meuId ? "eu" : ""}">
          <div class="rank-pos rank-${i + 1}">${i + 1}º</div>
          <div class="moldura-img rank-foto">${avatarHTML(a)}<img class="moldura-quadro" src="${molduraSrc(a.pontos)}" alt=""></div>
          <div class="item-corpo">
            <div class="item-titulo">${escapar(a.nome)}${a.id === meuId ? ' <span class="tag tag-matematica">você</span>' : ""}</div>
            <div class="item-sub"><span class="tag-patente moldura-${patenteDe(a.pontos).id}">${escapar(patenteDe(a.pontos).titulo)}</span> ${plural(a.respondidas, "respondida")} · ${a.taxa}% de acerto</div>
          </div>
          <div class="rank-pts">${numeroPt(a.pontos)}<small>pontos</small></div>
        </div>`).join("")}
    </div>`;
}

/* ---------------- Zoom de imagem (toque para ampliar) ---------------- */
document.addEventListener("click", (e) => {
  const img = e.target.closest(".questao-img, .alt-img");
  if (!img || img.closest(".alternativa:not(:disabled)")) return;
  const fundo = document.createElement("div");
  fundo.className = "zoom-fundo";
  fundo.innerHTML = `<img src="${img.src}" alt="Imagem ampliada"><button class="zoom-fechar" aria-label="Fechar">${icone("x")}</button>`;
  fundo.addEventListener("click", () => fundo.remove());
  document.body.appendChild(fundo);
});

/* ---------------- Explicação da questão ---------------- */
// Texto puro: escapado e com as quebras de linha mantidas (nada de HTML)
function textoComQuebras(t) {
  return escapar(t).split(/\n{2,}/).map((p) => `<p>${p.replace(/\n/g, "<br>")}</p>`).join("");
}
function htmlExplicacao(texto) {
  return `
    <div class="explicacao">
      <span class="explicacao-rotulo">${icone("explicacao")}Explicação</span>
      <div class="explicacao-texto">${textoComQuebras(texto)}</div>
    </div>`;
}

/* Altura do topo fixo (celular): o conteúdo começa logo abaixo dele */
(function () {
  const topo = document.querySelector("body > .topo");
  if (!topo) return;
  const medir = () => document.documentElement.style.setProperty("--topo-h", topo.offsetHeight + "px");
  medir();
  if ("ResizeObserver" in window) new ResizeObserver(medir).observe(topo);
  else window.addEventListener("resize", medir);
})();

/* ---------------- Animação das porcentagens e das barras ---------------- */
// A barra cresce do zero e vai trocando de cor conforme aumenta (vermelho → laranja → dourado → verde),
// com um brilho correndo e a ponta pulsando (como as molduras). Só começa quando aparece na tela.
const SEM_MOVIMENTO = matchMedia("(prefers-reduced-motion: reduce)").matches;
const CORES_PCT = [[0, [225, 29, 72]], [35, [249, 115, 22]], [55, [245, 179, 1]], [75, [132, 204, 22]], [100, [22, 163, 74]]];
function corDoPct(p) {
  p = Math.max(0, Math.min(100, p));
  for (let i = 1; i < CORES_PCT.length; i++) {
    const [p1, c1] = CORES_PCT[i], [p0, c0] = CORES_PCT[i - 1];
    if (p <= p1) {
      const t = (p - p0) / (p1 - p0);
      return `rgb(${c0.map((v, k) => Math.round(v + (c1[k] - v) * t)).join(",")})`;
    }
  }
  return "rgb(22,163,74)";
}
const suave = (t) => 1 - Math.pow(1 - t, 3);
function animar(dur, passo) {
  if (SEM_MOVIMENTO) { passo(1); return; }
  const ini = performance.now();
  let fim = false;
  const quadro = (agora) => { if (fim) return; const t = Math.min(1, (agora - ini) / dur); passo(suave(t)); if (t < 1) requestAnimationFrame(quadro); else fim = true; };
  requestAnimationFrame(quadro);
  // Aba em segundo plano não desenha quadros: garante o valor final mesmo assim
  setTimeout(() => { if (!fim) { fim = true; passo(1); } }, dur + 400);
}
const vigia = "IntersectionObserver" in window ? new IntersectionObserver((itens) => {
  itens.forEach((it) => { if (it.isIntersecting) { vigia.unobserve(it.target); it.target._animar?.(); } });
}, { threshold: 0.2 }) : null;
function quandoAparecer(el, fn) {
  if (!vigia) return fn();
  el._animar = fn; vigia.observe(el);
}
function pintarBarra(span, pct) {
  const cor = corDoPct(pct);
  span.style.width = pct + "%";
  span.style.setProperty("--cor", cor);
  span.style.background = `linear-gradient(90deg, ${corDoPct(pct * 0.55)}, ${cor})`;
}
// Barras com <span data-pct="73"> dentro de raiz
function animarBarras(raiz) {
  raiz.querySelectorAll(".barra > span[data-pct]").forEach((span, i) => {
    const alvo = Number(span.dataset.pct) || 0;
    span.classList.add("barra-viva");
    pintarBarra(span, 0);
    quandoAparecer(span, () => setTimeout(() => animar(1100, (t) => pintarBarra(span, alvo * t)), i * 90));
  });
}
// Números que contam do zero: <span data-contar="73" data-sufixo="%">
function animarNumeros(raiz) {
  raiz.querySelectorAll("[data-contar]").forEach((el) => {
    const alvo = Number(el.dataset.contar) || 0, suf = el.dataset.sufixo || "";
    el.textContent = "0" + suf;
    quandoAparecer(el, () => animar(1000, (t) => { el.textContent = Math.round(alvo * t) + suf; }));
  });
}
// Anel de acerto: enche e muda de cor junto com o número de dentro
function animarAnel(anel, pct, texto) {
  anel.classList.add("anel-vivo");
  const pinta = (v) => { anel.style.setProperty("--p", v); anel.style.setProperty("--cor", corDoPct(v)); if (texto) texto.textContent = Math.round(v) + "%"; };
  pinta(0);
  quandoAparecer(anel, () => animar(1200, (t) => pinta(pct * t)));
}

/* ---------------- Sequência de estudo (foguinho) ---------------- */
// Começa fraco e vai crescendo com os dias seguidos; em alguns marcos muda de cor.
const NIVEIS_FOGO = [[30, 5], [15, 4], [7, 3], [3, 2], [1, 1], [0, 0]]; // [a partir de X dias, nível]
function nivelFogo(dias) { return NIVEIS_FOGO.find(([min]) => dias >= min)[1]; }
function svgFogo() {
  return `<svg class="fogo" viewBox="0 0 64 80" aria-hidden="true"><g class="fogo-chama">
    <path class="fogo-fora" d="M32 4c4 12 18 20 20 38 2 18-9 32-20 32S10 62 12 46c1-10 7-14 9-22 3 6 2 12 6 14 2-12-1-22 5-34z"/>
    <path class="fogo-dentro" d="M32 36c3 7 10 11 10 22 0 9-5 14-10 14s-10-5-10-13c0-6 4-8 5-13 2 4 2 7 4 8 0-7-1-12 1-18z"/></g></svg>`;
}
// Selo: foguinho + dias. "curto" (lista do admin) sem o nome.
function seloSequencia(seq, curto = false) {
  const { dias = 0, esperando = false } = seq || {};
  const dica = !dias ? "Sem sequência: responda uma questão para acender"
    : esperando ? `${plural(dias, "dia")} seguidos · responda hoje para não perder` : `${plural(dias, "dia")} seguidos`;
  return `<span class="seq-selo fogo-n${nivelFogo(dias)} ${esperando ? "esperando" : ""}" title="Sequência de estudo: ${dica}">
    ${svgFogo()}<b>${dias}</b>${curto ? "" : `<span class="seq-nome">Sequência de estudo</span>`}</span>`;
}
