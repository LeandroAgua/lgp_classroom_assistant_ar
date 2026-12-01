/* tts.js — leitura da pergunta em voz alta (RF24).
   O aluno surdo não ouve o resultado, por isso a interface tem de mostrar
   visualmente que a fala está a decorrer, quando termina e se falhou.

   Dois caminhos:
   · Na app Android não existe speechSynthesis (o WebView não a tem). A app
     expõe a voz nativa do Android como `ContextoFala` — ver FalaBridge.kt.
   · No browser usa-se a Web Speech API. */

const ponte = (() => {
  try { return window.ContextoFala && window.ContextoFala.disponivel() ? window.ContextoFala : null; }
  catch { return null; }
})();
const sintese = window.speechSynthesis || null;

export const ttsDisponivel = !!(ponte || sintese);

let vozesCache = null;
function vozes() {
  if (vozesCache && vozesCache.length) return vozesCache;
  vozesCache = sintese ? sintese.getVoices() : [];
  return vozesCache;
}
if (sintese) sintese.onvoiceschanged = () => { vozesCache = null; vozes(); };

function escolherVoz(lingua) {
  const vs = vozes();
  if (!vs.length) return null;
  const norm = v => (v.lang || "").replace("_", "-").toLowerCase();
  return vs.find(v => norm(v) === lingua.toLowerCase())
      || vs.find(v => norm(v).startsWith(lingua.split("-")[0].toLowerCase()))
      || null;
}

// O Chrome no Android perde a referência à fala a meio e nunca chega ao
// fim: guarda-se aqui até terminar.
let atual = null;

/** Lê o texto. Resolve com { ok, motivo } quando a fala termina ou falha. */
export function falar(texto, { lingua = "pt-PT", volume = 1, taxa = 0.95 } = {}) {
  if (!texto) return Promise.resolve({ ok: false, motivo: "sem-texto" });
  if (ponte) return falarNativo(texto, volume);
  if (!sintese) return Promise.resolve({ ok: false, motivo: "sem-api" });

  return new Promise((resolve) => {
    let terminou = false, comecou = false;
    const acabar = (r) => { if (terminou) return; terminou = true; atual = null; resolve(r); };

    // cancel() seguido logo de speak() faz o Chrome no Android deitar fora a
    // fala nova. Só se cancela se houver mesmo alguma coisa a falar.
    if (sintese.speaking || sintese.pending) sintese.cancel();
    sintese.resume();

    const u = new SpeechSynthesisUtterance(texto);
    u.lang = lingua;
    u.volume = Math.max(0, Math.min(1, volume));
    u.rate = taxa;
    const v = escolherVoz(lingua);
    if (v) u.voice = v;
    atual = u;

    u.onstart = () => { comecou = true; };
    u.onend = () => acabar({ ok: true });
    u.onerror = (e) => acabar({ ok: false, motivo: e.error || "erro-sintese" });

    // Pequena folga: no Android, depois de a legenda largar o microfone, a
    // saída de som demora um instante a ficar livre.
    setTimeout(() => {
      try { sintese.speak(u); } catch { acabar({ ok: false, motivo: "erro-sintese" }); }
    }, 250);

    // Se ao fim de 4 s nem começou, a fala não vai sair.
    setTimeout(() => { if (!comecou) { sintese.cancel(); acabar({ ok: false, motivo: "nao-comecou" }); } }, 4000);
    // Alguns browsers não disparam onend: rede de segurança pelo comprimento.
    setTimeout(() => acabar({ ok: comecou, motivo: comecou ? undefined : "nao-comecou" }), 4000 + texto.length * 110);
  });
}

function falarNativo(texto, volume) {
  return new Promise((resolve) => {
    let terminou = false;
    const acabar = (r) => { if (terminou) return; terminou = true; resolve(r); };
    window.__contextoFala = (tipo) => {
      if (tipo === "fim") acabar({ ok: true });
      else if (tipo === "erro") acabar({ ok: false, motivo: "erro-sintese" });
    };
    let ok = false;
    try { ok = ponte.falar(texto, Math.max(0, Math.min(1, volume))); } catch { ok = false; }
    if (!ok) return acabar({ ok: false, motivo: "sem-voz-pt" });
    setTimeout(() => acabar({ ok: false, motivo: "nao-comecou" }), 6000 + texto.length * 110);
  });
}

export function parar() {
  try { if (ponte) ponte.parar(); } catch {}
  if (sintese) sintese.cancel();
}

export function temVozPortuguesa() {
  return !!(ponte || escolherVoz("pt-PT"));
}
