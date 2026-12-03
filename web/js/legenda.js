/* legenda.js — o que se faz a uma frase reconhecida antes de a mostrar.

   Duas coisas, ambas vindas dos testes de usabilidade (relatório, §10.5):

   1. PONTUAÇÃO (problema 3). O reconhecimento devolve a fala sem pontuação,
      e uma legenda sem pontos nem maiúsculas lê-se com esforço. Não temos
      acesso à prosódia, por isso a pontuação é uma aproximação assumida:
      maiúscula no início, ponto final (ou de interrogação, se a frase abre
      com uma palavra interrogativa) e vírgula antes de conectores que
      quase sempre a pedem. Nunca se acrescenta uma palavra.

   2. INCERTEZA (problema 2). Ao número que o reconhecedor dá somam-se dois
      sinais que não dependem dele:
        · as alternativas — se o reconhecedor hesitou entre versões muito
          diferentes da mesma frase, a frase é duvidosa mesmo com confiança
          alta;
        · os termos corrigidos — se o glossário teve de «consertar» um termo
          (e não só de lhe tirar o plural), é porque o reconhecedor o ouviu
          mal, e é nessa frase que o aluno precisa de desconfiar.
      A marca mostra sempre a percentagem do reconhecedor; o motivo pelo qual a
      frase foi assinalada vai no título e para leitores de ecrã. */

import { normalizar, encontrar } from "./glossary.js";

/* ───────────────── pontuação ───────────────── */

/* Só palavras que, a abrir uma frase de sala de aula, quase sempre a tornam
   pergunta. «Como», «quando» e «que» ficam de fora porque abrem muitas frases
   afirmativas («Como vimos…», «Quando criamos uma instância…»): só valem na
   forma «como é que…». Na dúvida, ponto final: uma pergunta sem «?» perde
   menos do que uma afirmação com «?». */
const INTERROGATIVAS = new Set([
  "quem", "qual", "quais", "quanto", "quantos", "quanta", "quantas", "onde", "porque"
]);
const COM_E_QUE = /^(como|quando|que|o que|porque|onde|quem)\s+(é|e)\s+que\b/i;

/* E só se a frase for curta e sem vírgula: é a forma da pergunta de sala. */
const MAX_PALAVRAS_PERGUNTA = 14;

/* Conectores que, no discurso, quase sempre vêm precedidos de pausa. */
const CONECTORES = /\s+(mas|porém|contudo|portanto|logo|ou seja|ora bem|por exemplo|no entanto)(?=\s)/gi;

const TERMINADA = /[.!?…]$/;

export function pontuar(texto) {
  let t = (texto || "").replace(/\s+/g, " ").trim();
  if (!t) return "";

  // Vírgula antes de conectores, sem duplicar a que já lá estiver.
  t = t.replace(CONECTORES, (m, c, pos, s) => (s[pos - 1] === "," ? m : "," + m));

  // Maiúscula inicial.
  t = t.charAt(0).toLocaleUpperCase("pt-PT") + t.slice(1);

  if (!TERMINADA.test(t)) {
    const palavras = t.split(" ");
    const primeira = normalizar(palavras[0]);
    const pergunta = palavras.length <= MAX_PALAVRAS_PERGUNTA && !t.includes(",")
      && (INTERROGATIVAS.has(primeira) || COM_E_QUE.test(normalizar(t).replace(/\be\b/g, "é")));
    t += pergunta ? "?" : ".";
  }
  return t;
}

/* ───────────────── incerteza ───────────────── */

/** Semelhança entre a versão principal e as alternativas do reconhecedor:
 *  1 = iguais, 0 = nada em comum. Compara conjuntos de palavras normalizadas
 *  (Jaccard) e devolve a pior das alternativas, porque basta uma versão
 *  muito diferente para a frase ser duvidosa.
 *  Sem alternativas devolve null — «não sei», que é diferente de «concordam». */
export function acordo(principal, alternativas) {
  const alts = (alternativas || []).filter(a => typeof a === "string" && a.trim());
  if (!alts.length) return null;
  const conj = s => new Set(normalizar(s).split(" ").filter(Boolean));
  const P = conj(principal);
  if (!P.size) return null;
  let pior = 1;
  for (const a of alts) {
    const A = conj(a);
    let comum = 0;
    for (const w of P) if (A.has(w)) comum++;
    const uniao = P.size + A.size - comum;
    pior = Math.min(pior, uniao ? comum / uniao : 1);
  }
  return pior;
}

/** Abaixo disto as versões do reconhecedor discordam o suficiente para a
 *  frase ser assinalada. Valor inicial a calibrar com aulas reais. */
export const LIMIAR_ACORDO = 0.7;

/** Um termo do glossário encontrado só por correspondência tolerante, e não
 *  por flexão (plural, feminino), foi mal ouvido. */
export function temTermoCorrigido(texto, indice) {
  return encontrar(texto, indice).some(a => a.aproximado);
}

/**
 * Diz se uma frase da legenda deve ser assinalada e porquê.
 * Devolve null (não assinalar) ou {rotulo, motivo}:
 *   rotulo — o que aparece na marca («89%» ou «?»)
 *   motivo — a frase que explica, para o título e para leitores de ecrã.
 */
export function incerteza(l, limiar, indice) {
  const conf = typeof l.confianca === "number" ? l.confianca : null;
  const pct = conf !== null ? Math.round(conf * 100) + "%" : "?";
  if (conf !== null && conf < limiar) {
    return { rotulo: pct, motivo: `O reconhecimento ouviu esta frase com ${pct} de confiança.` };
  }
  if (typeof l.acordo === "number" && l.acordo < LIMIAR_ACORDO) {
    return { rotulo: pct, motivo: `O reconhecimento hesitou entre versões diferentes desta frase (confiança declarada: ${pct}).` };
  }
  if (indice && temTermoCorrigido(l.texto, indice)) {
    return { rotulo: pct, motivo: `Um termo da disciplina foi corrigido a partir do glossário: pode ter sido mal ouvido (confiança declarada: ${pct}).` };
  }
  return null;
}
