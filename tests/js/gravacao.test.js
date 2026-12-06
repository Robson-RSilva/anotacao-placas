// Confirmar na hora (0.18.2): as pastas abertas reaproveitadas, a revisão que confere só a partida do
// rótulo, o próximo item que pula o que está na tela e o que ainda grava, e as gravações por trás.

import assert from "node:assert/strict";
import { test } from "node:test";

import { pendentesRevisao, proximo } from "../../web/js/nucleo/filas.js";
import { Pasta } from "../../web/js/nucleo/pasta.js";
import { ForaDaFila, salvarRevisao } from "../../web/js/nucleo/rotulos.js";
import { gravador, mostrarGravacoes } from "../../web/js/ui/gravador.js";
import { PARTIDA, PastaMemoria, criarPartida, gravarPontos, pastaExemplo } from "./apoio.js";

const ITENS = [{}, {}, {}]; // t0000001000 … t0000003000
const OUTRA = "2026-11-03_estadio-sintetico_time-c-time-d";

test("a pasta reaproveita as pastas já abertas: ler de novo não desce desde a raiz", async () => {
  const { pasta } = await pastaExemplo();
  await criarPartida(pasta, ITENS);
  const dir = pasta.rotulos(PARTIDA, "pontos");
  await gravarPontos(pasta, { quadro: "t0000002000", pessoa: "A01" }); // a pasta existe (uma que falta não fica guardada)
  await pasta.listar(dir);
  const original = PastaMemoria.prototype.getDirectoryHandle;
  let descidas = 0;
  PastaMemoria.prototype.getDirectoryHandle = function (...a) {
    descidas += 1;
    return original.apply(this, a);
  };
  try {
    await pasta.listar(dir);
    await pasta.existe(`${dir}/t0000001000__A01__v1.json`);
    await gravarPontos(pasta, { quadro: "t0000001000", pessoa: "A01" });
  } finally {
    PastaMemoria.prototype.getDirectoryHandle = original;
  }
  assert.equal(descidas, 0);
});

test("uma pasta apagada em outro computador: a gravação desce de novo desde a raiz e a cria", async () => {
  const { pasta } = await pastaExemplo();
  await criarPartida(pasta, ITENS);
  const dir = pasta.revisoes(PARTIDA, "pontos");
  await pasta.escrever(`${dir}/x.json`, "{}"); // a pasta fica aberta (guardada) aqui
  const outro = new Pasta(pasta.raiz);
  await outro.apagar(dir, { recursivo: true });
  assert.deepEqual(await pasta.listar(dir), []); // a alça guardada não serve mais: a pasta sumiu
  await pasta.escrever(`${dir}/y.json`, "{}");
  assert.deepEqual((await outro.listar(dir)).map((i) => i.nome), ["y.json"]);
});

test("apagar por aqui esquece as pastas abertas: a próxima gravação recria a pasta", async () => {
  const { pasta } = await pastaExemplo();
  await pasta.escrever("a/b/c.json", "{}");
  await pasta.apagar("a", { recursivo: true });
  await pasta.escrever("a/b/d.json", "{}");
  assert.deepEqual((await new Pasta(pasta.raiz).listar("a/b")).map((i) => i.nome), ["d.json"]);
});

test("a revisão confere se o rótulo ainda espera lendo só a partida dele", async () => {
  const { pasta, indice } = await pastaExemplo();
  await criarPartida(pasta, ITENS);
  await criarPartida(pasta, ITENS, { partida: OUTRA });
  for (const p of [PARTIDA, OUTRA]) await gravarPontos(pasta, { partida: p, quadro: "t0000001000", pessoa: "A01" });
  const [alvo] = (await pendentesRevisao(indice, "pontos", "A02")).filter((e) => e.arquivo.partida === PARTIDA);
  const listar = pasta.listar.bind(pasta);
  const lidas = [];
  pasta.listar = (d) => {
    lidas.push(d);
    return listar(d);
  };
  try {
    await salvarRevisao(indice, "pontos", "A02", alvo.arquivo, { decisao: "aprovar", segundos_ativos: 3 });
  } finally {
    pasta.listar = listar;
  }
  assert.ok(lidas.length > 0);
  assert.ok(lidas.every((d) => !d.includes(OUTRA)), `leu a outra partida: ${lidas.join(", ")}`);
  // outra pessoa já revisou: a gravação seguinte do mesmo rótulo não acontece
  await assert.rejects(salvarRevisao(indice, "pontos", "A03", alvo.arquivo, { decisao: "aprovar", segundos_ativos: 1 }), ForaDaFila);
});

test("o próximo item pula o que está na tela e o que ainda está gravando por trás", async () => {
  const { pasta, indice } = await pastaExemplo();
  await criarPartida(pasta, ITENS);
  const chave = (p) => `${p.partida}|${p.quadro}`;
  const a = await proximo(indice, "pontos", "A01");
  const b = await proximo(indice, "pontos", "A01", { pular: new Set([chave(a)]) });
  const c = await proximo(indice, "pontos", "A01", { pular: new Set([chave(a), chave(b)]) });
  assert.equal(new Set([a.quadro, b.quadro, c.quadro]).size, 3);
  assert.equal(await proximo(indice, "pontos", "A01", { pular: new Set([a, b, c].map(chave)) }), null);
  // depois de gravado, o item sai sozinho (e o pular já não precisa dele)
  await gravarPontos(pasta, { quadro: a.quadro, pessoa: "A01" });
  assert.equal((await proximo(indice, "pontos", "A01")).quadro, b.quadro);
});

test("as gravações por trás: uma de cada vez, na ordem; a falha vai para quem pediu, ou para o aviso geral", async () => {
  const feitas = [];
  const avisos = [];
  const tratadas = [];
  gravador.definirAvisoGeral((t) => avisos.push(t));
  const contagens = [];
  const desligar = gravador.aoMudar((n) => contagens.push(n));
  let soltar;
  const portao = new Promise((r) => {
    soltar = r;
  });
  gravador.enfileirar({
    descricao: "a primeira",
    gravar: async () => {
      await portao;
      feitas.push(1);
    },
  });
  gravador.enfileirar({
    descricao: "a segunda",
    gravar: async () => {
      throw new Error("disco cheio");
    },
    aoFalhar: (e) => {
      tratadas.push(e.message);
      return true;
    },
  });
  gravador.enfileirar({
    descricao: "a terceira",
    gravar: async () => {
      throw new Error("sem permissão");
    },
  });
  gravador.enfileirar({ descricao: "a quarta", gravar: async () => feitas.push(4) });
  assert.equal(gravador.pendentes, 4);
  soltar();
  await gravador.esperar();
  desligar();
  assert.deepEqual(feitas, [1, 4]);
  assert.deepEqual(tratadas, ["disco cheio"]);
  assert.deepEqual(avisos, ["Não deu para gravar a terceira: sem permissão"]);
  assert.equal(gravador.pendentes, 0);
  assert.equal(contagens.at(-1), 0);
  gravador.definirAvisoGeral((t) => console.error(t));
});

test("o aviso das gravações: nada antes da primeira, \"salvando…\" enquanto grava, \"tudo salvo\" depois", async () => {
  const classes = new Set();
  const el = { hidden: false, textContent: "", classList: { toggle: (c, sim) => (sim ? classes.add(c) : classes.delete(c)) } };
  const desligar = mostrarGravacoes(el);
  assert.equal(el.hidden, true);
  let soltar;
  gravador.enfileirar({ descricao: "x", gravar: () => new Promise((r) => (soltar = r)) });
  gravador.enfileirar({ descricao: "y", gravar: async () => {} });
  assert.deepEqual([el.hidden, el.textContent, classes.has("salvando")], [false, "salvando 2…", true]);
  soltar();
  await gravador.esperar();
  assert.deepEqual([el.hidden, el.textContent, classes.has("salvando")], [false, "tudo salvo", false]);
  desligar();
});

test("o aviso de uma gravação que falhou fica na tela mesmo com a pessoa seguindo (e sai depois)", async () => {
  const { avisoQueFica, limparErro, umClique } = await import("../../web/js/ui/tarefa.js");
  const el = { textContent: "", dataset: {} };
  avisoQueFica(el, "não foi gravado", 30);
  limparErro(el); // a próxima decisão não o apaga…
  assert.equal(el.textContent, "não foi gravado");
  await new Promise((r) => setTimeout(r, 40));
  limparErro(el); // …depois do tempo, sim
  assert.equal(el.textContent, "");
  // o segundo clique de um clique duplo não decide a imagem seguinte
  const cliques = [];
  const tratar = umClique(() => cliques.push(1));
  tratar({ detail: 1 });
  tratar({ detail: 2 });
  tratar({ detail: 0 }); // o click() de um programa
  assert.equal(cliques.length, 2);
});

test("esperar as gravações tem limite: uma gravação que não termina não prende quem espera", async () => {
  let soltar;
  gravador.enfileirar({ descricao: "travada", gravar: () => new Promise((r) => (soltar = r)) });
  const t = Date.now();
  await gravador.esperar(30);
  assert.ok(Date.now() - t < 1000);
  assert.equal(gravador.pendentes, 1);
  soltar();
  await gravador.esperar();
  assert.equal(gravador.pendentes, 0);
});
