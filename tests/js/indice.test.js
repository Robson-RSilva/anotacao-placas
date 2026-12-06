// O índice numa pasta grande (0.18.1): cada rótulo e revisão lido uma vez só, leituras ao mesmo tempo
// dividindo o trabalho, o arquivo que não abre no prazo e a memória das máscaras.

import assert from "node:assert/strict";
import { test } from "node:test";

import { pendentesRevisao } from "../../web/js/nucleo/filas.js";
import { Indice, IndicePartida } from "../../web/js/nucleo/indice.js";
import { Pasta } from "../../web/js/nucleo/pasta.js";
import { calcularPlacar } from "../../web/js/nucleo/placar.js";
import { codificarPng } from "../../web/js/nucleo/png.js";
import { AGORA, ArquivoMemoria, PARTIDA, criarPartida, gravarPontos, gravarRevisao, pastaExemplo } from "./apoio.js";

const ITENS = [{}, {}, {}, {}]; // t0000001000 … t0000004000

/** Conta quantas vezes um arquivo da pasta em memória é aberto (getFile) até `parar()`. */
function contarAberturas() {
  const original = ArquivoMemoria.prototype.getFile;
  const conta = { n: 0 };
  ArquivoMemoria.prototype.getFile = function () {
    conta.n += 1;
    return original.call(this);
  };
  conta.parar = () => {
    ArquivoMemoria.prototype.getFile = original;
  };
  return conta;
}

/** A alça (ArquivoMemoria) de um arquivo da pasta. */
async function alca(pasta, caminho) {
  return (await pasta.listar(caminho.split("/").slice(0, -1).join("/"))).find((i) => i.nome === caminho.split("/").pop()).alca;
}

test("rótulos e revisões são lidos uma vez só: depois, só os nomes novos; o que sai da pasta sai do índice", async () => {
  const { pasta, indice } = await pastaExemplo();
  await criarPartida(pasta, ITENS);
  const n1 = await gravarPontos(pasta, { quadro: "t0000001000", pessoa: "A01" });
  const n2 = await gravarPontos(pasta, { quadro: "t0000002000", pessoa: "A01" });
  await gravarRevisao(pasta, { quadro: "t0000001000", rotulo: n1, revisor: "A02" });
  let ip = await indice.partida(PARTIDA, "pontos");
  assert.deepEqual(ip.rotulos.map((a) => a.nome), [n1, n2]);
  assert.equal(ip.revisoes.length, 1);

  const abertos = contarAberturas();
  try {
    ip = await indice.partida(PARTIDA, "pontos");
    assert.equal(abertos.n, 0, "nada é aberto de novo");
    assert.equal(ip.ultimaRevisao(n1).revisor, "A02");
    // outro computador (pelo Drive): um rótulo novo chega e um item é excluído — esta página não fica sabendo
    const outro = new Pasta(pasta.raiz);
    const n3 = await gravarPontos(outro, { quadro: "t0000003000", pessoa: "B01" });
    await outro.apagar(`${pasta.rotulos(PARTIDA, "pontos")}/${n2}`);
    abertos.n = 0;
    ip = await indice.partida(PARTIDA, "pontos");
    assert.deepEqual(ip.rotulos.map((a) => a.nome), [n1, n3]);
    assert.equal(abertos.n, 1, "só o rótulo novo foi aberto");
  } finally {
    abertos.parar();
  }
});

test("um arquivo com problema não fica guardado: é lido de novo até ficar bom", async () => {
  const { pasta, indice } = await pastaExemplo();
  await criarPartida(pasta, ITENS);
  const outro = new Pasta(pasta.raiz);
  const caminho = `${pasta.rotulos(PARTIDA, "pontos")}/t0000001000__B01__v1.json`;
  await outro.escrever(caminho, "{ ainda chegando"); // o Drive no meio da cópia
  let ip = await indice.partida(PARTIDA, "pontos");
  assert.equal(ip.rotulos.length, 0);
  assert.equal(ip.invalidos.length, 1);
  await outro.apagar(caminho);
  await gravarPontos(outro, { quadro: "t0000001000", pessoa: "B01" });
  ip = await indice.partida(PARTIDA, "pontos");
  assert.deepEqual(ip.rotulos.map((a) => a.pessoa), ["B01"]);
  assert.equal(ip.invalidos.length, 0);
});

test("duas leituras ao mesmo tempo dividem o trabalho (a fila de revisão e o placar, na mesma atualização)", async () => {
  const { pasta } = await pastaExemplo();
  await criarPartida(pasta, ITENS);
  for (const it of ["t0000001000", "t0000002000", "t0000003000"]) await gravarPontos(pasta, { quadro: it, pessoa: "A01" });
  const indice = new Indice(pasta);
  const abertos = contarAberturas();
  try {
    const [a, b] = await Promise.all([indice.partida(PARTIDA, "pontos"), indice.partida(PARTIDA, "pontos")]);
    assert.equal(a, b);
    assert.equal(abertos.n, 3);
    abertos.n = 0;
    await Promise.all([pendentesRevisao(indice, "pontos", "A02"), calcularPlacar(indice, AGORA)]);
    const placar = abertos.n;
    abertos.n = 0;
    await Promise.all([pendentesRevisao(indice, "pontos", "A02"), calcularPlacar(indice, AGORA)]);
    assert.equal(abertos.n, placar, "a mesma conta de novo não abre mais nada");
    assert.ok(placar <= 12, `uma atualização abre só manifesto, fila e cadastro (abriu ${placar})`);
  } finally {
    abertos.parar();
  }
});

test("depois de gravar por esta página, a leitura seguinte não junta com a que já corria", async () => {
  const { pasta, indice } = await pastaExemplo();
  await criarPartida(pasta, ITENS);
  const n1 = await gravarPontos(pasta, { quadro: "t0000001000", pessoa: "A01" });
  // a leitura em curso fica parada no rótulo que já existia
  const h = await alca(pasta, `${pasta.rotulos(PARTIDA, "pontos")}/${n1}`);
  let soltar;
  const portao = new Promise((r) => {
    soltar = r;
  });
  const getFile = h.getFile;
  h.getFile = async function () {
    await portao;
    return getFile.call(this);
  };
  const antes = indice.partida(PARTIDA, "pontos");
  await new Promise((r) => setTimeout(r, 0));
  const n2 = await gravarPontos(pasta, { quadro: "t0000002000", pessoa: "A01" });
  const depois = indice.partida(PARTIDA, "pontos");
  assert.notEqual(antes, depois);
  soltar();
  assert.deepEqual((await antes).rotulos.map((a) => a.nome), [n1]);
  assert.deepEqual((await depois).rotulos.map((a) => a.nome), [n1, n2]);
});

test("um arquivo que não abre no prazo fica esperando (ainda sincronizando), sem prender o resto", async () => {
  const { pasta } = await pastaExemplo();
  await criarPartida(pasta, ITENS);
  const n1 = await gravarPontos(pasta, { quadro: "t0000001000", pessoa: "A01" });
  const n2 = await gravarPontos(pasta, { quadro: "t0000002000", pessoa: "A01" });
  const indice = new Indice(pasta, { prazoMs: 30 });
  const h = await alca(pasta, `${pasta.rotulos(PARTIDA, "pontos")}/${n2}`);
  const getFile = h.getFile;
  h.getFile = () => new Promise(() => {}); // a pasta travada neste arquivo
  let ip = await indice.partida(PARTIDA, "pontos");
  assert.deepEqual(ip.rotulos.map((a) => a.nome), [n1]);
  assert.equal(ip.esperando.length, 1);
  assert.match(ip.esperando[0].erro, /não abriu em 0 s \(ainda sincronizando\?\)/);
  h.getFile = getFile; // chegou
  ip = await indice.partida(PARTIDA, "pontos");
  assert.deepEqual(ip.rotulos.map((a) => a.nome), [n1, n2]);
  assert.equal(ip.esperando.length, 0);
});

test("a partida cujo manifesto não abre no prazo aparece nos problemas, e as outras seguem", async () => {
  const { pasta } = await pastaExemplo();
  await criarPartida(pasta, ITENS);
  const outra = "2026-11-03_estadio-sintetico_time-c-time-d";
  await criarPartida(pasta, ITENS, { partida: outra });
  const h = await alca(pasta, pasta.manifesto(outra));
  h.getFile = () => new Promise(() => {});
  const indice = new Indice(pasta, { prazoMs: 30 });
  const { prontas, problemas } = await indice.partidasProntas("pontos");
  assert.deepEqual(prontas.map((p) => p.partida), [PARTIDA]);
  assert.equal(problemas.length, 1);
  assert.equal(problemas[0].partida, outra);
  assert.match(problemas[0].erro, /não abriu/);
});

test("enquanto lê, o índice diz quantos arquivos novos já leu; depois, nada", async () => {
  const { pasta, indice } = await pastaExemplo();
  await criarPartida(pasta, ITENS);
  const n1 = await gravarPontos(pasta, { quadro: "t0000001000", pessoa: "A01" });
  await gravarPontos(pasta, { quadro: "t0000002000", pessoa: "A01" });
  const h = await alca(pasta, `${pasta.rotulos(PARTIDA, "pontos")}/${n1}`);
  let soltar;
  const portao = new Promise((r) => {
    soltar = r;
  });
  const getFile = h.getFile;
  h.getFile = async function () {
    await portao;
    return getFile.call(this);
  };
  const lendo = indice.partida(PARTIDA, "pontos");
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(indice.progresso, { lidos: 1, total: 2 });
  soltar();
  await lendo;
  assert.deepEqual(indice.progresso, { lidos: 0, total: 0 });
});

test("as máscaras ficam na memória até o limite, e saem primeiro as usadas há mais tempo", async () => {
  const { pasta } = await pastaExemplo();
  const w = 40;
  const h = 25;
  const caminhos = ["m/a.png", "m/b.png", "m/c.png"];
  for (const [k, c] of caminhos.entries()) {
    const m = new Uint8Array(w * h).fill(k);
    await pasta.escrever(c, await codificarPng(m, w, h, [[0, 0, 0], [255, 255, 255], [9, 9, 9]]));
  }
  const indice = new Indice(pasta, { bytesMascaras: 2.5 * w * h }); // cabem duas
  const a = await indice.mascara(caminhos[0]);
  const b = await indice.mascara(caminhos[1]);
  assert.equal(await indice.mascara(caminhos[0]), a); // a volta a ser a mais recente
  await indice.mascara(caminhos[2]); // passa do limite: sai b, a usada há mais tempo
  assert.equal(await indice.mascara(caminhos[0]), a);
  assert.notEqual(await indice.mascara(caminhos[1]), b);
  assert.deepEqual(Array.from((await indice.mascara(caminhos[1])).dados.subarray(0, 3)), [1, 1, 1]);
});

test("a fila de revisão e o placar param quando a pessoa sai da página", async () => {
  const { pasta, indice } = await pastaExemplo();
  await criarPartida(pasta, ITENS);
  await gravarPontos(pasta, { quadro: "t0000001000", pessoa: "A01" });
  const saiu = AbortSignal.abort();
  await assert.rejects(calcularPlacar(indice, AGORA, { sinal: saiu }), { name: "AbortError" });
  await assert.rejects(pendentesRevisao(indice, "pontos", "A02", { sinal: saiu }), { name: "AbortError" });
  assert.equal((await pendentesRevisao(indice, "pontos", "A02")).length, 1);
});

test("os rótulos de um item: consulta guardada, refeita quando o índice cresce", () => {
  const ip = new IndicePartida(PARTIDA);
  const rotulo = (quadro, pessoa) => ({ nome: `${quadro}__${pessoa}__v1.json`, quadro, pessoa, versao: 1, dados: { corrige: null } });
  ip.rotulos.push(rotulo("t1", "A01"), rotulo("t2", "A01"));
  assert.deepEqual(ip.doQuadro("t1").map((a) => a.pessoa), ["A01"]);
  ip.rotulos.push(rotulo("t1", "A02"));
  assert.deepEqual(ip.doQuadro("t1").map((a) => a.pessoa), ["A01", "A02"]);
  assert.deepEqual(ip.doQuadro("t9"), []);
});
