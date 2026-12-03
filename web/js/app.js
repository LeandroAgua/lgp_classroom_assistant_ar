/* app.js — router e ecrãs.
   Os identificadores E01..E10 referem-se ao inventário de ecrãs da Fase II.
   O âmbito acompanha o protótipo: não há reconhecimento de LGP nesta versão,
   a pergunta é escrita. Ver camera.js. */

import { store } from "./store.js";
import { SEED, GUIAO_SIMULACAO } from "./seed.js";
import { indexar, marcar, escapar, encontrar } from "./glossary.js";
import { pontuar, acordo, incerteza } from "./legenda.js";
import { criarASR, asrDisponivel, asrNativo, verificarMicrofone, verificarRede } from "./asr.js";
import { falar, parar as pararFala, ttsDisponivel } from "./tts.js";
import * as IA from "./ai.js";
import { criarCamara } from "./camera.js";
import { AMOSTRAS, amostra } from "./amostras.js";
import * as MAT from "./materiais.js";
import * as LGP from "./lgp.js";
import * as IAASL from "./asl.js";

/* Marcador de versão. Serve para responder, sem adivinhar, à pergunta
   "estarei a correr o código novo?" — que é a primeira coisa a confirmar
   quando um botão não faz nada. Aparece no fundo das Definições. */
export const VERSAO = "2026-12-03.1";

/* O que está dentro da app para o ALUNO, e o que está lá para nós.
   Um aluno surdo numa aula precisa de: ver as aulas, iniciar a sessão, ler
   as legendas, tocar num termo, perguntar, e rever depois. Não precisa de
   gravar gestos, importar imagens, escolher modelos de IAG nem inspecionar
   extrações — isso é andaime de desenvolvimento, e andaime à vista é ruído
   para quem só quer acompanhar a aula.

   Liga-se em #/dev, e enquanto está ligado há um indicador permanente. */
const modoDev = () => !!store.config().modoDev;

/* Abaixo deste valor a legenda é assinalada como incerta e a confiança do
   termo aparece a amarelo. Estava escrito à mão em cinco sítios e o valor da
   configuração não era lido por ninguém — passa a haver um só. */
const limiar = () => {
  const v = store.config().limiarConfianca;
  return (typeof v === "number" && v > 0 && v <= 1) ? v : 0.9;
};

const $  = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const app = $("#app");

store.init(SEED);

/* ───────────────── chrome ───────────────── */

let limpezaEcra = null;

function topo({ kicker = "", titulo = "", voltar = null, direita = "" } = {}) {
  const bar = $("#topbar");
  if (!titulo) { bar.hidden = true; return; }
  bar.hidden = false;
  $("#topbarKicker").textContent = kicker;
  $("#topbarTitle").textContent = titulo;
  $("#btnBack").style.visibility = voltar ? "visible" : "hidden";
  $("#btnBack").onclick = () => { if (typeof voltar === "function") voltar(); else location.hash = voltar; };
  $("#topbarRight").innerHTML = direita;
}

let toastTimer = null;
function toast(msg, ms = 2600) {
  const el = $("#toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), ms);
}

function marcarTab(nome) {
  $$(".tab").forEach(t => t.removeAttribute("aria-current"));
  const t = $(`.tab[data-tab="${nome}"]`);
  if (t) t.setAttribute("aria-current", "page");
}

/* Ícones em SVG de traço, com a cor do texto (currentColor). Substituem os
   caracteres Unicode (◫ ▢ ↻ ⚙), que mudavam de forma e tamanho de sistema
   para sistema. Decorativos: o significado vem sempre do texto ou do
   aria-label do botão. */
const SVG = d => `<svg class="ico-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${d}</svg>`;
const ICONE = {
  ajustes: SVG('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
  fechar: SVG('<path d="M18 6 6 18M6 6l12 12"/>'),
  aulas: SVG('<path d="M2 4.5h6a4 4 0 0 1 4 4V20a3 3 0 0 0-3-3H2z"/><path d="M22 4.5h-6a4 4 0 0 0-4 4V20a3 3 0 0 1 3-3h7z"/>'),
  sessao: SVG('<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M7 11h3M13 11h4M7 15h6M16 15h1"/>'),
  historico: SVG('<path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"/><path d="M3 3v5h5"/><path d="M12 7.5V12l3.5 2"/>'),
  lixo: SVG('<path d="M4 7h16"/><path d="M10 11v6M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4h6v3"/>')
};

function render(html) { app.innerHTML = html; window.scrollTo(0, 0); }

const horas = ts => new Date(ts).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });
const dataCurta = ts => new Date(ts).toLocaleDateString("pt-PT", { day: "2-digit", month: "short" });
function duracao(ms) {
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 1) return "menos de 1 min";
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}min`;
}
const pct = c => typeof c === "number" ? Math.round(c * 100) + "%" : "";

/* ───────────────── E01 · lista de aulas ───────────────── */

function ecraAulas() {
  marcarTab("aulas");
  topo({
    // Sem saudação com nome: "Olá, Rita" era a persona do relatório fixa no
    // código, e um nome que não é o de quem está a usar lê-se como erro.
    kicker: "", titulo: "Próximas aulas",
    direita: `<button class="icon-btn" id="btnCfg" aria-label="Definições" title="Definições">${ICONE.ajustes}</button>`
  });

  const aulas = store.aulas();
  const ativa = store.sessaoAtiva();

  render(`
    <div class="screen">
      ${ativa ? `
        <a class="notice info" href="#/sessao/${ativa.id}" style="display:block">
          <strong>Sessão a decorrer</strong>
          ${escapar(store.aula(ativa.aulaId)?.titulo || "Aula")} · começou às ${horas(ativa.inicio)}. Toca para voltar.
        </a>` : ""}

      ${aulas.length ? aulas.map(a => `
        <button class="card tappable" data-aula="${a.id}">
          <span class="aula-uc">${escapar(a.uc)} · Aula ${a.numero}</span>
          <div class="aula-titulo">${escapar(a.titulo)}</div>
          <div class="aula-meta">
            <span>${escapar(a.quando)}</span>
            <span>sala ${escapar(a.sala)}</span>
            <span>Doc. ${escapar(a.docente)}</span>
          </div>
          ${a.glossario
            ? `<span class="badge ok dot">Glossário pronto · ${a.glossario.termos.length} termos</span>`
            : `<span class="badge warn dot">Sem materiais submetidos</span>`}
        </button>`).join("") : `
        <div class="empty">
          <div class="big">${ICONE.aulas}</div>
          <p>Ainda não tens aulas.<br>Cria a aula a que vais assistir, ou escolhe uma já preparada.</p>
        </div>`}

      ${/* Sempre visível: é por aqui que o aluno escolhe a aula a que vai
            assistir, de entre as que estão preparadas. Secundário quando já
            há aulas na lista, porque aí a ação principal é abrir uma. */
        `<button class="btn ${aulas.length ? "sec" : ""}" id="btnNova">+ Nova aula</button>`}
    </div>`);

  $$("[data-aula]").forEach(b => b.onclick = () => location.hash = `#/aula/${b.dataset.aula}`);
  $("#btnCfg") && ($("#btnCfg").onclick = () => location.hash = "#/config");
  $("#btnNova") && ($("#btnNova").onclick = () => location.hash = "#/nova");
}

/* ───────────────── nova aula ───────────────── */

/* ───────────────── seletor de materiais ─────────────────
   Partilhado por «criar aula» e «carregar os slides»: é o mesmo trabalho nos
   dois sítios, e havia dois leitores de PDF diferentes a fazê-lo, cada um a
   buscar o pdf.js por sua conta.

   Rende-se dentro de `raiz` e devolve {lidos}. Chama `aoMudar` sempre que o
   conjunto muda, para quem o usa acertar o botão de avançar. */
function seletorMateriais(raiz, aoMudar) {
  const materiais = [];                   // {nome, bytes, estado, texto, paginas, erro}

  raiz.innerHTML = `
    <div class="dropzone" tabindex="0" role="button">
      <span class="ic">&#128196;</span>
      <b>Escolher ficheiros</b>
      <span class="muted small">PDF ou Word (.docx) · também podes arrastar para aqui</span>
      <input type="file" multiple accept="${MAT.ACEITES}" hidden>
    </div>
    <div class="stack lista-fich" style="margin-top:10px"></div>`;

  const zona = $(".dropzone", raiz), input = $("input[type=file]", raiz), lista = $(".lista-fich", raiz);
  const lidos = () => materiais.filter(m => m.estado === "ok");

  function pintar() {
    lista.innerHTML = materiais.map((m, i) => `
      <div class="ficheiro ${m.estado}">
        <span class="ic">${m.estado === "erro" ? "&#9888;" : "&#128196;"}</span>
        <span class="grow">
          <b>${escapar(m.nome)}</b>
          <span class="muted small">${
            m.estado === "a-ler" ? escapar(m.progresso || "a ler…")
            : m.estado === "erro" ? escapar(m.erro)
            : `${MAT.tamanhoLegivel(m.bytes)}${m.paginas ? ` · ${m.paginas} slides` : ""} · ${m.texto.length.toLocaleString("pt-PT")} caracteres`
          }</span>
        </span>
        <button class="icon-btn" data-remover="${i}" aria-label="Remover ${escapar(m.nome)}" title="Remover">${ICONE.fechar}</button>
      </div>`).join("");

    $$("[data-remover]", lista).forEach(b => b.onclick = () => {
      materiais.splice(+b.dataset.remover, 1);
      pintar();
    });

    aoMudar && aoMudar({ prontos: lidos().length, aLer: materiais.some(m => m.estado === "a-ler") });
  }

  async function acrescentar(ficheiros) {
    for (const f of ficheiros) {
      if (materiais.some(m => m.nome === f.name && m.bytes === f.size)) continue;
      const m = { nome: f.name, bytes: f.size, estado: "a-ler", texto: "", paginas: 0, erro: "" };
      materiais.push(m);
      pintar();

      const r = await MAT.lerMaterial(f, (pag, tot) => {
        m.progresso = `a ler a página ${pag} de ${tot}…`;
        pintar();
      });

      if (r.ok) Object.assign(m, { estado: "ok", texto: r.texto, paginas: r.paginas });
      else Object.assign(m, { estado: "erro", erro: r.erro });
      pintar();

      if (r.ok) aoMudar && aoMudar({ prontos: lidos().length, aLer: false, acabado: m });
    }
  }

  input.onchange = () => { acrescentar([...input.files]); input.value = ""; };
  zona.onclick = () => input.click();
  zona.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } };
  zona.ondragover = e => { e.preventDefault(); zona.classList.add("sobre"); };
  zona.ondragleave = () => zona.classList.remove("sobre");
  zona.ondrop = e => { e.preventDefault(); zona.classList.remove("sobre"); acrescentar([...e.dataTransfer.files]); };

  pintar();
  return { lidos };
}

function ecraNova() {
  marcarTab("aulas");
  topo({ kicker: "", titulo: modoDev() ? "Criar uma aula" : "Nova aula", voltar: "#/aulas" });

  render(`
    <div class="screen">
      <p class="muted">${modoDev()
        ? "Cria uma aula e gera-lhe o glossário. Os materiais de exemplo são texto fixo, o que os torna úteis para comparar a extração com e sem IAG sobre exatamente a mesma entrada."
        : "Escolhe uma aula já preparada, ou cria a aula a que vais assistir a partir dos materiais do docente. O glossário é extraído desses materiais, e é ele que vai contextualizar as legendas."}</p>

      <!-- As aulas preparadas aparecem a todos. Escondê-las do aluno obrigava-o
           a colar o texto dos slides à mão antes de poder assistir à aula, o
           que é trabalho de quem prepara, não de quem assiste. O que fica só
           no modo de teste são as contagens de caracteres e termos esperados,
           que servem para medir a extração e nada dizem ao aluno. -->
      <section class="card" aria-labelledby="tituloPreparadas">
        <h3 id="tituloPreparadas">${modoDev() ? "Material de exemplo" : "Escolhe uma aula preparada"}</h3>
        <div class="stack" style="margin-top:12px">
          ${AMOSTRAS.map(a => `
            <button class="choice" data-amostra="${a.id}">
              <span class="ic">${ICONE.aulas}</span>
              <span class="grow">
                <b>${escapar(a.uc)} · ${escapar(a.titulo)}</b>
                <span>${modoDev()
                  ? `${a.texto.length} caracteres · ${(a.texto.match(/\[slide \d+\]/g) || []).length} slides · ~${a.termosEsperados.length} termos esperados`
                  : `${escapar(a.docente)} · ${(a.texto.match(/\[slide \d+\]/g) || []).length} slides`}</span>
              </span>
            </button>`).join("")}
        </div>
      </section>

      <div id="estado"></div>

      <!-- Depois das aulas preparadas. Nos testes de usabilidade, 2 de 5
           participantes começaram por preencher este formulário sem terem
           visto que havia aulas já prontas (problema 4): o que é atalho para
           a maioria vai à frente, e criar fica a seguir, com um título que
           diz que é para quem tem os materiais. -->
      <section class="card stack" aria-labelledby="tituloCriar">
        <h3 id="tituloCriar">${modoDev() ? "Criar de raiz" : "Ou cria uma aula nova"}</h3>
        <div class="field"><label for="nUC">Unidade curricular</label><input id="nUC" placeholder="Sistemas Operativos"></div>
        <div class="field"><label for="nTitulo">Título da aula</label><input id="nTitulo" placeholder="Escalonamento de processos"></div>
        <div class="field"><label for="nDocente">Docente</label><input id="nDocente" placeholder="Nome do docente"></div>
        <div class="field">
          <label>Materiais da aula</label>
          <div id="materiais"></div>
          <span class="muted small">Cada página de um PDF conta como um slide, e é assim que a app sabe de que slide veio cada termo.</span>
        </div>
        <button class="btn" id="btnCriar" disabled>Criar e extrair</button>
      </section>

    </div>`);

  $$("[data-amostra]").forEach(b => b.onclick = () => {
    const am = amostra(b.dataset.amostra);
    if (!am) return;

    /* Escolher a mesma aula duas vezes abria uma segunda cópia e voltava a
       gastar uma extração. Já estando na lista, escolher é abrir. */
    const ja = store.aulas().find(a => a.uc === am.uc && a.titulo === am.titulo);
    if (ja) { location.hash = `#/aula/${ja.id}`; return; }

    criarAula({ uc: am.uc, titulo: am.titulo, docente: am.docente, texto: am.texto, nome: `${am.id}.pdf` });
  });

  /* ---- materiais: PDF e Word ---- */

  const sel = seletorMateriais($("#materiais"), ({ prontos, aLer, acabado }) => {
    const b = $("#btnCriar");
    b.disabled = !prontos || aLer;
    b.textContent = aLer ? "A ler os ficheiros…"
      : prontos > 1 ? `Criar e extrair de ${prontos} ficheiros` : "Criar e extrair";

    /* Com um só ficheiro vale a pena sugerir o título a partir do nome: poupa
       escrita e acerta quase sempre, porque é assim que os docentes nomeiam os
       ficheiros. Nunca por cima do que já lá está escrito. */
    if (acabado && prontos === 1 && !$("#nTitulo").value.trim()) {
      const sugestao = acabado.nome.replace(/\.(pdf|docx)$/i, "").replace(/[_-]+/g, " ").trim();
      // "slides.pdf" e "aula3.docx" não dão título nenhum: sugerir isso era
      // pior do que deixar o campo vazio, porque parece preenchido.
      const generico = /^(slides?|aulas?|apontamentos?|documento|doc|ficheiro|untitled|sem t[ií]tulo)[\s\d]*$/i;
      if (sugestao.length > 3 && !generico.test(sugestao)) $("#nTitulo").value = sugestao;
    }
  });

  $("#btnCriar").onclick = () => {
    const uc = $("#nUC").value.trim(), titulo = $("#nTitulo").value.trim();
    const lidos = sel.lidos();
    if (!uc || !titulo) return toast("Preenche a unidade curricular e o título.");
    if (!lidos.length) return toast("Escolhe pelo menos um PDF ou .docx.");
    criarAula({
      uc, titulo,
      docente: $("#nDocente").value.trim() || "—",
      texto: MAT.juntar(lidos),
      nome: lidos.length === 1 ? lidos[0].nome : `${lidos.length} ficheiros`
    });
  };
}

async function criarAula({ uc, titulo, docente, texto, nome }) {
  const aula = {
    id: "a" + Date.now().toString(36),
    uc, titulo, docente,
    numero: store.aulas().filter(a => a.uc === uc).length + 1,
    sala: "—",
    quando: "por agendar",
    material: null,
    glossario: null
  };
  store.guardarAula(aula);
  await gerarEGuardar(aula, texto, nome, $("#estado"));
}

/** Gera o glossário e guarda-o com o diagnóstico, para que a extração possa
 *  ser inspecionada depois. Partilhado entre criar aula e submeter material. */
async function gerarEGuardar(aula, texto, nome, caixa) {
  // Mostrar o que está a acontecer, segundo a segundo. Um ecrã parado durante
  // vinte segundos é indistinguível de um ecrã pendurado, e extrair 40 termos
  // de um material inteiro demora mesmo.
  let relogio = null;
  const pintar = (linha) => {
    if (!caixa) return;
    caixa.innerHTML = `<div class="notice info"><strong>A gerar o glossário</strong>${linha}</div>`;
  };

  if (IA.temChave()) {
    const t0 = Date.now();
    let detalhe = "a contactar a IAG…";
    pintar(detalhe);
    relogio = setInterval(() => pintar(`${detalhe} · ${Math.round((Date.now() - t0) / 1000)}s`), 1000);
    var onProgresso = ({ modelo, tentativa }) => {
      detalhe = tentativa > 1
        ? `${modelo} não respondeu — tentativa ${tentativa}`
        : `${modelo} a identificar a terminologia…`;
    };
  } else {
    pintar("Sem chave da IAG: a usar a heurística local.");
  }

  const parar = () => { if (relogio) clearInterval(relogio); };

  try {
    const r = await IA.gerarGlossario(texto, { nomeFicheiro: nome, onProgresso });
    parar();
    if (!r.termos.length) {
      if (caixa) caixa.innerHTML = `<div class="notice warn"><strong>Glossário vazio</strong>Não foi identificada terminologia da disciplina neste material.</div>`;
      return false;
    }
    aula.material = { nome, submetidoPor: "aluno", texto: texto.slice(0, 40000) };
    aula.glossario = { geradoEm: Date.now(), origem: r.origem, termos: r.termos, diagnostico: r.diagnostico };
    store.guardarAula(aula);

    /* A resposta do modelo veio cortada e foi recuperada em parte. O glossário
       serve, mas o aluno tem de saber que pode faltar terminologia — senão um
       termo em falta parece um erro da legendagem. */
    if (r.truncado) {
      toast(`Material grande: ficaram ${r.termos.length} termos, pode faltar algum.`);
    }
    // O inspetor da extração é ferramenta de preparação. Fora do modo de
    // teste o destino natural é a própria aula, pronta a iniciar.
    location.hash = modoDev() ? `#/extracao/${aula.id}` : `#/aula/${aula.id}`;
    return true;
  } catch (e) {
    parar();
    if (caixa) caixa.innerHTML = `<div class="notice danger"><strong>A extração falhou</strong>${escapar(IA.explicarErro(e.message))}</div>`;
    return false;
  }
}

/* ───────────────── glossário: etiquetas e explicação ─────────────────
   A percentagem ao lado de cada termo é a confiança com que a IAG o
   classificou como terminologia da disciplina. Sem chave da IAG os termos vêm
   de uma regra local e não têm confiança nenhuma: aí não se mostra etiqueta,
   em vez de um «!» vazio que se lia como «confiança baixa». */

function chipTermo(t) {
  const temConf = typeof t.confianca === "number";
  const baixa = temConf && t.confianca < limiar();
  const dica = temConf
    ? `A IAG tem ${pct(t.confianca)} de certeza de que isto é um termo da disciplina${baixa ? " — abaixo do limite, confirma nos slides" : ""}.`
    : "Termo encontrado pela regra local, sem medida de confiança.";
  return `<span class="chip" title="${escapar(dica)}">${escapar(t.termo)}${temConf
    ? `<i class="conf${baixa ? " baixa" : ""}">${pct(t.confianca)}</i>` : ""}</span>`;
}

/* Diz ao aluno de onde vêm os termos e o que a percentagem mede — e o que não
   mede. O texto segue o caminho que gerou ESTE glossário (IAG ou regra local),
   que fica guardado no diagnóstico da extração. */
function explicacaoGlossario(g) {
  const termos = g.termos || [];
  const comConf = termos.filter(t => typeof t.confianca === "number");
  const viaIA = g.diagnostico ? g.diagnostico.caminho === "IAG" : comConf.length > 0;
  const lim = Math.round(limiar() * 100);

  if (!viaIA) {
    return `
      <p><b>De onde vêm.</b> Não há chave da IAG configurada, por isso os termos foram
      encontrados por uma regra simples, aplicada no próprio dispositivo: palavras com
      5 ou mais letras que se repetem pelo menos duas vezes no material e que não estão
      numa lista de palavras correntes do português. Pares de palavras repetidos contam
      mais. Ficam no máximo os 24 mais fortes.</p>
      <p><b>Porque não têm percentagem.</b> Nada avalia estes termos: a regra só conta
      repetições. Alguns podem ser palavras comuns e pode faltar terminologia que aparece
      só uma vez. Também não trazem explicação nem o slide de onde vêm.</p>
      <p class="muted small">Com uma chave da IAG, nas definições, a extração passa a
      identificar a terminologia, explicá-la e dizer o slide.</p>`;
  }

  const abaixo = comConf.filter(t => t.confianca < limiar()).length;
  const modelo = g.diagnostico && g.diagnostico.modelo ? ` (<code>${escapar(g.diagnostico.modelo)}</code>)` : "";
  return `
    <p><b>De onde vêm.</b> O texto dos materiais da aula foi enviado à IAG${modelo},
    com a instrução de identificar só a terminologia técnica da disciplina — não
    linguagem corrente nem nomes de pessoas — e de devolver, para cada termo, uma
    explicação curta baseada apenas no material e o slide onde aparece.</p>
    <p><b>O que quer dizer a percentagem.</b> É a própria IAG a dizer quão certa está
    de que aquilo é um termo da disciplina e não uma palavra corrente. Não diz se a
    explicação está certa, nem se a legendagem vai ouvir bem o termo durante a aula.</p>
    <p><span class="conf">${lim}%</span> ou mais: termo seguro.
    <span class="conf baixa">abaixo de ${lim}%</span>: a IAG hesitou — confirma nos slides
    ou com o docente.</p>
    <p class="muted small">${abaixo
      ? `${abaixo} de ${comConf.length} termos ${abaixo === 1 ? "está" : "estão"} abaixo de ${lim}%.`
      : `Todos os ${comConf.length} termos estão em ${lim}% ou mais.`}
    ${comConf.length < termos.length ? ` ${termos.length - comConf.length} sem confiança indicada pela IAG.` : ""}</p>`;
}

/* ───────────────── E03 · preparar a sessão ───────────────── */

async function ecraPreparar(id) {
  const a = store.aula(id);
  if (!a) return (location.hash = "#/aulas");
  marcarTab("aulas");
  /* Remover também no topo: o botão do rodapé só aparece depois de descer
     para lá do «Iniciar sessão», e quem quer apagar uma aula que criou por
     engano não o encontrava. Os dois levam à mesma confirmação. */
  topo({
    kicker: `${a.uc} · Aula ${a.numero}`, titulo: a.titulo, voltar: "#/aulas",
    direita: `<button class="icon-btn perigo" id="btnRemoverTopo" aria-label="Remover esta aula" title="Remover esta aula">${ICONE.lixo}</button>`
  });

  const cfg = store.config();
  const temGloss = !!a.glossario;

  /* Uma aula dá-se uma vez. Começar outra sessão da mesma aula partia o
     histórico em pedaços e deixava dois resumos da mesma matéria, sem forma
     de saber qual era o bom. Havendo sessão terminada, o caminho passa a ser
     o resumo dela. */
  const terminada = store.sessoes().find(x => x.aulaId === a.id && x.fim);
  const ativa = store.sessoes().find(x => x.aulaId === a.id && !x.fim);
  const jaFoi = !!terminada && !ativa;

  render(`
    <div class="screen">
      <div class="aula-meta">
        <span>${escapar(a.quando)}</span><span>sala ${escapar(a.sala)}</span><span>Doc. ${escapar(a.docente)}</span>
      </div>

      ${modoDev() ? `
      <div class="card">
        <label class="switch-row" for="simToggle">
          <span class="grow">
            <b>Modo de simulação</b>
            <span class="muted small" id="simDesc">${cfg.simulacao
              ? "Ligado: legendas de exemplo, sem áudio nem vídeo reais."
              : "Desligado: usa microfone e ficheiros reais."}</span>
          </span>
          <input type="checkbox" id="simToggle" role="switch" ${cfg.simulacao ? "checked" : ""}>
          <span class="switch" aria-hidden="true"></span>
        </label>
      </div>` : ""}

      <div id="verificacoes"></div>

      ${jaFoi ? `
        <div class="notice ok">
          <strong>Aula já assistida</strong>
          ${escapar(dataCurta(terminada.inicio))} · ${escapar(duracao(terminada.fim - terminada.inicio))} · ${terminada.linhas.length} linhas de legenda.
        </div>
        <a class="btn" href="#/resumo/${terminada.id}">Ver o resumo</a>
        <a class="btn sec" href="#/revisao/${terminada.id}">Ficha de revisão</a>
        ${modoDev() ? `<button class="btn ghost sm" id="btnRepetir">Assistir outra vez (modo de teste)</button>` : ""}` : ""}

      ${temGloss ? `
        <div class="notice ok">
          <strong>Glossário pronto</strong>
          Extraído dos ${escapar(a.glossario.origem)}. A legendagem já conhece estes termos.
        </div>
        <div class="card">
          <div class="row between" style="margin-bottom:10px">
            <b>Termos extraídos</b>
            <span class="muted">${a.glossario.termos.length}</span>
          </div>
          <div class="chips" id="chips">
            ${a.glossario.termos.slice(0, 6).map(chipTermo).join("")}
          </div>
          <div class="row" style="gap:12px;margin-top:10px">
            ${a.glossario.termos.length > 6
              ? `<button class="btn ghost sm" id="verTodos" style="padding-left:0">ver todos (${a.glossario.termos.length})</button>` : ""}
            ${modoDev() ? `<a class="btn ghost sm" href="#/extracao/${a.id}" style="padding-left:0">como foi extraído</a>` : ""}
          </div>
          <details class="explica">
            <summary>Como são obtidos estes termos e o que quer dizer a percentagem?</summary>
            <div class="explica-corpo">${explicacaoGlossario(a.glossario)}</div>
          </details>
        </div>
        ${jaFoi ? "" : `<button class="btn" id="btnIniciar">&#9654; ${ativa ? "Retomar a sessão" : "Iniciar sessão"}</button>`}
      ` : jaFoi ? "" : `
        <div class="notice warn">
          <strong>Sem materiais desta aula</strong>
          A legendagem vai funcionar, mas a precisão nos termos técnicos fica reduzida.
        </div>
        <h3 style="margin-top:4px">O que queres fazer?</h3>
        <div class="stack">
          <button class="choice" id="opSubmeter">
            <span class="ic">&#8681;</span>
            <span class="grow"><b>Carregar eu os slides</b><span>Se os tiveres no Moodle ou no email da turma</span></span>
            <span class="pill">recomendado</span>
          </button>
          <button class="choice" id="opPedir">
            <span class="ic">&#9993;</span>
            <span class="grow"><b>Pedir ao docente</b><span>Envia um pedido num toque</span></span>
          </button>
          <button class="choice" id="opSem">
            <span class="ic">&#9211;</span>
            <span class="grow"><b>Continuar sem glossário</b><span>Os termos técnicos ficam marcados como incertos</span></span>
          </button>
        </div>
      `}

      <!-- Discreto e no fim: é destrutivo, e quem abre esta aula vem para
           assistir, não para a apagar. -->
      <div class="rodape-perigo">
        <button class="btn ghost danger" id="btnRemover">Remover esta aula</button>
      </div>
    </div>`);

  $("#simToggle") && ($("#simToggle").onchange = (e) => {
    store.guardarConfig({ simulacao: e.target.checked });
    $("#simDesc").textContent = e.target.checked
      ? "Ligado: legendas de exemplo, sem áudio nem vídeo reais."
      : "Desligado: usa microfone e ficheiros reais.";
    correrVerificacoes();
  });

  // RF02 — verificação de microfone e rede antes de entrar na sessão.
  async function correrVerificacoes() {
    const box = $("#verificacoes");
    if (!box) return;
    if (store.config().simulacao) { box.innerHTML = ""; return; }
    box.innerHTML = `<div class="notice info" style="margin:0"><strong>A verificar</strong>Microfone e ligação à rede…</div>`;
    const [mic, rede] = await Promise.all([verificarMicrofone(), Promise.resolve(verificarRede())]);
    if (!$("#verificacoes")) return;
    const falhas = [];
    if (!mic.ok) falhas.push(mic.motivo === "recusado" ? "o microfone foi recusado" : "não há microfone disponível");
    if (!rede.ok) falhas.push("não há ligação à rede");
    $("#verificacoes").innerHTML = falhas.length
      ? `<div class="notice warn" style="margin:0"><strong>Atenção antes de começar</strong>Neste dispositivo ${falhas.join(" e ")}. Liga o modo de simulação para ver o fluxo.</div>`
      : `<div class="notice ok" style="margin:0"><strong>Microfone e rede verificados</strong>Está tudo pronto para legendar.</div>`;
  }
  correrVerificacoes();

  $("#btnIniciar") && ($("#btnIniciar").onclick = () => iniciarSessao(a.id));
  $("#btnRepetir") && ($("#btnRepetir").onclick = () => iniciarSessao(a.id, { nova: true }));
  $("#opSubmeter") && ($("#opSubmeter").onclick = () => location.hash = `#/material/${a.id}`);
  $("#opSem") && ($("#opSem").onclick = () => iniciarSessao(a.id));
  $("#opPedir") && ($("#opPedir").onclick = () => {
    toast("Pedido enviado ao docente (simulado)");
    setTimeout(() => iniciarSessao(a.id), 900);
  });
  $("#verTodos") && ($("#verTodos").onclick = () => {
    $("#chips").innerHTML = a.glossario.termos.map(chipTermo).join("");
    $("#verTodos").remove();
  });

  /* Confirmação em dois passos, e não um confirm() do browser: diz quantas
     sessões vão atrás, que é a parte que o utilizador não está a ver, e não
     bloqueia a app num diálogo nativo dentro da WebView. */
  function pedirRemocao() {
    const rodape = $(".rodape-perigo");
    if (!rodape) return;
    const nSessoes = store.sessoes().filter(s => s.aulaId === a.id).length;
    rodape.innerHTML = `
      <div class="notice danger" style="margin:0 0 10px">
        <strong>Remover «${escapar(a.titulo)}»?</strong>
        Apaga o glossário e os materiais desta aula${nSessoes ? `, e ${nSessoes} ${nSessoes === 1 ? "sessão gravada" : "sessões gravadas"} com os resumos` : ""}. Não há como voltar atrás.
      </div>
      <div class="row" style="gap:10px">
        <button class="btn sec grow" id="btnCancelar">Cancelar</button>
        <button class="btn danger grow" id="btnConfirmar">Remover</button>
      </div>`;
    $("#btnCancelar").onclick = () => ecraPreparar(a.id);
    $("#btnConfirmar").onclick = () => {
      // Se a legendagem desta aula ainda estiver a correr, pára antes de apagar.
      if (motor && store.sessoes().some(x => x.id === motor.sid && x.aulaId === a.id)) motor.parar();
      const r = store.removerAula(a.id);
      location.hash = "#/aulas";
      toast(r ? `«${r.aula.titulo}» removida.` : "Aula já não existia.");
    };
    // Vindo do botão do topo, a confirmação fica fora do ecrã: levar lá a
    // vista, e o foco para «Cancelar», que é a escolha segura.
    const reduzido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    rodape.scrollIntoView({ block: "center", behavior: reduzido ? "auto" : "smooth" });
    $("#btnCancelar").focus({ preventScroll: true });
  }

  $("#btnRemover") && ($("#btnRemover").onclick = pedirRemocao);
  $("#btnRemoverTopo") && ($("#btnRemoverTopo").onclick = pedirRemocao);
}

function iniciarSessao(aulaId, { nova = false } = {}) {
  const existente = store.sessaoAtiva();
  const s = (!nova && existente && existente.aulaId === aulaId) ? existente : store.criarSessao(aulaId);
  location.hash = `#/sessao/${s.id}`;
}

/* ───────────────── E02 · submeter material ───────────────── */

function ecraMaterial(id) {
  const a = store.aula(id);
  if (!a) return (location.hash = "#/aulas");
  marcarTab("aulas");
  topo({ kicker: `${a.uc} · Aula ${a.numero}`, titulo: "Carregar os slides", voltar: `#/aula/${a.id}` });

  render(`
    <div class="screen">
      <p class="muted">Os slides servem para gerar o glossário da aula. Os ficheiros não saem do dispositivo: só o texto extraído é enviado à IAG, e apenas se tiveres chave configurada.</p>

      <div id="materiais"></div>
      <button class="btn" id="btnUsar" style="margin-top:14px" disabled>Extrair o glossário</button>

      <div id="estado"></div>
    </div>`);

  const sel = seletorMateriais($("#materiais"), ({ prontos, aLer }) => {
    const b = $("#btnUsar");
    b.disabled = !prontos || aLer;
    b.textContent = aLer ? "A ler os ficheiros…"
      : prontos > 1 ? `Extrair o glossário de ${prontos} ficheiros` : "Extrair o glossário";
  });

  $("#btnUsar").onclick = () => {
    const lidos = sel.lidos();
    if (!lidos.length) return toast("Escolhe pelo menos um PDF ou .docx.");
    gerar(MAT.juntar(lidos), lidos.length === 1 ? lidos[0].nome : `${lidos.length} ficheiros`);
  };

  // Segue para o inspetor da extração, que é onde se vê o que saiu e como.
  async function gerar(texto, nome) {
    await gerarEGuardar(a, texto, nome, $("#estado"));
  }
}

/* ───────────────── inspetor da extração ─────────────────
   Mostra COMO o glossário foi gerado, e não só o resultado. É o que permite
   defender o processo em vez de o afirmar: vê-se a entrada, o prompt, a
   resposta em bruto e os termos que daí saíram, com dois sinais lado a lado
   — a confiança que o modelo atribui a si próprio e a contagem objetiva de
   ocorrências no texto. Quando os dois discordam, há ali qualquer coisa. */

function ecraExtracao(id) {
  const a = store.aula(id);
  if (!a || !a.glossario) return (location.hash = "#/aulas");
  marcarTab("aulas");
  topo({ kicker: `${escapar(a.uc)} · ${escapar(a.titulo)}`, titulo: "Extração de termos", voltar: "#/aulas" });

  const g = a.glossario;
  const d = g.diagnostico || {};
  const termos = g.termos || [];
  const comConf = termos.filter(t => typeof t.confianca === "number");
  const media = comConf.length ? comConf.reduce((s, t) => s + t.confianca, 0) / comConf.length : null;
  const semOcorrencia = termos.filter(t => t.ocorrencias === 0);

  render(`
    <div class="screen">
      <div class="card">
        <div class="row between" style="margin-bottom:10px">
          <b>Como foi extraído</b>
          <span class="badge ${d.caminho === "IAG" ? "info" : "warn"}">${escapar(d.caminho || "—")}</span>
        </div>
        <div class="kv">
          ${d.modelo ? `<div><span>modelo</span><code>${escapar(d.modelo)}</code></div>` : ""}
          ${d.porque ? `<div><span>porquê</span>${escapar(d.porque)}</div>` : ""}
          <div><span>entrada</span>${(d.caracteres || 0).toLocaleString("pt-PT")} caracteres</div>
          <div><span>demorou</span>${d.ms != null ? d.ms + " ms" : "—"}</div>
          <div><span>termos</span>${termos.length}</div>
          ${media != null ? `<div><span>confiança média</span>${Math.round(media * 100)}%</div>` : ""}
        </div>
      </div>

      ${semOcorrencia.length ? `
        <div class="notice warn">
          <strong>${semOcorrencia.length} termo${semOcorrencia.length > 1 ? "s" : ""} não aparece${semOcorrencia.length > 1 ? "m" : ""} no material</strong>
          ${semOcorrencia.map(t => escapar(t.termo)).join(", ")}. O modelo pode tê-los inferido do contexto — ou inventado. Vale a pena confirmar.
        </div>` : ""}

      <div class="card">
        <div class="row between" style="margin-bottom:4px">
          <b>Termos</b>
          <span class="muted small">é terminologia? · ocorrências · slide</span>
        </div>
        ${termos.map(t => `
          <div class="termo-linha">
            <div class="row" style="gap:8px;align-items:baseline">
              <b class="grow">${escapar(t.termo)}</b>
              ${typeof t.confianca === "number"
                ? `<span class="conf${t.confianca < limiar() ? " baixa" : ""}">${Math.round(t.confianca * 100)}%</span>` : ""}
              <span class="chip plain" style="padding:1px 7px;font-size:11px">${t.ocorrencias ?? "?"}×</span>
              ${t.slide ? `<span class="slide-ref">slide ${t.slide}</span>` : `<span class="slide-ref incerto">sem slide</span>`}
            </div>
            ${t.explicacao ? `<div class="muted small" style="margin-top:4px">${escapar(t.explicacao)}</div>`
                           : `<div class="muted small" style="margin-top:4px"><i>sem explicação — a heurística local não gera explicações</i></div>`}
          </div>`).join("")}
      </div>

      <details class="card"><summary style="cursor:pointer;font-weight:600">Texto de entrada</summary>
        <pre class="bruto">${escapar(a.material?.texto || "(não guardado)")}</pre></details>

      ${d.prompt ? `<details class="card"><summary style="cursor:pointer;font-weight:600">Prompt enviado</summary>
        <pre class="bruto">${escapar(d.prompt)}</pre></details>` : ""}

      ${d.respostaBruta ? `<details class="card"><summary style="cursor:pointer;font-weight:600">Resposta em bruto</summary>
        <pre class="bruto">${escapar(d.respostaBruta)}</pre></details>` : ""}

      <div class="row" style="gap:10px">
        <button class="btn sec" id="btnReextrair">Extrair outra vez</button>
        <a class="btn" href="#/aula/${a.id}">Ir para a aula</a>
      </div>
      <div id="estado"></div>
    </div>`);

  // Correr outra vez serve para comparar: com chave e sem chave, ou o mesmo
  // material em modelos diferentes. É o teste A/B que o relatório pede.
  $("#btnReextrair").onclick = async () => {
    const texto = a.material?.texto;
    if (!texto) return toast("O texto de entrada não foi guardado nesta aula.");
    await gerarEGuardar(a, texto, a.material.nome, $("#estado"));
    encaminhar();
  };
}

/* ───────────────── preferências da legenda ─────────────────
   Tamanho da letra e tema. Quem lê legendas durante uma hora tem de poder
   escolher o tamanho; e o tema da app não tem de ser o do sistema (numa sala
   escura o escuro cansa menos, ao sol o claro lê-se melhor). Guardado na
   configuração, aplicado ao arrancar e sempre que muda. */

const TAMANHOS_LEGENDA = [
  { id: "normal", nome: "Normal", px: 19 },
  { id: "grande", nome: "Grande", px: 23 },
  { id: "muito", nome: "Muito grande", px: 28 },
  { id: "enorme", nome: "Enorme", px: 34 }
];
const TEMAS = [
  { id: "auto", nome: "Automático" },
  { id: "claro", nome: "Claro" },
  { id: "escuro", nome: "Escuro" }
];

function aplicarPreferencias() {
  const c = store.config();
  const tam = TAMANHOS_LEGENDA.find(t => t.id === c.tamLegenda) || TAMANHOS_LEGENDA[0];
  document.documentElement.style.setProperty("--legenda-tam", tam.px + "px");
  if (c.tema === "claro") document.documentElement.dataset.theme = "light";
  else if (c.tema === "escuro") document.documentElement.dataset.theme = "dark";
  else delete document.documentElement.dataset.theme;
}

/* Os controlos, desenhados dentro de `raiz`. Partilhados entre a folha de
   ajustes da sessão e o ecrã de definições, para não haver duas versões. */
function controlosLegenda(raiz) {
  function pintar() {
    const c = store.config();
    const tamAtual = c.tamLegenda || "normal", temaAtual = c.tema || "auto";
    raiz.innerHTML = `
      <div class="field">
        <span class="field-titulo" id="lblTam">Tamanho da letra da legenda</span>
        <div class="segmentos" role="group" aria-labelledby="lblTam">
          ${TAMANHOS_LEGENDA.map(t => `
            <button type="button" data-tam="${t.id}" aria-pressed="${t.id === tamAtual}">
              <span style="font-size:${Math.round(t.px * 0.75)}px" aria-hidden="true">A</span>
              <small>${t.nome}</small>
            </button>`).join("")}
        </div>
        <div class="previa-legenda" aria-hidden="true">Assim fica a legenda da aula.</div>
      </div>
      <div class="field">
        <span class="field-titulo" id="lblTema">Tema</span>
        <div class="segmentos" role="group" aria-labelledby="lblTema">
          ${TEMAS.map(t => `
            <button type="button" data-tema="${t.id}" aria-pressed="${t.id === temaAtual}"><small>${t.nome}</small></button>`).join("")}
        </div>
        <span class="muted small">Automático segue o tema do telemóvel.</span>
      </div>`;
    $$("[data-tam]", raiz).forEach(b => b.onclick = () => {
      store.guardarConfig({ tamLegenda: b.dataset.tam });
      aplicarPreferencias(); pintar();
      $(`[data-tam="${b.dataset.tam}"]`, raiz)?.focus();
    });
    $$("[data-tema]", raiz).forEach(b => b.onclick = () => {
      store.guardarConfig({ tema: b.dataset.tema });
      aplicarPreferencias(); pintar();
      $(`[data-tema="${b.dataset.tema}"]`, raiz)?.focus();
    });
  }
  pintar();
}

/* Folha simples (fundo escuro + painel que sobe de baixo). Fecha com Esc, com
   um toque fora, ou com `fechar()` devolvido. */
function abrirFolha(html, { rotulo = "" } = {}) {
  const back = document.createElement("div");
  back.className = "sheet-back";
  back.innerHTML = `<div class="sheet" role="dialog" aria-modal="true" aria-label="${escapar(rotulo)}"><div class="sheet-grip"></div>${html}</div>`;
  document.body.appendChild(back);
  const fechar = () => { back.remove(); document.removeEventListener("keydown", tecla); };
  const tecla = e => { if (e.key === "Escape") fechar(); };
  document.addEventListener("keydown", tecla);
  back.onclick = e => { if (e.target === back) fechar(); };
  return { back, fechar };
}

/* ───────────────── motor da legendagem ─────────────────
   O reconhecimento vivia dentro do ecrã da sessão e morria com ele: abrir as
   aulas, o histórico ou as definições a meio da aula desligava a legenda, e o
   que o professor dissesse entretanto perdia-se. Agora o motor existe enquanto
   a sessão estiver aberta, seja qual for o ecrã; o ecrã só se liga a ele para
   mostrar. Pára ao terminar a sessão (ou se a sessão desaparecer). */

let motor = null;

function motorAtivo() { return motor && !motor.emPausa ? motor : null; }

function assinalarAoVivo() {
  const tab = $('.tab[data-tab="sessao"]');
  if (tab) tab.classList.toggle("ao-vivo", !!motorAtivo());
}

function obterMotor(sid, simular) {
  if (motor && motor.sid === sid) return motor;
  if (motor) motor.parar();

  const m = {
    sid, simular, emPausa: false, iniciado: false,
    simTimer: null, simIdx: 0, estado: null, erro: null, ui: null
  };

  m.acrescentar = (texto, confianca, alternativas) => {
    const s = store.sessao(m.sid);
    if (!s || s.fim) { m.parar(); return; }          // a sessão foi terminada ou apagada
    if (!texto) return;
    // Pontuação aproximada (legenda.js) e acordo entre as versões do
    // reconhecedor, medido sobre o texto bruto, antes de lhe mexer.
    const linha = { t: Date.now(), texto: pontuar(texto), confianca };
    const ac = acordo(texto, alternativas);
    if (ac !== null) linha.acordo = Math.round(ac * 100) / 100;
    s.linhas.push(linha);
    store.guardarSessao(s);
    m.ui && m.ui.novaLinha();
  };

  const sessaoMotor = store.sessao(sid);
  const aulaMotor = sessaoMotor && store.aula(sessaoMotor.aulaId);
  m.asr = criarASR({
    lingua: "pt-PT",
    // RF05b: no Android 13+ estes termos vão para o próprio reconhecedor.
    vocabulario: (aulaMotor?.glossario?.termos || []).map(t => t.termo).filter(Boolean),
    onParcial: (t) => m.ui && m.ui.parcial(t),
    onFinal: ({ texto, confianca, alternativas }) => { m.ui && m.ui.parcial(null); m.acrescentar(texto, confianca, alternativas); },
    onEstado: (e) => { m.estado = e; if (e === "a-ouvir") m.erro = null; m.ui && m.ui.estado(e); },
    onErro: (e) => { m.erro = e.message; m.ui && m.ui.erro(e.message); }
  });

  m.arrancar = () => {
    m.iniciado = true;
    if (m.simular) {
      m.simTimer = setInterval(() => {
        m.acrescentar(GUIAO_SIMULACAO[m.simIdx % GUIAO_SIMULACAO.length], 0.86 + Math.random() * 0.12);
        m.simIdx++;
      }, 3200);
    } else if (asrDisponivel) m.asr.iniciar();
    assinalarAoVivo();
  };
  m.pausar = () => {
    m.emPausa = true;
    if (m.simTimer) { clearInterval(m.simTimer); m.simTimer = null; } else m.asr.parar();
    assinalarAoVivo();
  };
  m.retomar = () => { m.emPausa = false; m.arrancar(); };
  m.parar = () => {
    if (m.simTimer) clearInterval(m.simTimer);
    try { m.asr.parar(); } catch {}
    m.ui = null;
    if (motor === m) motor = null;
    assinalarAoVivo();
  };

  motor = m;
  return m;
}

/** Uma linha da legenda, igual na aula e na transcrição do resumo.
 *  Duas incertezas diferentes, e só esta pertence à legenda: a que diz se o
 *  reconhecimento ouviu bem este segmento. É o que diz ao aluno onde não deve
 *  confiar no que está a ler. Além da confiança que o reconhecedor declara,
 *  conta quando hesitou entre versões e quando um termo teve de ser corrigido
 *  (legenda.js). */
function htmlLinhaLegenda(l, lim, indice) {
  const inc = incerteza(l, lim, indice);
  return `
      <div class="linha${inc ? " incerta" : ""}"${inc ? ` title="${escapar(inc.motivo)}"` : ""}>
        <span class="t">${horas(l.t)}</span>
        <span class="txt">${marcar(l.texto, indice, { selo: false })}${
          inc ? `<i class="marca-incerta" aria-label="frase mal ouvida: ${escapar(inc.motivo)}">${escapar(inc.rotulo)}</i>` : ""}</span>
      </div>`;
}

/* ───────────────── E04 · sessão ───────────────── */

function ecraSessao(sid) {
  const s = store.sessao(sid);
  if (!s) return (location.hash = "#/aulas");
  if (s.fim) return (location.hash = `#/resumo/${s.id}`);
  const a = store.aula(s.aulaId);
  marcarTab("sessao");

  const indice = indexar(a?.glossario?.termos || []);
  // A simulação é para demonstrar sem microfone, não para um aluno a sério:
  // fica presa ao modo de teste, mesmo que tenha ficado ligada na configuração.
  const simular = modoDev() && !!store.config().simulacao;
  const m = obterMotor(s.id, simular);

  // O nome da aula já está no topo: a linha por baixo da barra de estado
  // repetia-o tal e qual, e deixou de existir.
  topo({
    kicker: `${a?.uc || ""} · Aula ${a?.numero || ""}`,
    titulo: a?.titulo || "Sessão",
    voltar: "#/aulas",
    direita: `<button class="icon-btn" id="btnAjustes" aria-label="Ajustes da legenda" title="Ajustes da legenda">${ICONE.ajustes}</button>`
  });

  render(`
    <div class="screen">
      <div class="sess-status">
        <span class="pulse" id="pulso"></span>
        <span id="estadoSess">${m.simular ? "Simulação · a legendar" : "A ligar…"}</span>
        <span class="right" id="relogio">00:00</span>
      </div>
      ${m.simular ? "" : `
      <!-- Medidor de entrada: separa «o microfone não capta» de «o
           reconhecedor não devolve nada», que são problemas diferentes e
           davam exatamente o mesmo ecrã parado. -->
      <div class="nivel-mic" id="nivelMic" hidden>
        <span class="barra"><i id="nivelBarra"></i></span>
        <span class="muted small" id="nivelTxt">a medir o microfone…</span>
      </div>`}
      <div id="avisoAsr"></div>
      ${m.simular ? `<div class="notice warn" style="margin:0">Modo de simulação — legendas de exemplo, sem áudio nem vídeo reais.</div>` : ""}
      ${a?.glossario ? "" : `<div class="notice warn" style="margin:0"><strong>Aula sem glossário</strong>Os termos técnicos não são contextualizados.</div>`}
      <div id="legenda"></div>
      <div id="parcial" class="linha parcial" hidden><span class="t"></span><span class="txt"></span></div>
      <div style="height:90px"></div>
    </div>
    <button class="novas-legendas" id="btnNovas" hidden>&#8595; Novas legendas</button>
    <div class="sess-actions">
      <button class="act" id="btnPausar"><span class="ico">&#10073;&#10073;</span><span>Pausar</span></button>
      <button class="act fab" id="btnPerguntar"><span class="ico">&#9995;</span><span>Fazer uma<br>pergunta</span></button>
      <button class="act danger" id="btnTerminar"><span class="ico">&#9632;</span><span>Terminar</span></button>
    </div>`);

  const elLegenda = $("#legenda"), elParcial = $("#parcial"), elEstado = $("#estadoSess");
  let ultimoParcial = "";
  const btnNovas = $("#btnNovas");

  /* Seguir a legenda só quando o aluno já está no fim. Se subiu para reler o
     que perdeu, fica onde está — puxá-lo de volta a cada frase nova tornava
     impossível reler, que é exatamente o que um aluno surdo precisa de poder
     fazer. Em troca aparece «Novas legendas», que o leva ao fim num toque. */
  const noFim = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 160;
  const irParaFim = (suave = false) => {
    const reduzido = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: document.documentElement.scrollHeight, behavior: suave && !reduzido ? "smooth" : "auto" });
    btnNovas.hidden = true;
  };

  function pintar({ seguir = noFim() } = {}) {
    const lim = limiar();
    elLegenda.innerHTML = s.linhas.map(l => htmlLinhaLegenda(l, lim, indice)).join("");
    if (seguir) irParaFim(); else btnNovas.hidden = false;
  }
  pintar({ seguir: true });

  const aoRolar = () => { if (!btnNovas.hidden && noFim()) btnNovas.hidden = true; };
  window.addEventListener("scroll", aoRolar, { passive: true });
  btnNovas.onclick = () => irParaFim(true);

  const relogio = setInterval(tick, 1000); tick();
  function tick() {
    const el = $("#relogio");
    if (!el) return;
    const d = Math.floor((Date.now() - s.inicio) / 1000);
    el.textContent = `${String(Math.floor(d / 60)).padStart(2, "0")}:${String(d % 60).padStart(2, "0")}`;
  }

  /* Os erros do reconhecedor estavam a ser deitados fora: só o "network" dava
     um toast e os outros desapareciam em silêncio. O resultado era o pior
     possível para quem usa — "A ligar…" para sempre, sem legendas e sem
     nenhuma pista do que fazer. São códigos da Web Speech API; traduzi-los é
     a diferença entre um ecrã parado e um problema que se resolve. */
  const ERROS_ASR = {
    "not-allowed": ["Microfone bloqueado", "O browser não deixa esta página ouvir o microfone. Toca no cadeado ao lado do endereço e permite o microfone."],
    "service-not-allowed": ["Reconhecimento bloqueado", "O browser bloqueou o serviço de reconhecimento de fala. Verifica as permissões do site."],
    "audio-capture": ["Sem microfone", "Não há microfone disponível neste dispositivo, ou está a ser usado por outra aplicação."],
    "network": ["Sem ligação ao reconhecimento", "No Chrome o reconhecimento de fala é feito nos servidores da Google, por isso precisa de internet. A app retoma sozinha quando a ligação voltar."],
    "language-not-supported": ["Português não disponível", "Este browser não reconhece pt-PT. Tenta no Chrome, ou usa o modo de simulação."],
    "sem-suporte": ["Browser sem reconhecimento de fala", "A Web Speech API existe no Chrome e no Edge. No Firefox e no Safari não há. Usa o modo de simulação para ver o fluxo."]
  };

  function mostrarErroAsr(codigo) {
    const cx = $("#avisoAsr");
    if (!cx) return;
    if (!codigo) { cx.innerHTML = ""; return; }
    const [titulo, corpo] = ERROS_ASR[codigo] || ["O reconhecimento falhou", `Código devolvido pelo browser: ${codigo}.`];
    cx.innerHTML = `<div class="notice danger" style="margin:0"><strong>${escapar(titulo)}</strong>${escapar(corpo)}</div>`;
  }

  const ESTADOS = {
    "a-ouvir": "A legendar", "a-retomar": "A retomar…",
    "sem-permissao": "Microfone recusado", "parado": "Em pausa"
  };
  function mostrarEstado() {
    if (m.emPausa) elEstado.textContent = "Em pausa";
    else if (m.simular) elEstado.textContent = "Simulação · a legendar";
    else if (m.estado) elEstado.textContent = ESTADOS[m.estado] || m.estado;
    $("#pulso").classList.toggle("parado", m.emPausa);
  }

  // O ecrã liga-se ao motor enquanto estiver à vista.
  m.ui = {
    novaLinha: () => pintar(),
    /* O resultado provisório também leva os termos destacados e tocáveis.
       Antes só as frases já fechadas eram marcadas, e o reconhecedor só as
       fecha quando o professor faz uma pausa: na prática o aluno via o termo
       passar sem o poder tocar (problema 1 dos testes). Só se volta a
       desenhar quando o HTML muda, para não perder o toque a meio. */
    parcial: (t) => {
      if (t == null) { elParcial.hidden = true; ultimoParcial = ""; return; }
      const seguir = noFim();
      const html = marcar(t, indice, { selo: false });
      elParcial.hidden = false;
      if (html !== ultimoParcial) { $(".txt", elParcial).innerHTML = html; ultimoParcial = html; }
      if (seguir) irParaFim();
    },
    estado: () => { if (!m.simular && !m.emPausa && m.estado === "a-ouvir") mostrarErroAsr(null); mostrarEstado(); },
    erro: (codigo) => mostrarErroAsr(codigo)
  };

  /* Mede o sinal do microfone, em paralelo com o reconhecedor. Sem isto,
     "não capta som" e "capta mas não reconhece" davam o mesmo ecrã, e são
     causas diferentes com soluções diferentes. */
  let pararNivel = null;
  async function medirMicrofone() {
    const cx = $("#nivelMic"), barra = $("#nivelBarra"), txt = $("#nivelTxt");
    if (!cx || !navigator.mediaDevices?.getUserMedia) return;
    /* No telemóvel não se mede. O medidor abre uma segunda captura do
       microfone ao lado do reconhecedor, e o Android só dá o microfone a um
       deles: o medidor ficava sem som e a app dizia «sem microfone» com o
       microfone a funcionar e a legenda a correr. Aí o estado do próprio
       reconhecedor chega para saber se está a ouvir. */
    if (asrNativo || /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return;
    cx.hidden = false;
    let ctx, fonte, stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      fonte = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      fonte.connect(an);
      const dados = new Uint8Array(an.frequencyBinCount);
      let houveSom = false, t0 = Date.now();

      const laco = setInterval(() => {
        if (!$("#nivelBarra")) return pararNivel && pararNivel();
        an.getByteTimeDomainData(dados);
        let pico = 0;
        for (const v of dados) pico = Math.max(pico, Math.abs(v - 128));
        const pct = Math.min(100, Math.round((pico / 60) * 100));
        barra.style.width = pct + "%";
        if (pct > 12) houveSom = true;
        txt.textContent = houveSom
          ? "microfone a captar"
          : (Date.now() - t0 > 6000 ? "sem som no microfone — fala ou verifica a entrada" : "a medir o microfone…");
      }, 120);

      pararNivel = () => {
        clearInterval(laco);
        try { fonte.disconnect(); ctx.close(); } catch {}
        stream.getTracks().forEach(t => t.stop());
        pararNivel = null;
      };
    } catch {
      /* Se o medidor não consegue o microfone, isso não quer dizer que o
         reconhecedor também não o tenha — pode ser só porque o reconhecedor
         já o está a usar. Esconde-se o medidor; os erros a sério chegam pelo
         próprio reconhecedor. */
      cx.hidden = true;
    }
  }

  // Arranca só da primeira vez; ao voltar a este ecrã o motor já está a correr.
  if (!m.simular && !asrDisponivel) {
    elEstado.textContent = "Sem reconhecimento de fala";
    mostrarErroAsr("sem-suporte");
  } else {
    if (!m.iniciado) m.arrancar();
    if (!m.simular && !m.emPausa) medirMicrofone();
    if (m.erro) mostrarErroAsr(m.erro);
  }

  function pintarPausa() {
    const b = $("#btnPausar");
    b.querySelector("span:last-child").textContent = m.emPausa ? "Retomar" : "Pausar";
    b.querySelector(".ico").innerHTML = m.emPausa ? "&#9654;" : "&#10073;&#10073;";
    mostrarEstado();
  }
  pintarPausa();

  $("#btnPausar").onclick = () => {
    if (m.emPausa) { m.retomar(); if (!m.simular) medirMicrofone(); }
    else { m.pausar(); if (pararNivel) pararNivel(); }
    pintarPausa();
  };

  elLegenda.addEventListener("click", (ev) => {
    const el = ev.target.closest(".termo");
    if (el) abrirTermo(el.dataset.termo, s, a);
  });
  /* No resultado provisório o texto é redesenhado várias vezes por segundo, e
     um clique (que exige descer e subir sobre o mesmo elemento) perdia-se se
     o texto mudasse a meio do toque. `pointerup` dispara sobre o que estiver
     debaixo do dedo ao levantar, e o gesto de rolar não o dispara. */
  elParcial.addEventListener("pointerup", (ev) => {
    const el = ev.target.closest(".termo");
    if (el) abrirTermo(el.dataset.termo, s, a);
  });
  elParcial.addEventListener("keydown", (ev) => {
    const el = ev.target.closest(".termo");
    if (el && (ev.key === "Enter" || ev.key === " ")) { ev.preventDefault(); abrirTermo(el.dataset.termo, s, a); }
  });

  /* Ajustes da legenda: dentro da sessão, numa folha. Antes levavam às
     definições da IAG, que não tinham nenhum ajuste da legenda — e sair da
     sessão desligava-a. */
  $("#btnAjustes").onclick = () => {
    const { back, fechar } = abrirFolha(`
      <h3>Ajustes da legenda</h3>
      <div class="stack" id="ctlLegenda" style="margin-top:12px"></div>
      <button class="btn sec" id="fecharAjustes" style="margin-top:18px">Fechar</button>`, { rotulo: "Ajustes da legenda" });
    controlosLegenda($("#ctlLegenda", back));
    $("#fecharAjustes", back).onclick = fechar;
    $("[aria-pressed='true']", back)?.focus();
  };

  $("#btnPerguntar").onclick = () => abrirPergunta(s);

  /* Terminar pede confirmação. Uma aula dá-se uma vez: um toque sem querer a
     meio da aula acabava com a sessão sem volta. A opção segura (continuar)
     é a que fica destacada e com o foco. */
  $("#btnTerminar").onclick = () => {
    const { back, fechar } = abrirFolha(`
      <h3>Terminar a aula?</h3>
      <p class="corpo" style="margin-top:6px">A legendagem pára e passas ao resumo. Depois de terminar não dá para retomar esta aula.</p>
      <div class="stack" style="margin-top:16px">
        <button class="btn" id="continuarAula">Continuar a aula</button>
        <button class="btn ghost danger" id="confirmarTerminar">Terminar a aula</button>
      </div>`, { rotulo: "Terminar a aula?" });
    $("#continuarAula", back).onclick = fechar;
    $("#continuarAula", back).focus();
    $("#confirmarTerminar", back).onclick = () => {
      fechar();
      m.parar();
      s.fim = Date.now();
      store.guardarSessao(s);
      location.hash = `#/resumo/${s.id}`;
    };
  };

  // Sair deste ecrã já não pára a legendagem: só desliga a vista do motor.
  limpezaEcra = () => {
    if (motor === m) m.ui = null;
    window.removeEventListener("scroll", aoRolar);
    clearInterval(relogio);
    if (pararNivel) pararNivel();
  };
}

/* --- folha de explicação do termo (estado do E04) --- */

async function abrirTermo(termo, s, a, { registar = true } = {}) {
  const dados = (a?.glossario?.termos || []).find(t => t.termo === termo);
  const back = document.createElement("div");
  back.className = "sheet-back";
  back.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-label="Significado de ${escapar(termo)}">
      <div class="sheet-grip"></div>
      <div class="row between" style="margin-bottom:8px">
        <h3 style="margin:0">${escapar(termo)}</h3>
        ${dados && typeof dados.confianca === "number"
          ? `<span class="badge ${dados.confianca < limiar() ? "warn" : "ok"}" title="Confiança com que a IAG classificou isto como terminologia da disciplina. Não mede se o reconhecimento ouviu bem.">termo da disciplina · ${pct(dados.confianca)}</span>` : ""}
      </div>
      <div class="corpo" id="corpoTermo"><span class="muted">A procurar…</span></div>
      <button class="btn sec" id="fecharTermo" style="margin-top:20px">Fechar</button>
    </div>`;
  document.body.appendChild(back);

  const fechar = () => back.remove();
  $("#fecharTermo", back).onclick = fechar;
  back.onclick = e => { if (e.target === back) fechar(); };

  // Consultar depois da aula (no resumo ou na ficha) não altera o registo dos
  // termos que o aluno precisou de consultar DURANTE a aula (indicador do OBJ01).
  if (registar && !s.fim && !s.consultas.includes(termo)) { s.consultas.push(termo); store.guardarSessao(s); }

  const contexto = s.linhas.slice(-6).map(l => l.texto).join(" ");
  try {
    const r = await IA.explicarTermo(termo, { contexto, material: "" });
    const corpo = $("#corpoTermo", back);
    if (!corpo) return;
    if (!r.texto) {
      corpo.innerHTML = `<div class="notice warn" style="margin:0"><strong>Sem informação suficiente</strong>Os materiais desta aula não explicam este termo.${IA.temChave() ? "" : " Configura uma chave da IAG nas definições."}</div>`;
      return;
    }
    corpo.innerHTML = escapar(r.texto)
      + (r.slide ? `<div><span class="origem">&#9633; origem: slide ${r.slide} da aula</span></div>` : "")
      + (r.origem ? `<div class="muted small" style="margin-top:8px">${escapar(r.origem)}</div>` : "");
  } catch (e) {
    const corpo = $("#corpoTermo", back);
    if (corpo) corpo.innerHTML = `<div class="notice danger" style="margin:0"><strong>Não foi possível explicar</strong>${escapar(IA.explicarErro(e.message))}</div>`;
  }
}

/* ───────────────── E06/E07 · pergunta (sobreposição do E04) ───────────────── */

function abrirPergunta(s) {
  const back = document.createElement("div");
  back.className = "sheet-back pergunta";
  // Telemóvel: ocupa o ecrã todo, para a câmara mostrar a pessoa inteira.
  // Ecrã largo: fica ancorado à direita e a aula continua a legendar à
  // esquerda — tapar a aula para perguntar sobre a aula era o problema a evitar.
  back.innerHTML = `
    <div class="sheet alta" role="dialog" aria-modal="true" aria-label="Fazer uma pergunta">
      <div id="passo"></div>
    </div>`;
  document.body.appendChild(back);
  document.body.classList.add("com-pergunta");

  const passo = $("#passo", back);
  let camara = null;
  let texto = "";        // o que vai ser dito: escrito, soletrado, ou as duas coisas

  const fechar = () => {
    if (camara) camara.parar();
    pararFala();
    retomarLegenda();
    back.remove();
    document.body.classList.remove("com-pergunta");
  };
  back.onclick = e => { if (e.target === back) fechar(); };

  /* A legenda e a voz não podem usar o áudio ao mesmo tempo. No Android o
     reconhecedor fica com o microfone e a fala sai muda, ou nem sai; e onde
     sai, a legenda ouvia a própria pergunta e escrevia-a como se fosse o
     professor. Por isso a legenda pára só enquanto a pergunta é dita, e
     retoma logo a seguir. */
  let legendaParada = false;
  function pararLegenda() {
    const m = motorAtivo();
    if (m && !m.simular && !m.emPausa && m.iniciado) { try { m.asr.parar(); } catch {} legendaParada = true; }
  }
  function retomarLegenda() {
    if (!legendaParada) return;
    legendaParada = false;
    const m = motorAtivo();
    if (m && !m.emPausa) { try { m.asr.iniciar(); } catch {} }
  }

  /* E06 — câmara e texto no mesmo ecrã.

     A pergunta é um campo de texto simples. O que a câmara reconhece entra
     nesse campo, letra a letra, e o aluno corrige à mão o que quiser — antes
     havia uma faixa à parte com botões de espaço, apagar e limpar, que só
     mexiam no que a câmara tinha lido e confundiam: o próprio campo de texto
     já faz isso tudo.

     Dois modos de câmara, e a diferença é dita ao utilizador:
       · alfabeto ASL    — modelo pré-treinado, PROVISÓRIO e NÃO é LGP (asl.js)
       · gestos gravados — k-NN sobre as amostras dele (lgp.js)
     Em qualquer caso, a pergunta é confirmada antes de ser dita (RN06). */
  function passoCamara() {
    const st = LGP.estatisticas();
    const temGestos = st.classes > 0;
    let modo = temGestos ? "gestos" : "asl";

    desenhar();

    function trocarModo(m) {
      if (m === modo) return;
      texto = $("#txtPergunta", back)?.value ?? texto;
      if (camara) camara.parar();
      modo = m;
      desenhar();
    }

    function desenhar() {
      const asl = modo === "asl";
      const tabs = temGestos || modoDev();

      passo.innerHTML = `
        <div class="pq-topo">
          <button class="icon-btn" id="btnFechar" aria-label="Fechar e voltar à aula" title="Voltar à aula">${ICONE.fechar}</button>
          <h3>Fazer uma pergunta</h3>
        </div>
        ${tabs ? `
          <div class="tabs compacto" role="tablist">
            <button role="tab" data-modo="asl" aria-selected="${asl}">Alfabeto ASL</button>
            <button role="tab" data-modo="gestos" aria-selected="${!asl}">Gestos${temGestos ? ` ${st.classes}` : ""}</button>
          </div>` : ""}

        <div class="camera-wrap pq">
          <video id="cam" autoplay playsinline muted></video>
          <canvas id="pontos"></canvas>
          <div class="gesto-chip" id="chip" hidden>—</div>
          <div class="camera-hint curta" id="hint">A pedir acesso à câmara…</div>
          <div class="pq-modo">${asl
            ? "Alfabeto americano (ASL) — não é LGP"
            : `Reconhece só os ${st.classes} gesto${st.classes > 1 ? "s" : ""} que gravaste`}</div>
        </div>

        <form class="pq-escrever" id="frmPergunta" autocomplete="off">
          <label class="sr-only" for="txtPergunta">Pergunta</label>
          <input type="text" id="txtPergunta" class="pq-input" enterkeyhint="send"
                 placeholder="${asl ? "Soletra com a mão ou escreve…" : "Faz um gesto ou escreve…"}"
                 value="${escapar(texto)}">
          <button class="btn" id="btnSeguinte" type="submit">Dizer em voz alta</button>
        </form>
        <div class="pq-rodape">${asl
          ? "Uma letra de cada vez, com a mão parada. Para repetir uma letra, baixa a mão e volta a fazê-la. J e Z ficam de fora."
          : "Mantém a mão parada até o gesto ser aceite."}
          ${!temGestos && modoDev() ? ` <button class="ligacao" id="btnGravar" type="button">Gravar gestos de LGP</button>` : ""}
          <span class="muted"> A imagem não sai do dispositivo.</span></div>`;

      $$("[data-modo]", back).forEach(b => b.onclick = () => trocarModo(b.dataset.modo));
      $("#btnFechar", back).onclick = fechar;
      $("#btnGravar", back) && ($("#btnGravar", back).onclick = () => { fechar(); location.hash = "#/gestos"; });
      $("#frmPergunta", back).onsubmit = (e) => {
        e.preventDefault();
        texto = $("#txtPergunta", back).value.trim();
        if (!texto) { toast("Escreve ou soletra a pergunta primeiro."); return; }
        if (camara) { camara.parar(); camara = null; }
        passoConfirmar();
      };
      arrancarCamara();
    }

    /* Junta ao campo o que a câmara aceitou. Letras soletradas juntam-se sem
       espaço; gestos com nome de palavra (SIM, OBRIGADO) levam espaço. */
    function acrescentar(etiqueta) {
      const el = $("#txtPergunta", back);
      if (!el) return;
      const atual = el.value;
      const letra = etiqueta.length === 1;
      const sep = !atual || atual.endsWith(" ") || letra ? "" : " ";
      el.value = atual + sep + (letra ? etiqueta.toLowerCase() : etiqueta);
      texto = el.value;
      el.scrollLeft = el.scrollWidth;
      // Confirmação que não depende de som: o campo pisca e o telemóvel vibra.
      el.classList.remove("aceite"); void el.offsetWidth; el.classList.add("aceite");
      try { navigator.vibrate && navigator.vibrate(35); } catch {}
    }

    async function arrancarCamara() {
      // Só aceita quando dez frames seguidos concordam: confirma o gesto e,
      // enquanto a mão se move entre letras, não emite nada.
      const suave = LGP.criarSuavizador({ janela: 10, limiar: 0.6 });

      if (modo === "asl") {
        const c = await IAASL.carregarModeloASL();
        if (!c.ok) {
          const h = $("#hint", back);
          if (h) h.textContent = "Não foi possível carregar o alfabeto. Podes escrever a pergunta.";
          return;
        }
      }

      camara = LGP.criarCaptura({
        video: $("#cam", back),
        canvas: $("#pontos", back),
        onResultado: (r) => {
          const chip = $("#chip", back);
          if (!chip) return;
          if (!r) { chip.hidden = true; suave.empurrar(null); return; }

          const previsao = modo === "asl"
            ? IAASL.classificarASL(r.raw, { largura: r.largura, altura: r.altura })
            : r.previsao;

          const arriscada = previsao && previsao.arriscada;
          const sv = suave.empurrar(arriscada ? null : previsao);
          chip.hidden = false;
          chip.textContent = sv.etiqueta
            ? `${sv.etiqueta} · ${Math.round(sv.confianca * 100)}%`
            : arriscada ? `${previsao.etiqueta}? · ${Math.round(previsao.confianca * 100)}%`
            : "mão detetada";

          if (sv.pronto && sv.novo) {
            suave.confirmar(sv.etiqueta);
            acrescentar(sv.etiqueta);
          }
        },
        onErro: (e) => {
          const h = $("#hint", back);
          if (h) h.textContent = e.message === "camara-recusada"
            ? "A câmara foi recusada. Podes escrever a pergunta."
            : "Não foi possível abrir a câmara. Podes escrever a pergunta.";
        }
      });

      const ok = await camara.iniciar();
      const h = $("#hint", back);
      if (ok && h) h.textContent = modo === "asl"
        ? "Faz uma letra e mantém a mão parada"
        : "Faz um gesto e mantém a mão parada";
    }
  }

  /* E07 — confirmar (RN06) e dizer */
  function passoConfirmar() {
    const vol = store.config().volume ?? 1;
    passo.innerHTML = `
      <div class="pq-topo">
        <button class="icon-btn" id="btnVoltar" aria-label="Voltar a editar" title="Editar">${ICONE.voltar || "&#8592;"}</button>
        <h3>Confirmar a pergunta</h3>
      </div>
      <div class="pq-confirmar">
        <p class="muted small" style="margin:0 0 8px">Vai ser dita em voz alta na sala:</p>
        <div class="pq-texto">«${escapar(texto)}»</div>
        <div class="field" style="margin-top:18px">
          <label for="vol">Volume</label>
          <input type="range" id="vol" min="0" max="1" step="0.05" value="${vol}">
        </div>
      </div>
      <div class="pq-acoes">
        <button class="btn" id="btnDizer">&#128266; Dizer em voz alta</button>
        <button class="btn sec" id="btnEditar">Editar</button>
      </div>`;
    $("#vol", back).oninput = e => store.guardarConfig({ volume: Number(e.target.value) });
    $("#btnVoltar", back).onclick = passoCamara;
    $("#btnEditar", back).onclick = passoCamara;
    $("#btnDizer", back).onclick = () => dizer(true);
  }

  async function dizer(registar) {
    if (registar) {
      s.perguntas.push({ t: Date.now(), texto });
      store.guardarSessao(s);
    }
    passo.innerHTML = `
      <div class="speaking">
        <div class="bars"><i></i><i></i><i></i><i></i><i></i></div>
        <div class="pq-texto">«${escapar(texto)}»</div>
        <div class="muted" id="estadoFala" role="status">A dizer em voz alta…</div>
      </div>`;

    pararLegenda();
    const r = await falar(texto, { lingua: "pt-PT", volume: store.config().volume ?? 1 });
    retomarLegenda();
    if (!$("#estadoFala", back)) return;

    /* O aluno surdo não ouve se saiu som. Por isso o ecrã diz o que aconteceu
       e, se a voz falhou, deixa mostrar a pergunta em letra grande — o
       professor lê-a no telemóvel. */
    const falhou = !r.ok;
    passo.innerHTML = `
      <div class="speaking">
        ${falhou ? "" : `<div class="pq-feito" aria-hidden="true">&#10003;</div>`}
        <div class="pq-texto">«${escapar(texto)}»</div>
        <div class="${falhou ? "notice danger" : "muted"}" role="status" style="${falhou ? "margin:0" : ""}">${falhou
          ? `<strong>Não foi possível dizer em voz alta</strong>${escapar(r.motivo === "sem-api"
              ? "Este dispositivo não tem síntese de voz."
              : "Confirma que o volume não está no mínimo. Podes mostrar a pergunta ao professor.")}`
          : "A pergunta foi dita. Confirma com o volume do telemóvel ligado."}</div>
      </div>
      <div class="pq-acoes">
        <button class="btn" id="btnRepetir">&#128266; Dizer outra vez</button>
        <button class="btn sec" id="btnOutra">Fazer outra pergunta</button>
        <button class="btn sec" id="btnMostrar">Mostrar ao professor</button>
        <button class="btn ghost" id="voltarAula">Voltar à aula</button>
      </div>`;
    /* Abre logo um campo novo, sem passar pela transcrição (problema 5). A
       pergunta anterior já ficou registada; o texto parte vazio. */
    $("#btnOutra", back).onclick = () => { texto = ""; passoCamara(); };
    $("#btnRepetir", back).onclick = () => dizer(false);
    $("#btnMostrar", back).onclick = mostrarAoProfessor;
    $("#voltarAula", back).onclick = fechar;
  }

  /* A pergunta em letra muito grande, para virar o telemóvel ao professor. */
  function mostrarAoProfessor() {
    const ecra = document.createElement("div");
    ecra.className = "pq-mostrar";
    ecra.setAttribute("role", "dialog");
    ecra.setAttribute("aria-label", "Pergunta para mostrar ao professor");
    ecra.innerHTML = `<div class="pq-mostrar-texto">${escapar(texto)}</div>
      <div class="pq-mostrar-dica">Toca para fechar</div>`;
    ecra.onclick = () => ecra.remove();
    document.body.appendChild(ecra);
  }

  passoCamara();
}

/* ───────────────── E08/E09 · resumo ───────────────── */

async function ecraResumo(sid) {
  const s = store.sessao(sid);
  if (!s) return (location.hash = "#/aulas");
  const a = store.aula(s.aulaId);
  marcarTab("historico");
  topo({ kicker: `${a?.uc || ""} · Aula ${a?.numero || ""}`, titulo: a?.titulo || "Resumo", voltar: "#/historico" });

  const transcricao = s.linhas.map(l => l.texto).join(" ");

  render(`
    <div class="screen">
      <div class="muted small">${dataCurta(s.inicio)} · ${duracao((s.fim || Date.now()) - s.inicio)}</div>
      <div id="vista" class="stack" style="gap:14px"></div>
    </div>`);

  if (!s.resumo) {
    $("#vista").innerHTML = `<div class="notice info"><strong>A gerar o material de revisão</strong>${IA.temChave() ? "A IAG está a resumir a aula…" : "Sem chave da IAG: a usar a heurística local, que é pobre."}</div>`;
    try {
      const r = await IA.gerarResumoEFicha(transcricao, { material: "", titulo: a?.titulo || "" });
      s.resumo = { pontos: r.pontos, origem: r.origem };
      s.ficha = r.perguntas;
    } catch (e) {
      s.resumo = { pontos: [], origem: "falhou: " + e.message };
      s.ficha = [];
    }
    store.guardarSessao(s);
  }

  const pontos = s.resumo?.pontos || [];
  const indiceResumo = indexar(a?.glossario?.termos || []);
  $("#vista").innerHTML = `
    <div class="card">
      <b>Pontos principais</b>
      ${pontos.length ? pontos.map((p, i) => `
        <div class="ponto">
          <span class="n">${i + 1}</span>
          <span class="corpo">${marcar(p.texto, indiceResumo, { selo: false })}
            ${p.slide ? `<span class="slide-ref">slide ${p.slide}</span>` : ""}
            ${p.incerto ? `<span class="slide-ref incerto">incerto</span>` : ""}
          </span>
        </div>`).join("") : `<p class="muted" style="margin-top:10px">Não foi possível gerar pontos a partir desta sessão.</p>`}
      <div class="muted small" style="margin-top:12px">origem: ${escapar(s.resumo?.origem || "—")}</div>
      ${pontos.some(p => indiceResumo.idx.size && encontrar(p.texto, indiceResumo).length)
        ? `<div class="muted small" style="margin-top:4px">Toca num termo a amarelo para rever o seu significado.</div>` : ""}
    </div>
    ${/* A ficha de revisão logo a seguir aos pontos principais, em botão
         principal: estava no fim da página, ao lado de «Exportar», e um
         participante não a encontrou (problema 7). */
      `
    <a class="btn ficha-destaque" href="#/revisao/${s.id}">
      Ficha de revisão${s.ficha?.length ? ` <span class="ficha-n">${s.ficha.length} ${s.ficha.length === 1 ? "pergunta" : "perguntas"}</span>` : ""}
    </a>`}

    ${a?.glossario ? `<div class="card"><b>Termos desta aula</b>
      <div class="chips" style="margin-top:10px">${a.glossario.termos.map(t =>
        `<button type="button" class="chip${s.consultas.includes(t.termo) ? "" : " plain"}" data-termo-chip="${escapar(t.termo)}">${escapar(t.termo)}</button>`).join("")}</div>
      <div class="muted small" style="margin-top:10px">a amarelo, os termos que consultaste durante a aula · toca num termo para ver o significado</div></div>` : ""}

    ${htmlTranscricao(s, a)}

    <div class="row" style="gap:10px">
      <button class="btn sec" id="btnExportar">Exportar</button>
    </div>

    <div class="notice info">Não foi guardado áudio nem vídeo desta aula.</div>`;

  $("#btnExportar").onclick = () => exportar(s, a);
  $("#vista").addEventListener("click", (ev) => {
    const chip = ev.target.closest("[data-termo-chip]");
    if (chip) return abrirTermo(chip.dataset.termoChip, s, a, { registar: false });
    const el = ev.target.closest(".termo");
    if (el) abrirTermo(el.dataset.termo, s, a, { registar: false });
  });
}

/** A legenda completa da aula, para reler dentro da app sem ter de exportar.
 *  Recolhida por omissão: numa aula de 90 minutos são centenas de frases, e
 *  quem abre o resumo quer primeiro os pontos principais. As frases ouvidas
 *  com pouca confiança ficam marcadas como na aula. */
function htmlTranscricao(s, a) {
  const linhas = s.linhas || [];
  const lim = limiar();
  const indice = indexar(a?.glossario?.termos || []);
  const incertas = linhas.filter(l => incerteza(l, lim, indice)).length;
  return `
    <details class="card transcricao">
      <summary>
        <b>Transcrição</b>
        <span class="muted small">${linhas.length} ${linhas.length === 1 ? "frase" : "frases"}${
          incertas ? ` · ${incertas} mal ${incertas === 1 ? "ouvida" : "ouvidas"}` : ""}</span>
      </summary>
      ${linhas.length ? `
        ${incertas ? `<p class="muted small transcricao-nota">Sublinhado a tracejado: frase que o reconhecimento ouviu com menos de ${Math.round(lim * 100)}% de confiança, em que hesitou entre versões ou em que um termo teve de ser corrigido. Pode ter sido mal ouvida.</p>` : ""}
        <div class="legenda-texto">${linhas.map(l => htmlLinhaLegenda(l, lim, indice)).join("")}</div>`
      : `<p class="muted" style="margin-top:10px">Não ficou nenhuma frase registada nesta aula.</p>`}
    </details>`;
}

/** Exportar leva o resumo, a ficha e a transcrição completa — é aqui que o
 *  E08 (transcrição guardada) chega às mãos do aluno. */
function exportar(s, a) {
  const L = [];
  L.push(`# ${a?.uc || "Aula"} · Aula ${a?.numero || ""} — ${a?.titulo || ""}`);
  L.push(`${new Date(s.inicio).toLocaleString("pt-PT")} · ${duracao((s.fim || Date.now()) - s.inicio)}`, "");
  L.push("## Pontos principais", "");
  (s.resumo?.pontos || []).forEach((p, i) =>
    L.push(`${i + 1}. ${p.texto}${p.slide ? ` (slide ${p.slide})` : ""}${p.incerto ? " [incerto]" : ""}`));
  if (s.ficha?.length) {
    L.push("", "## Ficha de revisão", "");
    s.ficha.forEach((q, i) => L.push(`${i + 1}. ${q.pergunta}`, `   R: ${q.resposta}`, ""));
  }
  if (a?.glossario) {
    L.push("", "## Termos da aula", "");
    a.glossario.termos.forEach(t => L.push(`- ${t.termo}${t.explicacao ? `: ${t.explicacao}` : ""}`));
  }
  L.push("", "## Transcrição", "");
  s.linhas.forEach(l => L.push(`[${horas(l.t)}] ${l.texto}`));
  L.push("", "_Não foi guardado áudio nem vídeo desta aula._");

  const conteudo = L.join("\n");
  const base = `${a?.uc || "aula"}-aula${a?.numero || ""}`
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "aula";
  guardarFicheiro(`${base}.md`, conteudo);
}

/* Três caminhos, do mais fiável para o menos:
   1. Na app Android: o WebView ignora downloads de blobs, por isso o botão
      não fazia nada. A app abre o «Guardar como» do Android (ExportarBridge).
   2. No telemóvel, no browser: a folha de partilha do sistema — guardar em
      Ficheiros, no Drive, enviar por e-mail.
   3. No resto: download normal. */
function guardarFicheiro(nome, conteudo) {
  const ponte = window.ContextoExportar;
  if (ponte) {
    window.__contextoExportar = (estado) => {
      if (estado === "ok") toast("Ficheiro guardado.");
      else if (estado === "erro") toast("Não foi possível guardar o ficheiro.");
    };
    try { ponte.guardar(nome, conteudo); return; } catch { /* segue para os outros caminhos */ }
  }

  const movel = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
  if (movel && navigator.share && navigator.canShare) {
    // O Chrome só partilha ficheiros de tipos conhecidos; .md nem sempre é.
    const opcoes = [new File([conteudo], nome, { type: "text/markdown" }),
                    new File([conteudo], nome.replace(/\.md$/, ".txt"), { type: "text/plain" })];
    const f = opcoes.find(x => { try { return navigator.canShare({ files: [x] }); } catch { return false; } });
    if (f) {
      navigator.share({ files: [f], title: nome })
        .then(() => toast("Ficheiro partilhado."))
        .catch(e => { if (e && e.name !== "AbortError") descarregar(nome, conteudo); });
      return;
    }
  }
  descarregar(nome, conteudo);
}

function descarregar(nome, conteudo) {
  const blob = new Blob([conteudo], { type: "text/markdown;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const el = document.createElement("a");
  el.href = url;
  el.download = nome;
  el.style.display = "none";
  document.body.appendChild(el);          // alguns browsers móveis ignoram o clique fora do documento
  el.click();
  el.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  toast("Ficheiro descarregado — vê a pasta de Transferências.");
}

/* ───────────────── ficha de revisão ───────────────── */

function ecraRevisao(sid) {
  const s = store.sessao(sid);
  if (!s) return (location.hash = "#/aulas");
  const a = store.aula(s.aulaId);
  marcarTab("historico");
  topo({ kicker: "Ficha de revisão", titulo: a?.titulo || "Revisão", voltar: `#/resumo/${s.id}` });

  const qs = s.ficha || [];
  const indiceFicha = indexar(a?.glossario?.termos || []);
  render(`
    <div class="screen">
      ${qs.length ? `<div class="card">${qs.map((q, i) => `
        <div class="qa">
          <div class="q">${i + 1}. ${marcar(q.pergunta, indiceFicha, { selo: false })} ${q.slide ? `<span class="slide-ref">slide ${q.slide}</span>` : ""}</div>
          <button class="btn ghost sm" data-resp="${i}" style="padding-left:0">Mostrar resposta</button>
          <div class="a" id="resp${i}" hidden>${marcar(q.resposta, indiceFicha, { selo: false })}</div>
        </div>`).join("")}</div>`
      : `<div class="empty"><div class="big">${ICONE.sessao}</div><p>Sem ficha de revisão para esta sessão.${IA.temChave() ? "" : " Configura uma chave da IAG para a gerar."}</p></div>`}
    </div>`);

  $$("[data-resp]").forEach(b => b.onclick = () => {
    const d = $("#resp" + b.dataset.resp);
    d.hidden = !d.hidden;
    b.textContent = d.hidden ? "Mostrar resposta" : "Esconder resposta";
  });
  $(".screen").addEventListener("click", (ev) => {
    const el = ev.target.closest(".termo");
    if (el) abrirTermo(el.dataset.termo, s, a, { registar: false });
  });
}

/* ───────────────── E10 · histórico ───────────────── */

function ecraHistorico() {
  marcarTab("historico");
  topo({ kicker: "Sessões anteriores", titulo: "Histórico" });

  const ss = store.sessoes().filter(s => s.fim);
  if (!ss.length) {
    render(`
      <div class="screen">
        <div class="empty"><div class="big">${ICONE.historico}</div>
          <p>Ainda não terminaste nenhuma sessão.<br>Quando terminares uma aula, o resumo e a transcrição ficam aqui.</p></div>
      </div>`);
    return;
  }

  const totalMin = ss.reduce((t, s) => t + (s.fim - s.inicio), 0);
  const grupos = agruparPorData(ss);
  render(`
    <div class="screen">
      <div class="hist-totais">
        <div><b>${ss.length}</b><span>${ss.length === 1 ? "aula assistida" : "aulas assistidas"}</span></div>
        <div><b>${duracao(totalMin)}</b><span>de legenda</span></div>
        <div><b>${ss.reduce((t, s) => t + (s.perguntas?.length || 0), 0)}</b><span>perguntas feitas</span></div>
      </div>
      ${grupos.map(g => `
        <section class="hist-grupo" aria-label="${g.nome}">
          <h3 class="hist-grupo-titulo">${g.nome}</h3>
          ${g.sessoes.map(cartaoSessao).join("")}
        </section>`).join("")}
    </div>`);

  $$("[data-sessao]").forEach(b => b.onclick = () => location.hash = `#/resumo/${b.dataset.sessao}`);
}

/** Hoje, Ontem, Últimos 7 dias e Mais antigas — conta por dias de calendário,
 *  não por blocos de 24 horas, para uma aula de ontem à noite não ser «hoje». */
function agruparPorData(ss) {
  const meiaNoite = new Date(); meiaNoite.setHours(0, 0, 0, 0);
  const dias = ts => Math.floor((meiaNoite - new Date(ts).setHours(0, 0, 0, 0)) / 86400000);
  const nomes = ["Hoje", "Ontem", "Últimos 7 dias", "Mais antigas"];
  const grupos = nomes.map(nome => ({ nome, sessoes: [] }));
  ss.forEach(s => {
    const d = dias(s.inicio);
    grupos[d <= 0 ? 0 : d === 1 ? 1 : d < 7 ? 2 : 3].sessoes.push(s);
  });
  return grupos.filter(g => g.sessoes.length);
}

function cartaoSessao(s) {
  const a = store.aula(s.aulaId);
  const data = new Date(s.inicio);
  const lim = limiar();
  const n = s.linhas?.length || 0;
  const indiceHist = indexar(a?.glossario?.termos || []);
  const mal = (s.linhas || []).filter(l => incerteza(l, lim, indiceHist)).length;
  const consultas = s.consultas?.length || 0;
  const perguntas = s.perguntas?.length || 0;
  const ponto = s.resumo?.pontos?.[0]?.texto;
  const plural = (k, um, varios) => `${k} ${k === 1 ? um : varios}`;
  return `
    <button class="card tappable hist-cartao" data-sessao="${s.id}"
            aria-label="${escapar(a?.titulo || "Sessão")}, ${data.toLocaleDateString("pt-PT", { day: "numeric", month: "long" })}">
      <span class="hist-data" aria-hidden="true">
        <b>${data.getDate()}</b>
        <span>${data.toLocaleDateString("pt-PT", { month: "short" }).replace(".", "")}</span>
      </span>
      <span class="hist-corpo">
        <span class="aula-uc">${escapar(a?.uc || "Aula removida")}${a?.numero ? ` · Aula ${a.numero}` : ""}</span>
        <span class="hist-titulo">${escapar(a?.titulo || "Sessão")}</span>
        <span class="hist-meta">${horas(s.inicio)} · ${duracao(s.fim - s.inicio)}</span>
        ${ponto
          ? `<span class="hist-resumo">${escapar(ponto)}</span>`
          : `<span class="hist-resumo pendente">Resumo ainda por gerar — abre para o criar.</span>`}
        <span class="hist-stats">
          <span class="badge info">${plural(n, "frase", "frases")}</span>
          ${mal ? `<span class="badge warn" title="Frases ouvidas com pouca confiança">${plural(mal, "mal ouvida", "mal ouvidas")}</span>` : ""}
          ${consultas ? `<span class="badge info">${plural(consultas, "termo consultado", "termos consultados")}</span>` : ""}
          ${perguntas ? `<span class="badge info">${plural(perguntas, "pergunta", "perguntas")}</span>` : ""}
        </span>
      </span>
      <span class="hist-seta" aria-hidden="true">›</span>
    </button>`;
}

/* ───────────────── recolha de gestos ───────────────── */

function ecraGestos() {
  marcarTab("aulas");
  topo({ kicker: "LGP", titulo: "Gravar gestos", voltar: () => history.back() });

  render(`
    <div class="screen">
      <!-- Dois modos, e a distinção é o ponto todo: um aprende o que lhe
           mostrares, o outro já sabe um alfabeto que não é o nosso. Antes, o
           alfabeto só existia dentro de uma sessão, atrás de «fazer uma
           pergunta» — quem vinha a este ecrã esperar tradução via a câmara,
           via a mão detetada, e nunca uma letra. -->
      <div class="tabs" role="tablist" style="margin-bottom:14px">
        <button role="tab" data-g="gravar" aria-selected="true">Gestos</button>
        <button role="tab" data-g="alfabeto" aria-selected="false">Alfabeto LGP</button>
        <button role="tab" data-g="asl" aria-selected="false">Alfabeto ASL</button>
      </div>

      <div class="notice warn" id="avisoModo">
        <strong>A app não sabe LGP — aprende o que lhe mostrares</strong>
        Grava cada gesto sob a etiqueta que quiseres. Aprende o gesto correto antes de gravar, senão ensinas-lhe um erro e ela fica confiante nele.
      </div>

      <div class="camera-wrap" style="aspect-ratio:1/1">
        <video id="cam" autoplay playsinline muted></video>
        <canvas id="pontos"></canvas>
        <div class="gesto-chip" id="chip" hidden>—</div>
        <div class="camera-hint" id="hint">A carregar a deteção de mãos…</div>
      </div>
      <div id="falhaGestos"></div>

      <!-- Assistente do alfabeto LGP. Não há modelo público, mas há 26 formas
           de mão e uma câmara: em dez minutos fica um classificador treinado
           por quem o vai usar. Aprende quem grava, e isso tem de ser dito. -->
      <div class="card" id="alfPainel" hidden>
        <div class="row between" style="margin-bottom:10px">
          <b id="alfTitulo">Alfabeto LGP</b>
          <span class="muted small" id="alfProgresso"></span>
        </div>
        <div class="alf-letra" id="alfLetra">A</div>
        <div class="muted small" id="alfNota" style="margin-top:6px"></div>
        <div class="row" style="gap:10px;margin-top:14px">
          <button class="btn sec grow" id="alfAnterior">◀</button>
          <button class="btn grow" id="alfGravar" style="flex:2">Gravar</button>
          <button class="btn sec grow" id="alfSeguinte">▶</button>
        </div>
        <div class="chips" id="alfGrelha" style="margin-top:14px"></div>
        <div class="muted small" style="margin-top:10px">
          Faz a forma, mantém-na parada e carrega em gravar: são 20 imagens em
          dois segundos, e avança sozinho para a letra seguinte. Grava cada
          letra com a mão em posições ligeiramente diferentes — um classificador
          que só viu uma pose falha assim que a mão roda.
        </div>
      </div>

      <div class="card" id="aslPainel" hidden>
        <div class="row between" style="margin-bottom:8px">
          <b>Soletrado</b>
          <button class="btn ghost sm" id="aslLimpar" style="padding:0">Limpar</button>
        </div>
        <div class="soletrado" id="aslTexto">—</div>
        <div class="muted small" style="margin-top:10px">
          24 letras: o <b>J</b> e o <b>Z</b> precisam de movimento e ficam de fora.
          Mantém a forma parada cerca de um segundo — só conta depois de dez
          imagens seguidas de acordo, senão a passagem entre letras escrevia lixo.
        </div>
      </div>

      <div class="field" id="painelGravar">
        <label for="etiqueta">Etiqueta do gesto</label>
        <input id="etiqueta" placeholder="SIM, OBRIGADO, REPETIR…" autocomplete="off">
        <div class="chips" style="margin-top:8px">
          ${LGP.VOCABULARIO_SUGERIDO.map(v => `<button class="chip plain" data-sug="${escapar(v)}">${escapar(v)}</button>`).join("")}
        </div>
      </div>
      <button class="btn" id="btnGravar" disabled>Gravar 20 amostras</button>
      <a class="btn sec" href="#/importar" id="lnkImportar">Importar de imagens, sem gravar</a>

      <div class="card" id="statsCard"></div>

      <div class="notice info">
        <strong>Duas limitações a saber</strong>
        Isto distingue <b>formas de mão</b>, não movimento: gestos que dependem de trajetória não funcionam. E um classificador gravado por uma só pessoa aprende essa pessoa — para números defensáveis, gravem os dois, e de preferência com alguém da comunidade surda.
      </div>
    </div>`);

  function pintarStats() {
    const st = LGP.estatisticas();
    $("#statsCard").innerHTML = `
      <div class="row between" style="margin-bottom:10px">
        <b>Gestos gravados</b>
        ${st.classes ? `<span class="muted small">${st.classes} classes · ${st.total} amostras</span>` : ""}
      </div>
      ${st.classes ? `
        <div class="chips">${st.etiquetas.map(([e, n]) =>
          `<span class="chip">${escapar(e)} · ${n}<button class="x" data-apagar="${escapar(e)}" aria-label="Apagar ${escapar(e)}">×</button></span>`).join("")}</div>
        <div class="muted small" style="margin-top:10px">
          Exatidão esperada com ${st.classes} classe${st.classes > 1 ? "s" : ""}: <b>${st.exatidaoEsperada}</b>.
          A curva da literatura: ~94% a 20 gestos, ~46% a 292.
        </div>`
        : `<span class="muted small">Ainda não há gestos gravados.</span>`}`;

    $$("[data-apagar]").forEach(b => b.onclick = (ev) => {
      ev.stopPropagation();
      LGP.removerEtiqueta(b.dataset.apagar);
      pintarStats();
      toast(b.dataset.apagar + " apagado.");
    });
  }
  pintarStats();

  let vec = null;
  let modoG = "gravar";                     // "gravar" | "asl"
  let soletrado = "";
  const suaveASL = LGP.criarSuavizador({ janela: 10, limiar: 0.6 });

  let alfIdx = 0;

  function pintarAlfabeto() {
    const letra = LGP.ALFABETO_LGP[alfIdx];
    const st = LGP.estatisticas();
    const porLetra = new Map(st.etiquetas);
    const feitas = LGP.ALFABETO_LGP.filter(l => porLetra.get(l) >= 10).length;

    $("#alfLetra").textContent = letra;
    $("#alfProgresso").textContent = `${feitas} de ${LGP.ALFABETO_LGP.length} gravadas`;
    $("#alfNota").innerHTML = LGP.LETRAS_COM_MOVIMENTO.has(letra)
      ? `<b>${letra}</b> faz-se com movimento. Uma forma parada não a representa, e gravá-la ensina ao classificador um instante arbitrário do gesto. Salta, ou grava sabendo disso.`
      : `${porLetra.get(letra) || 0} amostras gravadas para esta letra.`;

    $("#alfGrelha").innerHTML = LGP.ALFABETO_LGP.map((l, i) => {
      const n = porLetra.get(l) || 0;
      return `<button class="chip${n >= 10 ? "" : " plain"}${i === alfIdx ? " atual" : ""}" data-alf="${i}">${l}${n ? `<i class="conf">${n}</i>` : ""}</button>`;
    }).join("");
    $$("[data-alf]").forEach(b => b.onclick = () => { alfIdx = +b.dataset.alf; pintarAlfabeto(); });
  }

  function pintarModo() {
    const asl = modoG === "asl", alf = modoG === "alfabeto";
    $$("[data-g]").forEach(b => b.setAttribute("aria-selected", String(b.dataset.g === modoG)));
    $("#aslPainel").hidden = !asl;
    $("#alfPainel").hidden = !alf;
    $("#painelGravar").hidden = asl || alf;
    $("#btnGravar").hidden = asl || alf;
    $("#lnkImportar").hidden = asl || alf;
    $("#statsCard").hidden = asl;
    $("#avisoModo").innerHTML = asl
      ? `<strong>Alfabeto americano, não LGP</strong>Não existe modelo público do alfabeto da LGP, e este é de ASL — as formas são diferentes das portuguesas. Está aqui para mostrar que a cadeia funciona: câmara, pontos da mão, classificador, letra.`
      : alf
      ? `<strong>O alfabeto que gravares, é o que ela sabe</strong>Não existe modelo público do alfabeto da LGP, por isso este é treinado por ti, aqui. Aprende a tua mão: reconhece-te a ti melhor do que a outra pessoa, e isso tem de constar do relatório.`
      : `<strong>A app não sabe LGP — aprende o que lhe mostrares</strong>Grava cada gesto sob a etiqueta que quiseres. Aprende o gesto correto antes de gravar, senão ensinas-lhe um erro e ela fica confiante nele.`;
    if (alf) pintarAlfabeto();
  }
  pintarModo();

  $("#alfAnterior").onclick = () => { alfIdx = (alfIdx + LGP.ALFABETO_LGP.length - 1) % LGP.ALFABETO_LGP.length; pintarAlfabeto(); };
  $("#alfSeguinte").onclick = () => { alfIdx = (alfIdx + 1) % LGP.ALFABETO_LGP.length; pintarAlfabeto(); };

  $("#alfGravar").onclick = async () => {
    const letra = LGP.ALFABETO_LGP[alfIdx];
    const b = $("#alfGravar");
    b.disabled = true;
    let gravadas = 0;
    for (let i = 0; i < 20; i++) {
      if (vec) { LGP.adicionarAmostra(letra, vec); gravadas++; }
      b.textContent = `${letra} · ${i + 1}/20`;
      await new Promise(r => setTimeout(r, 100));
    }
    b.textContent = "Gravar";
    b.disabled = false;
    if (!gravadas) { toast("Nenhuma mão detetada — aproxima a mão da câmara."); pintarAlfabeto(); return; }
    toast(`${letra}: ${gravadas} amostras.`);
    // Avançar sozinho: gravar 26 letras a carregar em «seguinte» entre cada
    // uma são 26 toques a mais, com a mão ocupada a fazer a forma.
    if (alfIdx < LGP.ALFABETO_LGP.length - 1) alfIdx++;
    pintarAlfabeto();
    pintarStats();
  };

  $$("[data-g]").forEach(b => b.onclick = async () => {
    if (b.dataset.g === modoG) return;
    modoG = b.dataset.g;
    if (modoG === "asl") {
      const c = await IAASL.carregarModeloASL();
      if (!c.ok) {
        $("#falhaGestos").innerHTML = `<div class="notice danger" style="margin:0"><strong>Não foi possível carregar o alfabeto</strong>${escapar(c.erro)}</div>`;
        modoG = "gravar";
      }
    }
    pintarModo();
  });

  $("#aslLimpar").onclick = () => { soletrado = ""; $("#aslTexto").textContent = "—"; };

  const captura = LGP.criarCaptura({
    video: $("#cam"), canvas: $("#pontos"),
    onResultado: (r) => {
      const chip = $("#chip");
      if (!chip) return;
      vec = r ? r.vec : null;
      chip.hidden = !r;

      if (modoG === "asl") {
        if (!r) { suaveASL.empurrar(null); return; }
        const p = IAASL.classificarASL(r.raw, { largura: r.largura, altura: r.altura });
        // Só o que passa o limiar conta para a votação; a hipótese arriscada
        // serve para o ecrã mostrar que está a pensar, com um ponto de
        // interrogação a dizer que não é para levar a sério.
        const st = suaveASL.empurrar(p && !p.arriscada ? p : null);
        chip.textContent = st.etiqueta
          ? `${st.etiqueta} · ${Math.round(st.confianca * 100)}%`
          : p ? `${p.etiqueta}? · ${Math.round(p.confianca * 100)}%` : "mão detetada";
        if (st.pronto && st.novo) {
          soletrado += st.etiqueta;
          suaveASL.confirmar(st.etiqueta);
          $("#aslTexto").textContent = soletrado;
        }
        return;
      }

      if (r) chip.textContent = r.previsao
        ? `${r.previsao.etiqueta} · ${Math.round(r.previsao.confianca * 100)}%`
        : "mão detetada";
      const b = $("#btnGravar");
      if (b) b.disabled = !vec || !$("#etiqueta").value.trim();
    },
    /* Dizia sempre "Câmara indisponível", mesmo quando a câmara estava boa e
       o que faltava era o MediaPipe. São problemas diferentes: um resolve-se
       nas permissões, o outro na rede. */
    onErro: (e) => {
      const h = $("#hint");
      if (e.peca) {
        const [titulo, corpo] = LGP.explicarFalha(e.peca);
        if (h) h.textContent = titulo;
        $("#falhaGestos").innerHTML =
          `<div class="notice danger" style="margin:0"><strong>${escapar(titulo)}</strong>${escapar(corpo)}<br><span class="muted small">${escapar(e.message)}</span></div>`;
      } else {
        const recusada = e.message === "camara-recusada";
        if (h) h.textContent = recusada ? "Câmara recusada" : "Câmara indisponível";
        $("#falhaGestos").innerHTML =
          `<div class="notice danger" style="margin:0"><strong>${recusada ? "Câmara recusada" : "Câmara indisponível"}</strong>${
            recusada
              ? "Permite a câmara no cadeado ao lado do endereço e recarrega."
              : "Não há câmara disponível, ou está a ser usada por outra aplicação."
          }</div>`;
      }
    }
  });
  captura.iniciar().then(ok => { const h = $("#hint"); if (ok && h) h.textContent = "Mantém o gesto parado enquanto grava."; });

  $("#etiqueta").oninput = () => { $("#btnGravar").disabled = !vec || !$("#etiqueta").value.trim(); };
  $$("[data-sug]").forEach(b => b.onclick = () => {
    $("#etiqueta").value = b.dataset.sug;
    $("#btnGravar").disabled = !vec;
  });

  $("#btnGravar").onclick = async () => {
    const etq = $("#etiqueta").value.trim().toUpperCase();
    if (!etq) return;
    const b = $("#btnGravar");
    b.disabled = true;
    let gravadas = 0;
    for (let i = 0; i < 20; i++) {
      if (vec) { LGP.adicionarAmostra(etq, vec); gravadas++; }
      b.textContent = `A gravar… ${i + 1}/20`;
      await new Promise(r => setTimeout(r, 110));
    }
    b.textContent = "Gravar 20 amostras";
    b.disabled = false;
    pintarStats();
    toast(gravadas ? `${etq}: ${gravadas} amostras.` : "Nenhuma mão detetada — tenta outra vez.");
  };

  limpezaEcra = () => captura.parar();
}


/* ───────────────── importar alfabeto de imagens ───────────────── */

function ecraImportar() {
  marcarTab("aulas");
  topo({ kicker: "LGP", titulo: "Importar de imagens", voltar: "#/gestos" });

  render(`
    <div class="screen">
      <p class="muted">Arrasta imagens das formas de mão e a app extrai os pontos — sem gravar nada. O nome do ficheiro vira a etiqueta: <code>A.png</code> fica <b>A</b>.</p>

      <div class="notice warn">
        <strong>Fotografias funcionam melhor do que desenhos</strong>
        O MediaPipe foi treinado com fotografias de mãos reais. Em cartas de alfabeto desenhadas a traço, a deteção falha muitas vezes. Se falhar, fotografa as mãos a fazer cada letra — serve o telemóvel.
      </div>

      <div class="dropzone" id="dz">
        <div style="font-size:30px;opacity:.5">&#8681;</div>
        <b>Toca para escolher imagens</b>
        <div class="muted small" style="margin-top:4px">Uma mão por imagem · PNG ou JPG · várias de uma vez</div>
        <input type="file" id="fich" accept="image/*" multiple hidden>
      </div>

      <div class="field">
        <label for="variantes">Variantes por imagem</label>
        <input type="range" id="variantes" min="0" max="30" step="2" value="12">
        <span class="muted small" id="varDesc">12 variantes — uma imagem por letra é pouco para k-NN, por isso gera-se ruído de deteção à volta de cada uma.</span>
      </div>

      <div id="res"></div>
      <div class="card" id="statsCard"></div>
    </div>`);

  function pintarStats() {
    const st = LGP.estatisticas();
    $("#statsCard").innerHTML = `
      <div class="row between" style="margin-bottom:10px">
        <b>Gestos gravados</b>
        ${st.classes ? `<span class="muted small">${st.classes} classes · ${st.total} amostras</span>` : ""}
      </div>
      ${st.classes
        ? `<div class="chips">${st.etiquetas.map(([e, n]) =>
            `<span class="chip">${escapar(e)} · ${n}<button class="x" data-apagar="${escapar(e)}" aria-label="Apagar ${escapar(e)}">×</button></span>`).join("")}</div>
           <div class="muted small" style="margin-top:10px">Exatidão esperada com ${st.classes} classe${st.classes > 1 ? "s" : ""}: <b>${st.exatidaoEsperada}</b></div>`
        : `<span class="muted small">Ainda não há nada importado.</span>`}`;
    $$("[data-apagar]").forEach(b => b.onclick = () => { LGP.removerEtiqueta(b.dataset.apagar); pintarStats(); });
  }
  pintarStats();

  $("#variantes").oninput = e => {
    const n = Number(e.target.value);
    $("#varDesc").textContent = n === 0
      ? "Sem variantes — só a amostra original de cada imagem."
      : `${n} variantes — uma imagem por letra é pouco para k-NN, por isso gera-se ruído de deteção à volta de cada uma.`;
  };

  const dz = $("#dz"), input = $("#fich");
  dz.onclick = () => input.click();
  dz.ondragover = e => { e.preventDefault(); dz.classList.add("over"); };
  dz.ondragleave = () => dz.classList.remove("over");
  dz.ondrop = e => { e.preventDefault(); dz.classList.remove("over"); processar([...e.dataTransfer.files]); };
  input.onchange = () => processar([...input.files]);

  async function processar(ficheiros) {
    const imgs = ficheiros.filter(f => f.type.startsWith("image/"));
    if (!imgs.length) return toast("Escolhe ficheiros de imagem.");

    const res = $("#res");
    res.innerHTML = `<div class="notice info"><strong>A carregar o detetor</strong>Primeira vez demora uns segundos.</div>`;
    const c = await LGP.carregarDetetorImagem();
    if (!c.ok) {
      res.innerHTML = `<div class="notice danger"><strong>Não foi possível carregar o detetor</strong>${escapar(c.erro)}</div>`;
      return;
    }

    res.innerHTML = `<div class="card"><b>Resultado</b><div id="linhas" style="margin-top:8px"></div></div>`;
    const linhas = $("#linhas");
    const nVar = Number($("#variantes").value);
    let ok = 0, falhou = 0;

    for (const f of imgs) {
      const etiqueta = f.name.replace(/\.[^.]+$/, "").trim().toUpperCase().slice(0, 20);
      const linha = document.createElement("div");
      linha.className = "modelo-linha";
      linha.innerHTML = `<span class="grow"><code>${escapar(f.name)}</code></span><span class="muted small">a analisar…</span>`;
      linhas.appendChild(linha);

      try {
        const img = await carregarImagem(f);
        const d = LGP.detetarEmImagem(img);
        URL.revokeObjectURL(img.src);

        if (!d) {
          falhou++;
          linha.innerHTML = `<span class="grow"><code class="falhou">${escapar(f.name)}</code></span><span class="conf baixa">sem mão detetada</span>`;
          continue;
        }

        LGP.adicionarAmostra(etiqueta, d.vec);
        let n = 1;
        for (const v of LGP.variantesComRuido(d.vec, nVar)) { LGP.adicionarAmostra(etiqueta, v); n++; }
        ok++;
        linha.innerHTML = `<span class="grow"><code>${escapar(f.name)}</code> → <b>${escapar(etiqueta)}</b></span><span class="conf">${n} amostras</span>`;
      } catch (e) {
        falhou++;
        linha.innerHTML = `<span class="grow"><code class="falhou">${escapar(f.name)}</code></span><span class="conf baixa">${escapar(e.message || "erro")}</span>`;
      }
      await new Promise(r => setTimeout(r, 0));   // deixa a interface respirar
    }

    pintarStats();
    const resumo = document.createElement("div");
    resumo.className = falhou && !ok ? "notice danger" : falhou ? "notice warn" : "notice ok";
    resumo.style.marginTop = "12px";
    resumo.innerHTML = ok
      ? `<strong>${ok} imagem${ok > 1 ? "ns" : ""} importada${ok > 1 ? "s" : ""}</strong>${falhou ? `${falhou} sem mão detetada — se forem desenhos, tenta fotografias.` : "Podes já usar no ecrã de perguntar."}`
      : `<strong>Nenhuma mão detetada</strong>Se as imagens são desenhos a traço, o MediaPipe não as reconhece. Fotografa as mãos a fazer cada letra.`;
    $("#res").appendChild(resumo);
  }

  function carregarImagem(f) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error("imagem ilegível"));
      img.src = URL.createObjectURL(f);
    });
  }
}

/* ───────────────── definições ───────────────── */

function ecraConfig() {
  topo({ kicker: "Definições", titulo: "Legenda, IAG e privacidade", voltar: () => history.back() });
  const c = store.config();

  render(`
    <div class="screen">
      <section class="card stack" aria-labelledby="tituloLegenda">
        <h3 id="tituloLegenda">Legenda</h3>
        <div class="stack" id="ctlLegenda"></div>
      </section>

      <div class="notice info">
        <strong>A app funciona sem chave</strong>
        Sem IAG, o glossário usa uma heurística local e o resumo fica pobre. A legendagem e a marcação de termos funcionam sempre.
      </div>

      <div class="field">
        <label for="key">Chave da API Gemini</label>
        <input id="key" type="password" value="${escapar(c.geminiKey)}" placeholder="AIza…" autocomplete="off">
        <span class="muted small">Obtém-se em <b>aistudio.google.com</b>, na conta Google. Fica guardada só neste dispositivo.</span>
      </div>
      ${modoDev() ? `
      <div class="field">
        <label for="modelo">Modelo</label>
        <div class="row" style="gap:8px">
          <input id="modelo" class="grow" value="${escapar(c.modelo)}" placeholder="gemini-3.8-flash" autocomplete="off" list="listaModelos">
          <datalist id="listaModelos"></datalist>
          <button class="btn sec sm" id="procurar" style="flex:0 0 auto">Procurar</button>
        </div>
        <span class="muted small">«Procurar» lista os modelos que a tua chave consegue chamar. «Testar todos» experimenta cada um e diz quais respondem agora.</span>
      </div>
      <button class="btn sec sm" id="testarTodos" style="width:100%">Testar todos os modelos</button>
      <div id="modelos"></div>` : `
      <input type="hidden" id="modelo" value="${escapar(c.modelo)}">`}

      <div class="row" style="gap:10px">
        <button class="btn" id="guardar">Guardar</button>
        <button class="btn sec" id="testar">Testar</button>
      </div>
      <div id="res"></div>

      <div class="notice warn">
        <strong>A chave fica neste dispositivo</strong>
        Numa versão de produção as chamadas passariam por um servidor próprio — é lá que entraria também o vocabulário personalizado do reconhecimento de fala, que a Web Speech API não suporta.
      </div>

      ${modoDev() ? `<a class="btn sec" href="#/gestos">Gravar gestos de LGP</a>` : ""}

      ${modoDev() ? `
      <div class="field">
        <label for="limiar">Limiar de confiança · <b id="limiarVal">${Math.round(limiar() * 100)}%</b></label>
        <input type="range" id="limiar" min="50" max="99" step="1" value="${Math.round(limiar() * 100)}">
        <span class="muted small">Abaixo deste valor a legenda é assinalada como mal ouvida, e a confiança de um termo aparece a amarelo. Serve para calibrar com gravações reais: demasiado alto marca tudo, demasiado baixo não marca nada.</span>
      </div>` : ""}

      <button class="btn ghost" id="apagar">Apagar todos os dados locais</button>

      <div class="muted small" style="text-align:center;padding-top:4px">
        LGP Classroom Assistant · versão <b>${VERSAO}</b><br>
        <span id="diag"></span>
      </div>
    </div>`);

  controlosLegenda($("#ctlLegenda"));

  // Diagnóstico de uma linha: responde ao que costuma estar errado quando
  // "não acontece nada" — contexto inseguro, sem rede, sem chave.
  function diagnostico() {
    const d = $("#diag");
    if (!d) return;
    const partes = [];
    partes.push(window.isSecureContext ? "contexto seguro ✓" : "contexto INSEGURO ✗");
    partes.push(navigator.onLine === false ? "sem rede ✗" : "rede ✓");
    partes.push(store.config().geminiKey ? "chave guardada ✓" : "sem chave ✗");
    d.textContent = partes.join(" · ");
  }
  diagnostico();

  $("#limiar") && ($("#limiar").oninput = (e) => {
    const v = Number(e.target.value);
    $("#limiarVal").textContent = v + "%";
    store.guardarConfig({ limiarConfianca: v / 100 });
  });

  $("#guardar").onclick = () => {
    store.guardarConfig({ geminiKey: $("#key").value.trim(), modelo: $("#modelo").value.trim() || "gemini-3.8-flash" });
    // Repintar: a linha é lida a seguir a guardar, e continuar a dizer «sem
    // chave» faz parecer que não guardou.
    diagnostico();
    toast("Guardado.");
  };

  $("#procurar") && ($("#procurar").onclick = async () => {
    const chave = $("#key").value.trim();
    if (!chave) return toast("Põe a chave primeiro.");
    store.guardarConfig({ geminiKey: chave });
    $("#modelos").innerHTML = `<div class="notice info" style="margin:0">A perguntar à API…</div>`;
    try {
      const ms = await IA.listarModelos();
      if (!ms.length) {
        $("#modelos").innerHTML = `<div class="notice warn" style="margin:0"><strong>Nenhum modelo disponível</strong>A chave é válida mas não tem modelos com generateContent.</div>`;
        return;
      }
      $("#listaModelos").innerHTML = ms.map(m => `<option value="${escapar(m.id)}">${escapar(m.nome)}</option>`).join("");
      $("#modelos").innerHTML = `
        <div class="card">
          <div class="row between" style="margin-bottom:10px"><b>Modelos disponíveis</b><span class="muted">${ms.length}</span></div>
          <div class="chips">${ms.map(m => `<button class="chip plain" data-modelo="${escapar(m.id)}">${escapar(m.id)}</button>`).join("")}</div>
          <div class="muted small" style="margin-top:10px">Toca num para o escolher. Para esta app serve qualquer «flash» — é mais barato e rápido do que os «pro».</div>
        </div>`;
      $$("[data-modelo]").forEach(b => b.onclick = () => {
        $("#modelo").value = b.dataset.modelo;
        store.guardarConfig({ modelo: b.dataset.modelo });
        toast(b.dataset.modelo + " escolhido.");
      });
    } catch (e) {
      $("#modelos").innerHTML = `<div class="notice danger" style="margin:0"><strong>Não foi possível listar</strong>${escapar(e.message)}</div>`;
    }
  });
  /* Testa cada modelo candidato com um pedido mínimo. Distingue o que
     importa distinguir: 404 é um nome que não serve, 503 é um nome que
     serve mas está cheio. Sem isto, ambos pareciam «não funciona». */
  $("#testarTodos") && ($("#testarTodos").onclick = async () => {
    const chave = $("#key").value.trim();
    if (!chave) return toast("Põe a chave primeiro.");
    store.guardarConfig({ geminiKey: chave });

    const escolhido = $("#modelo").value.trim();
    const lista = [...new Set([escolhido, ...IA.ALTERNATIVAS].filter(Boolean))];

    $("#modelos").innerHTML = `<div class="card"><b>A testar ${lista.length} modelos</b>
      <div id="linhas" style="margin-top:10px"></div></div>`;

    const linhas = $("#linhas");
    for (const id of lista) {
      const row = document.createElement("div");
      row.className = "modelo-linha";
      row.innerHTML = `<span class="grow"><code>${escapar(id)}</code></span><span class="muted small">a testar…</span>`;
      linhas.appendChild(row);

      const r = await IA.testarModelo(id);
      if (!linhas.isConnected) return;               // o utilizador saiu do ecrã
      row.innerHTML = r.ok
        ? `<span class="grow"><code>${escapar(id)}</code></span>
           <span class="conf">${r.ms} ms</span>
           <button class="btn ghost sm" data-usar="${escapar(id)}" style="padding:2px 8px">usar</button>`
        : `<span class="grow"><code class="falhou">${escapar(id)}</code></span>
           <span class="conf baixa">${escapar(r.motivo)}</span>`;
    }

    $$("[data-usar]").forEach(b => b.onclick = () => {
      $("#modelo").value = b.dataset.usar;
      store.guardarConfig({ modelo: b.dataset.usar });
      toast(b.dataset.usar + " escolhido.");
    });
  });

  $("#testar").onclick = async () => {
    store.guardarConfig({ geminiKey: $("#key").value.trim(), modelo: $("#modelo").value.trim() || "gemini-3.8-flash" });
    $("#res").innerHTML = `<div class="notice info">A testar…</div>`;
    const r = await IA.testarChave();
    if (!r.ok) {
      $("#res").innerHTML = `<div class="notice danger"><strong>Falhou</strong>${escapar(IA.explicarErro(r.erro))}</div>`;
      return;
    }
    // Dizer qual respondeu: se um modelo estiver sobrecarregado, a app desce
    // para outro sozinha, e sem isto não haveria forma de perceber porquê.
    const pedido = $("#modelo").value.trim();
    const usado = IA.modeloEmUso;
    $("#res").innerHTML = (usado && usado !== pedido)
      ? `<div class="notice warn"><strong>A chave funciona, com outro modelo</strong>O <b>${escapar(pedido)}</b> não respondeu, por isso foi usado o <b>${escapar(usado)}</b>.</div>`
      : `<div class="notice ok"><strong>A chave funciona</strong>Respondeu o ${escapar(usado || pedido)}.</div>`;
  };
  $("#apagar").onclick = () => {
    if (!confirm("Apagar aulas e sessões deste dispositivo?")) return;
    store.limpar();
    store.init(SEED);
    location.hash = "#/aulas";
    toast("Dados apagados.");
  };
}

/* ───────────────── router ───────────────── */

const rotas = [
  [/^#\/aulas$/,            () => ecraAulas()],
  [/^#\/aula\/(.+)$/,       m => ecraPreparar(m[1])],
  [/^#\/nova$/,             () => ecraNova()],
  [/^#\/extracao\/(.+)$/,   m => ecraExtracao(m[1])],
  [/^#\/material\/(.+)$/,   m => ecraMaterial(m[1])],
  [/^#\/sessao$/,           () => { const s = store.sessaoAtiva(); location.hash = s ? `#/sessao/${s.id}` : "#/aulas"; }],
  [/^#\/sessao\/(.+)$/,     m => ecraSessao(m[1])],
  [/^#\/resumo\/(.+)$/,     m => ecraResumo(m[1])],
  [/^#\/revisao\/(.+)$/,    m => ecraRevisao(m[1])],
  [/^#\/historico$/,        () => ecraHistorico()],
  [/^#\/gestos$/,           () => ecraGestos()],
  [/^#\/importar$/,         () => ecraImportar()],
  [/^#\/config$/,           () => ecraConfig()],
  [/^#\/dev$/,              () => {
    store.guardarConfig({ modoDev: true });
    indicadorDev();
    toast("Modo de teste ligado.");
    location.hash = "#/config";
  }]
];

/* Rotas que só existem em modo de teste. Fora dele devolvem à lista de
   aulas, para que um atalho antigo ou um recarregar não abra ferramentas.

   #/nova não está aqui: escolher a aula a que se vai assistir é do aluno.
   #/config também não: a chave da IAG é o que a app precisa para funcionar,
   e escondê-la atrás do modo de teste deixava a app inutilizável para quem
   não soubesse do atalho. O que lá dentro é ferramenta — escolher e testar
   modelos — continua escondido.

   O que o modo de teste guarda é o que vem depois — a extração passo a passo
   (#/extracao) e a importação de materiais (#/importar). */
const ROTAS_DEV = [/^#\/gestos/, /^#\/importar/, /^#\/extracao/];

function indicadorDev() {
  const existe = $("#devChip");
  if (!modoDev()) { existe && existe.remove(); return; }
  if (existe) return;
  const el = document.createElement("button");
  el.id = "devChip";
  el.innerHTML = `<span>modo de teste</span> <b>&times;</b>`;
  el.title = "Sair do modo de teste";
  el.onclick = () => {
    store.guardarConfig({ modoDev: false });
    indicadorDev();
    // Mudar o hash para onde já se está não dispara hashchange: redesenhar
    // à mão, senão as ferramentas ficavam à vista até à navegação seguinte.
    if (location.hash === "#/aulas") encaminhar(); else location.hash = "#/aulas";
    toast("Modo de teste desligado.");
  };
  document.body.appendChild(el);
}

function encaminhar() {
  if (limpezaEcra) { try { limpezaEcra(); } catch (e) { console.error(e); } limpezaEcra = null; }
  $$(".sheet-back").forEach(el => el.remove());
  document.body.classList.remove("com-pergunta");
  pararFala();
  const h = location.hash || "#/aulas";

  if (!modoDev() && ROTAS_DEV.some(re => re.test(h))) { location.hash = "#/aulas"; return; }
  indicadorDev();

  for (const [re, fn] of rotas) {
    const m = h.match(re);
    if (m) return fn(m);
  }
  location.hash = "#/aulas";
}

window.addEventListener("hashchange", encaminhar);
window.addEventListener("beforeunload", () => { if (limpezaEcra) limpezaEcra(); });
aplicarPreferencias();
if (!location.hash) location.hash = "#/aulas";
encaminhar();
