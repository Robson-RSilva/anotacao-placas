// As gravações por trás: depois de confirmar, a pessoa já vê a próxima imagem enquanto a decisão é
// gravada na pasta. Numa pasta sincronizada, conferir e gravar podem levar segundos; até a 0.18.1 a
// página esperava tudo isso (e reler a fila inteira) antes de mostrar a próxima.
//
// Uma gravação de cada vez, na ordem em que foram pedidas. Quem pede diz o que fazer se ela falhar (em
// geral: avisar e devolver o item para a fila); se ninguém trata (a página que pediu já foi fechada), o
// aviso vai para a barra de erros da página. Enquanto houver gravação pendente, fechar a aba pede
// confirmação: nada se perde em silêncio.

import { mensagemDeErro } from "./util.js";

const fila = []; // [{descricao, gravar, aoFalhar}]
let gravando = null;
const ouvintes = new Set();
let esperas = [];
let avisoGeral = (texto) => console.error(texto);

const quantas = () => fila.length + (gravando ? 1 : 0);

function avisar() {
  const n = quantas();
  for (const fn of ouvintes) {
    try {
      fn(n);
    } catch (e) {
      console.error(e);
    }
  }
  if (!n) {
    const prontas = esperas;
    esperas = [];
    for (const r of prontas) r();
  }
}

async function rodar() {
  if (gravando) return;
  while (fila.length) {
    gravando = fila.shift();
    try {
      await gravando.gravar();
    } catch (e) {
      let tratado = false;
      try {
        tratado = gravando.aoFalhar?.(e) === true;
      } catch (e2) {
        console.error(e2);
      }
      if (!tratado) avisoGeral(`Não deu para gravar ${gravando.descricao}: ${mensagemDeErro(e)}`);
    }
    gravando = null;
    avisar();
  }
}

export const gravador = {
  /** Quantas gravações faltam (a que está gravando conta). */
  get pendentes() {
    return quantas();
  },

  /**
   * Põe uma gravação na fila. `gravar()` grava; `aoFalhar(erro)` devolve true quando tratou a falha
   * (senão, o aviso vai para a barra de erros da página).
   */
  enfileirar({ descricao, gravar, aoFalhar = null }) {
    fila.push({ descricao, gravar, aoFalhar });
    avisar();
    rodar();
  },

  /** Chama `fn(pendentes)` agora e a cada mudança. Devolve como desligar. */
  aoMudar(fn) {
    ouvintes.add(fn);
    fn(quantas());
    return () => ouvintes.delete(fn);
  },

  /** Onde vai o aviso de uma falha que ninguém tratou. */
  definirAvisoGeral(fn) {
    avisoGeral = fn;
  },

  /** Resolve quando não houver mais gravação pendente (ou depois de `ms`, se demorar mais). */
  esperar(ms = Infinity) {
    if (!quantas()) return Promise.resolve();
    return new Promise((r) => {
      esperas.push(r);
      if (Number.isFinite(ms)) setTimeout(r, ms);
    });
  },
};

if (typeof window !== "undefined") {
  window.gravador = gravador; // ajuda a depurar e a testar
  window.addEventListener("beforeunload", (e) => {
    if (!quantas()) return;
    e.preventDefault();
    e.returnValue = ""; // o navegador pergunta se quer mesmo sair
  });
}

/**
 * Mostra no elemento o estado das gravações: "salvando…" enquanto houver, "tudo salvo" depois da
 * primeira (antes dela, nada). Devolve como desligar.
 */
export function mostrarGravacoes(elemento) {
  let gravou = false;
  return gravador.aoMudar((n) => {
    if (n) gravou = true;
    elemento.hidden = !n && !gravou;
    elemento.textContent = n > 1 ? `salvando ${n}…` : n ? "salvando…" : "tudo salvo";
    elemento.classList.toggle("salvando", n > 0);
  });
}
