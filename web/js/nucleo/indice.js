// Índice dos rótulos e revisões da pasta.
//
// Não há banco de dados: a verdade são os arquivos na pasta sincronizada. O índice só evita reler o
// mesmo arquivo a cada clique. Arquivos inválidos ficam em `invalidos` e não entram em nada.
//
// Rótulos e revisões nunca mudam depois de gravados (ADR-0002: um arquivo por pessoa e por versão,
// nunca sobrescrito — uma mudança é uma versão nova, com outro nome). Por isso o índice lê cada um uma
// vez só: depois, só lista as pastas e lê os nomes novos, e um nome que sai da pasta (o item foi
// excluído) sai também do índice. Até a 0.18.0 cada atualização consultava cada arquivo de novo, duas
// vezes por tarefa: com milhares de rótulos, a central não terminava de calcular. Os outros arquivos
// (manifesto, fila, lotes, gabarito, máscaras) podem mudar e são relidos quando mudam a data de
// modificação ou o tamanho.
//
// A mesma leitura pedida de novo enquanto ainda corre (a fila de revisão e o placar, na mesma
// atualização) divide o trabalho; os arquivos novos são lidos vários de cada vez; e um arquivo que não
// abre em `prazoMs` (o Drive ainda trazendo, uma pasta de rede travada) fica de fora como "ainda
// sincronizando", em vez de prender a página.

import { PARTIDA_GABARITO, RE_GABARITO, RE_PARTIDA, mascaraDe } from "./convencoes.js";
import { TIPOS_DA_TAREFA, validar } from "./formatos.js";
import { decodificarPng } from "./png.js";

const ms = (iso) => Date.parse(iso);

/** Quanto se espera por um arquivo antes de dá-lo como "ainda sincronizando". */
export const PRAZO_MS = 10_000;
/** Quantos arquivos se lê ao mesmo tempo. */
export const LEITURAS_JUNTAS = 16;
/** Memória para as máscaras decodificadas: passando disso, saem as usadas há mais tempo. */
export const BYTES_MASCARAS = 128 * 2 ** 20;

/** Um arquivo que não abriu no prazo (ainda sincronizando, ou a pasta travada). */
export class ArquivoTravado extends Error {
  constructor(caminho, prazoMs) {
    super(`o arquivo não abriu em ${Math.round(prazoMs / 1000)} s (ainda sincronizando?): ${caminho}`);
    this.name = "ArquivoTravado";
    this.caminho = caminho;
  }
}

function naoEncontrado(caminho) {
  const e = new Error(`arquivo não encontrado: ${caminho}`);
  e.name = "NotFoundError";
  return e;
}

/**
 * Aplica `fn` a cada item, até `n` de cada vez, e devolve os resultados na ordem dos itens. Na primeira
 * falha, os outros param de pegar itens e a falha sobe.
 */
export async function emParalelo(itens, n, fn) {
  const out = new Array(itens.length);
  let proximo = 0;
  let falhou = false;
  const trabalhar = async () => {
    while (!falhou && proximo < itens.length) {
      const i = proximo++;
      try {
        out[i] = await fn(itens[i], i);
      } catch (e) {
        falhou = true;
        throw e;
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, itens.length)) }, trabalhar));
  return out;
}

export class IndicePartida {
  constructor(partida) {
    this.partida = partida;
    this.rotulos = []; // [{caminho, nome, partida, quadro (o item: quadro ou recorte), pessoa, versao, dados}]
    this.revisoes = [];
    this.revisoesDe = new Map(); // nome do rótulo -> [revisão]
    this.invalidos = []; // [{caminho, nome, erro}]
    this.esperando = []; // [{caminho, nome, erro?}]: ainda sincronizando (a máscara das placas não chegou, ou o arquivo não abriu)
    this._porQuadro = null;
    this._nPorQuadro = -1;
  }

  /** Os rótulos de um item, na ordem do índice (consulta guardada: o índice não muda depois de lido). */
  doQuadro(quadro) {
    if (this._nPorQuadro !== this.rotulos.length) {
      this._porQuadro = this.porQuadro();
      this._nPorQuadro = this.rotulos.length;
    }
    return this._porQuadro.get(quadro) ?? [];
  }

  versoes(quadro, pessoa) {
    return this.doQuadro(quadro).filter((a) => a.pessoa === pessoa).sort((a, b) => a.versao - b.versao);
  }

  /** Última versão de cada (quadro, pessoa), em Map com a chave "quadro|pessoa". */
  ultimos() {
    return this._ultimos(this.rotulos);
  }

  /** Como `ultimos`, mas só os rótulos da própria pessoa: sem as correções que ela fez revisando. */
  ultimosProprios() {
    return this._ultimos(this.rotulos.filter((a) => a.dados.corrige === null));
  }

  _ultimos(rotulos) {
    const out = new Map();
    for (const a of rotulos) {
      const k = `${a.quadro}|${a.pessoa}`;
      const atual = out.get(k);
      if (!atual || a.versao > atual.versao) out.set(k, a);
    }
    return out;
  }

  porQuadro() {
    const out = new Map();
    for (const a of this.rotulos) {
      if (!out.has(a.quadro)) out.set(a.quadro, []);
      out.get(a.quadro).push(a);
    }
    return out;
  }

  /** A revisão mais recente de um rótulo (pelo nome do arquivo), ou null. */
  ultimaRevisao(nomeRotulo) {
    const rs = this.revisoesDe.get(nomeRotulo) || [];
    let melhor = null;
    for (const r of rs) if (!melhor || ms(r.criado_em) > ms(melhor.criado_em)) melhor = r;
    return melhor;
  }
}

export class Indice {
  /**
   * @param {import("./pasta.js").Pasta} pasta
   * @param {{prazoMs?: number, juntas?: number, bytesMascaras?: number}} [opcoes]
   */
  constructor(pasta, { prazoMs = PRAZO_MS, juntas = LEITURAS_JUNTAS, bytesMascaras = BYTES_MASCARAS } = {}) {
    this.pasta = pasta;
    this.prazoMs = prazoMs;
    this.juntas = juntas;
    this.bytesMascaras = bytesMascaras;
    this._cache = new Map(); // caminho -> {assinatura, tipo, valor}: os arquivos que podem mudar
    this._fixos = new Map(); // pasta de rótulos ou de revisões -> Map(nome -> dados): os que nunca mudam, já conferidos
    this._mascaras = new Map(); // caminho -> {assinatura, valor, bytes}, da usada há mais tempo para a mais recente
    this._bytesMascaras = 0;
    this._emCurso = new Map(); // leituras em curso: pedida de novo, a mesma promessa
    this._versao = 0; // muda a cada arquivo gravado ou apagado por esta página
    this._lendo = { lidos: 0, total: 0 };
    pasta.aoMudar?.((caminho) => this._mudou(caminho));
  }

  /** As leituras em curso: {lidos, total} arquivos novos (total 0: nada sendo lido). */
  get progresso() {
    return { ...this._lendo };
  }

  /** Um arquivo foi gravado ou apagado por esta página: as leituras seguintes não juntam com as de antes. */
  _mudou(caminho) {
    this._versao += 1;
    for (const [dir, nomes] of this._fixos) {
      if (dir === caminho || dir.startsWith(`${caminho}/`)) this._fixos.delete(dir);
      else if (caminho.startsWith(`${dir}/`)) nomes.delete(caminho.slice(dir.length + 1));
    }
  }

  /** A promessa, ou ArquivoTravado se ela não termina no prazo. */
  _comPrazo(promessa, caminho) {
    let relogio;
    const prazo = new Promise((_, rejeitar) => {
      relogio = setTimeout(() => rejeitar(new ArquivoTravado(caminho, this.prazoMs)), this.prazoMs);
    });
    return Promise.race([promessa, prazo]).finally(() => clearTimeout(relogio));
  }

  /** A mesma leitura pedida de novo enquanto ainda corre (e nada foi gravado desde então): a mesma promessa. */
  _umaVez(chave, fn) {
    const k = `${this._versao}|${chave}`;
    let p = this._emCurso.get(k);
    if (!p) {
      p = fn().finally(() => this._emCurso.delete(k));
      this._emCurso.set(k, p);
    }
    return p;
  }

  async _validar(tipo, caminho, f) {
    const texto = await this._comPrazo(f.text(), caminho);
    let obj;
    try {
      obj = JSON.parse(texto);
    } catch (e) {
      throw new Error(`JSON inválido (${e.message})`);
    }
    return validar(tipo, obj);
  }

  /** Lê e valida um arquivo; relê só quando ele muda. `arquivo` (File) evita uma consulta. */
  async ler(tipo, caminho, arquivo = null) {
    const f = arquivo ?? (await this._comPrazo(this.pasta.arquivo(caminho), caminho));
    if (!f) throw naoEncontrado(caminho);
    const assinatura = `${f.lastModified}|${f.size}`;
    const hit = this._cache.get(caminho);
    if (hit && hit.assinatura === assinatura && hit.tipo === tipo) return hit.valor;
    const valor = await this._validar(tipo, caminho, f);
    this._cache.set(caminho, { assinatura, tipo, valor });
    return valor;
  }

  /** Igual a `ler`, mas devolve null quando o arquivo não existe. */
  async lerSeExiste(tipo, caminho) {
    const f = await this._comPrazo(this.pasta.arquivo(caminho), caminho);
    return f ? this.ler(tipo, caminho, f) : null;
  }

  equipe() {
    return this.pasta.lerEquipe();
  }

  divisao() {
    return this.pasta.lerDivisao();
  }

  manifesto(partida) {
    return this.ler("manifesto", this.pasta.manifesto(partida));
  }

  fila(partida) {
    return this.ler("fila", this.pasta.fila(partida));
  }

  tomadas(partida) {
    return this.ler("tomadas", this.pasta.tomadas(partida));
  }

  /** Os pontos de um modelo para o quadro, ou null. */
  previsaoPontos(partida, quadro) {
    return this.lerSeExiste("previsao_pontos", this.pasta.previsaoPontos(partida, quadro));
  }

  /**
   * Partidas completas (com manifesto), da mais antiga para a mais nova. Uma cujo manifesto não abre no
   * prazo entra, para aparecer nos problemas de `partidasProntas` (em vez de sumir sem explicação).
   */
  async listarPartidas() {
    const out = [];
    for (const item of await this.pasta.listar("partidas")) {
      if (item.tipo !== "pasta" || !RE_PARTIDA.test(item.nome)) continue;
      try {
        const h = await item.alca.getFileHandle("manifesto.json");
        const f = await this._comPrazo(h.getFile(), `partidas/${item.nome}/manifesto.json`);
        if (f.size) out.push(item.nome); // vazio: importação interrompida ou ainda sincronizando
      } catch (e) {
        if (e instanceof ArquivoTravado) out.push(item.nome);
        else if (e?.name !== "NotFoundError" && e?.name !== "TypeMismatchError") throw e;
      }
    }
    return out.sort();
  }

  /**
   * Os recortes da partida, de todos os lotes: {itens: Map(recorte -> {lote, item}), invalidos,
   * repetidos}, na ordem dos lotes e, em cada lote, na ordem dele. Um lote inválido (ou ainda
   * sincronizando) fica em `invalidos`; um recorte que já veio num lote anterior, em `repetidos`.
   */
  async recortes(partida) {
    const out = { itens: new Map(), invalidos: [], repetidos: [] };
    for (const l of await this.pasta.listarLotes(partida)) {
      let lote;
      try {
        const f = await this._comPrazo(l.alca.getFile(), l.caminho);
        if (!f.size) continue; // ainda sincronizando (ou uma escrita interrompida)
        lote = await this.ler("lote_recortes", l.caminho, f);
        if (lote.partida !== partida || lote.lote !== l.lote) throw new Error("o conteúdo não bate com o nome do arquivo (partida e lote)");
      } catch (e) {
        out.invalidos.push({ caminho: l.caminho, erro: e.message });
        continue;
      }
      for (const item of lote.itens) {
        if (out.itens.has(item.recorte)) out.repetidos.push({ lote: l.lote, recorte: item.recorte });
        else out.itens.set(item.recorte, { lote: l.lote, item });
      }
    }
    return out;
  }

  /**
   * A fila da tarefa na partida: nos pontos, a fila dos quadros sorteados (`fila.json`); nas placas, os
   * recortes dos lotes, cada um com o tamanho e a região da placa ({quadro: o recorte, dupla,
   * sem_previsao, atribuido_a, largura, altura, regiao, lote}).
   */
  async filaDaTarefa(partida, tarefa) {
    const fila = await this.fila(partida);
    if (tarefa !== "placas") return fila;
    const rec = await this.recortes(partida);
    const itens = [...rec.itens.values()].map(({ lote, item }) => ({
      quadro: item.recorte,
      dupla: item.dupla,
      sem_previsao: item.sem_previsao,
      atribuido_a: [],
      largura: item.largura,
      altura: item.altura,
      regiao: item.regiao,
      lote,
    }));
    return { formato: "recortes", partida, itens, invalidos: rec.invalidos, repetidos: rec.repetidos };
  }

  /**
   * As partidas que dá para usar, com manifesto e fila lidos (e, com `tarefa`, a fila da tarefa — nas
   * placas, os recortes — e os rótulos dela em `ip`). Uma partida incompleta (a fila ainda
   * sincronizando) ou com arquivo inválido vai para `problemas` e não trava as outras. Quem pede ao
   * mesmo tempo recebe a mesma leitura: não mexa no que volta.
   */
  partidasProntas(tarefa = null) {
    return this._umaVez(`prontas|${tarefa}`, () => this._partidasProntas(tarefa));
  }

  async _partidasProntas(tarefa) {
    const prontas = [];
    const problemas = [];
    for (const partida of await this.listarPartidas()) {
      try {
        const manifesto = await this.manifesto(partida);
        const fila = tarefa ? await this.filaDaTarefa(partida, tarefa) : await this.fila(partida);
        prontas.push({ partida, manifesto, fila, ip: tarefa ? await this.partida(partida, tarefa) : null });
      } catch (e) {
        problemas.push({ partida, erro: e.message || String(e) });
      }
    }
    return { prontas, problemas };
  }

  /** Itens do gabarito válidos da tarefa ("pontos" ou "placas"), em ordem de ID. Não mexa no que volta. */
  itensGabarito(tarefa) {
    return this._umaVez(`gabarito|${tarefa}`, () => this._itensGabarito(tarefa));
  }

  async _itensGabarito(tarefa) {
    const tipos = TIPOS_DA_TAREFA[tarefa];
    if (!tipos) throw new Error(`tarefa desconhecida: ${tarefa}`);
    const tipo = tipos.gabarito;
    const formato = tipos.formatoGabarito;
    const out = [];
    for (const item of await this.pasta.listar("gabarito/itens")) {
      if (item.tipo !== "arquivo" || !item.nome.endsWith(".json") || !RE_GABARITO.test(item.nome.slice(0, -5))) continue;
      const caminho = `gabarito/itens/${item.nome}`;
      try {
        const f = await this._comPrazo(item.alca.getFile(), caminho);
        const hit = this._cache.get(caminho);
        // o formato decide a tarefa: um item da outra tarefa não é inválido, só não é desta
        if (!(hit && hit.assinatura === `${f.lastModified}|${f.size}`)) {
          const bruto = JSON.parse(await this._comPrazo(f.text(), caminho));
          if (bruto.formato !== formato) continue;
        } else if (hit.tipo !== tipo) continue;
        const g = await this.ler(tipo, caminho, f);
        if (g.id === item.nome.slice(0, -5)) out.push(g);
      } catch {
        // item inválido (ou ainda sincronizando) não entra (o `anotacao validar` mostra)
      }
    }
    return out;
  }

  /** Os índices de uma máscara PNG da pasta ({largura, altura, dados}), relidos só quando o arquivo muda. */
  async mascara(caminho) {
    const f = await this._comPrazo(this.pasta.arquivo(caminho), caminho);
    if (!f) throw naoEncontrado(caminho);
    const assinatura = `${f.lastModified}|${f.size}`;
    const hit = this._mascaras.get(caminho);
    if (hit) this._mascaras.delete(caminho); // volta para o fim: a mais recente
    if (hit && hit.assinatura === assinatura) {
      this._mascaras.set(caminho, hit);
      return hit.valor;
    }
    if (hit) this._bytesMascaras -= hit.bytes;
    const valor = await decodificarPng(new Uint8Array(await this._comPrazo(f.arrayBuffer(), caminho)));
    const bytes = valor.dados?.byteLength ?? 0;
    this._mascaras.set(caminho, { assinatura, valor, bytes });
    this._bytesMascaras += bytes;
    for (const [c, m] of this._mascaras) {
      if (this._bytesMascaras <= this.bytesMascaras || c === caminho) break;
      this._mascaras.delete(c);
      this._bytesMascaras -= m.bytes;
    }
    return valor;
  }

  /**
   * Rótulos e revisões válidos da partida (ou do gabarito) na tarefa. Nas placas, um rótulo cuja
   * máscara ainda não chegou (o Drive sincronizando) fica em `esperando`, e não entra em nada; um
   * arquivo que não abre no prazo também. Quem pede ao mesmo tempo recebe a mesma leitura: não mexa no
   * que volta.
   */
  partida(partida, tarefa) {
    return this._umaVez(`partida|${partida}|${tarefa}`, () => this._lerPartida(partida, tarefa));
  }

  async _lerPartida(partida, tarefa) {
    const tipos = TIPOS_DA_TAREFA[tarefa];
    if (!tipos) throw new Error(`tarefa desconhecida: ${tarefa}`);
    const ip = new IndicePartida(partida);
    const dir = this.pasta.rotulos(partida, tarefa);
    const itens = await this.pasta.listar(dir);
    const mascaras = tarefa === "placas" ? new Set(itens.filter((i) => i.tipo === "arquivo" && i.nome.endsWith(".png")).map((i) => i.nome)) : null;
    const rotulos = this.pasta.arquivosDe(dir, itens);
    const lidos = await this._lerFixos(dir, rotulos, tipos.rotulo, (dados, a) => {
      if (dados[tipos.campo] !== a.quadro || dados.anotador !== a.pessoa || dados.versao !== a.versao || dados.partida !== partida) {
        throw new Error("o conteúdo não bate com o nome do arquivo");
      }
      if (mascaras && dados.mascara !== null && dados.mascara !== mascaraDe(a.nome)) throw new Error("a máscara precisa ter o nome do rótulo");
    });
    for (const [k, a] of rotulos.entries()) {
      const r = lidos[k];
      if (r.erro) {
        (r.travado ? ip.esperando : ip.invalidos).push({ caminho: a.caminho, nome: a.nome, erro: r.erro });
        continue;
      }
      if (mascaras && r.dados.mascara !== null && !mascaras.has(r.dados.mascara)) {
        ip.esperando.push({ caminho: a.caminho, nome: a.nome });
        continue;
      }
      ip.rotulos.push({ caminho: a.caminho, nome: a.nome, partida, quadro: a.quadro, pessoa: a.pessoa, versao: a.versao, dados: r.dados });
    }
    if (partida === PARTIDA_GABARITO) return ip;
    const dirRev = this.pasta.revisoes(partida, tarefa);
    const revisoes = this.pasta.arquivosDe(dirRev, await this.pasta.listar(dirRev));
    const lidas = await this._lerFixos(dirRev, revisoes, tipos.revisao, (r, a) => {
      if (r[tipos.campo] !== a.quadro || r.revisor !== a.pessoa || r.versao !== a.versao || r.partida !== partida) {
        throw new Error("o conteúdo não bate com o nome do arquivo");
      }
    });
    for (const [k, a] of revisoes.entries()) {
      const r = lidas[k];
      if (r.erro) {
        (r.travado ? ip.esperando : ip.invalidos).push({ caminho: a.caminho, nome: a.nome, erro: r.erro });
        continue;
      }
      ip.revisoes.push({ caminho: a.caminho, nome: a.nome, partida, quadro: a.quadro, pessoa: a.pessoa, versao: a.versao, dados: r.dados });
      if (!ip.revisoesDe.has(r.dados.rotulo)) ip.revisoesDe.set(r.dados.rotulo, []);
      ip.revisoesDe.get(r.dados.rotulo).push(r.dados);
    }
    return ip;
  }

  /**
   * Os dados de cada arquivo de uma pasta de rótulos ou de revisões ([{dados}] ou [{erro, travado}], na
   * ordem de `arquivos`): os já lidos vêm do índice, e só os nomes novos são lidos (vários de cada
   * vez), validados e conferidos com `confere(dados, arquivo)` — que falha quando o conteúdo não bate
   * com o nome. Um arquivo com problema não fica guardado: é lido de novo na próxima vez.
   */
  async _lerFixos(dir, arquivos, tipo, confere) {
    let fixos = this._fixos.get(dir);
    if (!fixos) this._fixos.set(dir, (fixos = new Map()));
    const presentes = new Set(arquivos.map((a) => a.nome));
    for (const nome of fixos.keys()) if (!presentes.has(nome)) fixos.delete(nome); // saiu da pasta: o item foi excluído
    const valores = new Map();
    const novos = [];
    for (const a of arquivos) {
      if (fixos.has(a.nome)) valores.set(a.nome, fixos.get(a.nome));
      else novos.push(a);
    }
    const erros = new Map();
    if (novos.length) {
      this._lendo.total += novos.length;
      try {
        await emParalelo(novos, this.juntas, async (a) => {
          try {
            const f = await this._comPrazo(a.alca.getFile(), a.caminho);
            const dados = await this._validar(tipo, a.caminho, f);
            confere(dados, a);
            fixos.set(a.nome, dados);
            valores.set(a.nome, dados);
          } catch (e) {
            erros.set(a.nome, { erro: e.message || String(e), travado: e instanceof ArquivoTravado });
          } finally {
            this._lendo.lidos += 1;
          }
        });
      } finally {
        if (this._lendo.lidos >= this._lendo.total) this._lendo = { lidos: 0, total: 0 };
      }
    }
    return arquivos.map((a) => (valores.has(a.nome) ? { dados: valores.get(a.nome) } : erros.get(a.nome)));
  }
}
