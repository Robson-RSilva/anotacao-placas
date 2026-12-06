// Aplicativo de uma página só: escolhe a pasta de trabalho e troca de vista pelo endereço
// (#/, #/pontos, #/placas, #/revisao-pontos, #/revisao-placas, #/gabarito, #/importar,
// #/coordenacao, #/partida). Uma página só porque a permissão da pasta vale para a aba aberta: trocar de vista
// não pede de novo.

import { RE_DISPOSITIVO, VERSAO, codigoPessoa } from "../nucleo/convencoes.js";
import { carregarEsquemas } from "../nucleo/formatos.js";
import { Indice } from "../nucleo/indice.js";
import { Pasta } from "../nucleo/pasta.js";
import * as armazenamento from "./armazenamento.js";
import { gravador } from "./gravador.js";
import { criarRoteador } from "./roteador.js";
import { local, mensagemDeErro } from "./util.js";
import * as central from "./vista-central.js";
import * as coordenacao from "./vista-coordenacao.js";
import * as gabarito from "./vista-gabarito.js";
import * as importar from "./vista-importar.js";
import * as inicio from "./vista-inicio.js";
import * as partida from "./vista-partida.js";
import * as placas from "./vista-placas.js";
import * as pontos from "./vista-pontos.js";
import { revisaoPlacas, revisaoPontos } from "./vista-revisao.js";

const ROTAS = {
  "": ["central", central],
  pontos: ["pontos", pontos],
  placas: ["placas", placas],
  "revisao-pontos": ["revisao-pontos", revisaoPontos],
  "revisao-placas": ["revisao-placas", revisaoPlacas],
  gabarito: ["gabarito", gabarito],
  importar: ["importar", importar],
  coordenacao: ["coordenacao", coordenacao],
  partida: ["partida", partida],
};

/**
 * Endereços das versões anteriores, quando a pintura era dos jogadores (0.8) ou das pessoas (0.9) no
 * quadro inteiro: levam à pintura das placas.
 */
const ANTIGAS = {
  jogadores: "placas",
  "revisao-jogadores": "revisao-placas",
  pessoas: "placas",
  "revisao-pessoas": "revisao-placas",
};

/** O que as vistas compartilham: a pasta, o índice, quem está anotando e a importação em curso. */
const ctx = {
  versao: VERSAO,
  pasta: null,
  indice: null,
  modo: null,
  lembrada: null,
  importacao: null, // {worker, etapa, frac, resultado, erro, ouvintes:Set}
  /** De quanto em quanto tempo (ms) uma página parada, sem nada a fazer, confere se chegou algo (de outro computador). */
  intervaloAtualizar: 15_000,

  usar({ alca, modo }) {
    this.pasta = new Pasta(alca);
    this.indice = new Indice(this.pasta);
    this.modo = modo;
    this.lembrada = { alca, modo };
  },

  async trocarPasta() {
    if (this.importacao?.worker && !confirm("Uma importação está em andamento e será cancelada. Trocar de pasta mesmo assim?")) return;
    this.importacao?.worker?.terminate();
    this.importacao = null;
    await armazenamento.esquecer();
    this.pasta = null;
    this.indice = null;
    this.modo = null;
    this.lembrada = null;
    if (location.hash && location.hash !== "#/") location.hash = "#/";
    else await rotear();
  },

  /** O código de quem está anotando neste navegador (ou null). */
  pessoa() {
    return codigoPessoa(local.ler("pessoa"));
  },

  definirPessoa(codigo) {
    local.gravar("pessoa", codigo || null);
  },

  /** Este navegador: um identificador aleatório, guardado nele (o mesmo em todas as abas). */
  dispositivo() {
    if (!this._dispositivo) {
      let id = local.ler("dispositivo");
      if (!RE_DISPOSITIVO.test(id ?? "")) {
        id = crypto.randomUUID();
        local.gravar("dispositivo", id);
      }
      this._dispositivo = id;
    }
    return this._dispositivo;
  },

  /** Registra, uma vez, que o código é usado neste navegador (sem atrapalhar quem anota se falhar). */
  async registrarCodigo(codigo) {
    if (!this.pasta || !codigo) return;
    try {
      await this.pasta.registrarDispositivo(codigo, this.dispositivo());
    } catch {
      // a pasta ainda sincronizando, por exemplo: tenta de novo na próxima vez
    }
  },

  /** Os outros navegadores em que o código já foi usado: [{dispositivo, criado_em}]. */
  async outrosComputadores(codigo) {
    if (!this.pasta || !codigo) return [];
    const meu = this.dispositivo();
    return (await this.pasta.dispositivosDoCodigo(codigo)).filter((d) => d.dispositivo !== meu);
  },

  /** A pessoa disse que o código usado em outro computador é ela mesma. */
  codigoConfirmado(codigo) {
    return local.ler(`codigo-confirmado.${codigo}`) === "1";
  },

  confirmarCodigo(codigo) {
    local.gravar(`codigo-confirmado.${codigo}`, "1");
  },

  ir(hash) {
    if (location.hash === hash) rotear();
    else location.hash = hash;
  },
};

/**
 * Põe a vista na página e espera ela montar. `sinal` é cancelado quando a pessoa vai para outra vista
 * antes desta terminar de abrir (ou quando sai dela): as vistas ligam os atalhos de teclado com ele.
 */
async function mostrar([nome, modulo], sinal) {
  // cada vista num invólucro próprio: o que uma vista abandonada ou desmontada ainda terminar de fazer
  // (uma leitura da pasta que demorou) mexe nos elementos dela, já fora da página, e não nos da seguinte
  const raiz = document.createElement("div");
  raiz.className = "vista";
  raiz.append(document.getElementById(`tpl-${nome}`).content.cloneNode(true));
  document.getElementById("app").replaceChildren(raiz);
  for (const v of raiz.querySelectorAll("[data-versao]")) v.textContent = `v${VERSAO}`;
  document.body.className = modulo.CLASSE ?? "pagina-central";
  window.scrollTo(0, 0);
  return (await modulo.montar(raiz, ctx, sinal)) ?? null;
}

const roteador = criarRoteador({
  abrir: mostrar,
  aoErro: (e) => {
    console.error(e);
    mostrarErroGeral(mensagemDeErro(e));
  },
});

function rotear() {
  const nome = location.hash.replace(/^#\/?/, "").split(/[?/]/)[0];
  if (ANTIGAS[nome]) {
    location.replace(location.hash.replace(nome, ANTIGAS[nome])); // o hashchange roteia de novo
    return Promise.resolve();
  }
  return roteador.ir(ctx.pasta ? ROTAS[nome] ?? ROTAS[""] : ["inicio", inicio]);
}

function mostrarErroGeral(texto) {
  let barra = document.getElementById("erro-geral");
  if (!barra) {
    barra = document.createElement("p");
    barra.id = "erro-geral";
    barra.className = "erro-geral";
    barra.setAttribute("role", "alert");
    document.body.prepend(barra);
  }
  barra.textContent = texto;
  barra.hidden = !texto;
}

async function registrarServiceWorker() {
  if (!("serviceWorker" in navigator) || !window.isSecureContext || local.ler("sem-sw")) return;
  try {
    await navigator.serviceWorker.register("./sw.js");
  } catch (e) {
    console.warn("sem trabalho offline:", e);
  }
}

window.addEventListener("beforeunload", (e) => {
  if (ctx.importacao?.worker) {
    e.preventDefault();
    e.returnValue = "";
  }
});

window.addEventListener("unhandledrejection", (e) => {
  console.error(e.reason);
  mostrarErroGeral(mensagemDeErro(e.reason));
});

async function iniciar() {
  registrarServiceWorker();
  gravador.definirAvisoGeral(mostrarErroGeral); // uma gravação por trás que falhou sem a página dela aberta
  try {
    await carregarEsquemas();
  } catch (e) {
    mostrarErroGeral(`não consegui carregar os formatos dos arquivos: ${mensagemDeErro(e)}`);
    return;
  }
  const lemb = await armazenamento.lembrada();
  ctx.lembrada = lemb;
  if (lemb) {
    try {
      if (await armazenamento.temPermissao(lemb.alca)) ctx.usar(lemb);
    } catch {
      // a pasta sumiu ou o navegador esqueceu: a vista inicial pede de novo
    }
  }
  window.addEventListener("hashchange", rotear);
  await rotear();
}

window.anotacao = ctx; // ajuda a depurar e a testar
iniciar();
