// Vistas "Revisão às cegas" (pontos e placas): o próximo rótulo de outra pessoa, sem dizer de quem
// é. Quem revisa aprova, corrige (a correção vira uma versão nova, com a autoria de quem revisou) ou
// devolve com um motivo (o rótulo volta para quem anotou).

import { descricaoPonto } from "../nucleo/campo.js";
import { pendentesRevisao } from "../nucleo/filas.js";
import { MOTIVOS } from "../nucleo/formatos.js";
import { ForaDaFila, salvarRevisao } from "../nucleo/rotulos.js";
import { ConferenciaAoVivo } from "./conferencia.js";
import { Mapa } from "./mapa.js";
import { Marcador, textoCruzamento } from "./marcador.js";
import { Pintor } from "./pintor.js";
import { abrirImagem, avisoQueFica, caixas, escrevendo, esperandoLeitura, limparErro, textoSituacao, umClique } from "./tarefa.js";
import { TempoAtivo } from "./tempo.js";
import { gravador, mostrarGravacoes } from "./gravador.js";
import { el, formatarTempo, local, mensagemDeErro, numero } from "./util.js";
import { vigiar } from "./vigia.js";
import { ligarFerramentas } from "./vista-placas.js";

const PARTIU = { nenhuma: "do zero", modelo: "de um modelo", rotulo_anterior: "da versão anterior (devolvida)", rotulo_revisado: "de uma revisão" };

async function montarRevisao(raiz, ctx, tarefa, sinal) {
  const $ = (id) => el(id, raiz);
  const { pasta, indice } = ctx;
  const pontos = tarefa === "pontos";
  const cx = caixas(raiz, tarefa);
  let tela = null; // o Marcador (pontos) ou o Pintor (placas)
  let atual = null; // {arquivo, rotulo, mascara, regiao, pessoa}
  let urlImagem = null;
  let vivo = true;
  let primeiraVez = true;
  // A fila fica na memória: depois de cada decisão, a próxima imagem (já carregada) entra na hora e a
  // decisão é gravada por trás (gravador.js). A fila é relida por trás, a cada atualização do vigia.
  let fila = []; // [{arquivo, rotulo, item}] ainda por mostrar (sem a da tela)
  let emTela = null; // a entrada na tela (ou abrindo)
  let pessoaDaFila = null;
  const decididos = new Set(); // os rótulos já decididos aqui (gravados ou ainda gravando)
  let pronto = null; // a próxima, já com a imagem: {entrada, img, url, mascara, regiao}
  let preparando = null;
  // a pessoa foi para outra página (mesmo antes desta terminar de abrir): o que ainda corre para
  sinal?.addEventListener("abort", () => {
    vivo = false;
  });
  const tempo = new TempoAtivo({ aoTique: (s) => { $("tempo").textContent = formatarTempo(s); } });
  const camera = pontos ? new ConferenciaAoVivo($("camera"), indice) : null;
  $("motivo").replaceChildren(...Object.entries(MOTIVOS[tarefa]).map(([v, t]) => new Option(t, v)));

  const corrigindo = () => !$("secao-corrigir").hidden;
  const ferramentas = pontos ? null : ligarFerramentas(raiz, $, () => tela);
  const mapa = pontos
    ? new Mapa($("mapa"), {
      giro: Number(local.ler("giro-mapa", "0")) || 0,
      aoEscolher: (nome) => {
        if (tela && corrigindo()) tela.escolher(nome);
      },
      aoPassar: (nome) => {
        if (!tela) return;
        tela.destaque = nome;
        tela.desenhar();
        $("dica").textContent = nome ? descricaoPonto(nome) : "";
        mapa.atualizar({ destaque: nome });
      },
    })
    : null;

  function atualizarPontos() {
    if (!tela || !pontos) return;
    const lista = tela.lista();
    $("r-pontos").textContent = atual ? `${atual.rotulo.pontos.length} marcado(s)${corrigindo() ? ` · na correção: ${lista.length}` : ""}` : "";
    if (atual) camera.conferirDepois(lista);
    mapa.atualizar({ estados: new Map(lista.map((p) => [p.ponto, "marcado"])), selecionado: tela.selecionado });
    const e = $("escolha");
    $("cruzamento").setAttribute("aria-pressed", String(Boolean(tela.cruzamento)));
    if (!corrigindo()) e.textContent = "Passe o mouse num ponto (na imagem ou no mapa) para ver o nome.";
    else if (tela.cruzamento) e.textContent = textoCruzamento(tela, descricaoPonto);
    else if (tela.pendente) e.textContent = "Qual ponto é este? Clique nele no mapa. (Esc cancela)";
    else if (tela.selecionado) e.textContent = `${descricaoPonto(tela.selecionado)} — clique na imagem onde ele está.`;
    else e.textContent = "Escolha um ponto no mapa e clique no lugar dele na imagem.";
    const ul = $("lista-pontos");
    ul.replaceChildren();
    for (const p of lista) {
      const li = document.createElement("li");
      const nome = Object.assign(document.createElement("button"), { type: "button", className: "nome-ponto", textContent: p.ponto, title: descricaoPonto(p.ponto) });
      nome.onclick = () => tela.escolher(p.ponto);
      const tirar = Object.assign(document.createElement("button"), { type: "button", className: "x", textContent: "×", title: "Apagar o ponto" });
      tirar.onclick = () => tela.apagar(p.ponto);
      li.append(nome, tirar);
      ul.append(li);
    }
  }

  function soltarImagem() {
    if (urlImagem) URL.revokeObjectURL(urlImagem);
    urlImagem = null;
  }

  function largarTela() {
    if (!tela) return;
    tela.destruir();
    tela = null;
    window.revisando = null;
    const c = $("tela");
    c.getContext("2d").clearRect(0, 0, c.width, c.height);
  }

  function mostrarVazio(texto) {
    camera?.definirItem(null);
    largarTela();
    soltarImagem();
    atual = null;
    emTela = null;
    window.itemRevisao = null;
    $("painel").hidden = true;
    $("vazio").hidden = false;
    $("vazio").textContent = texto;
  }

  const nadaParaRevisar = () => (pontos ? "Nenhum rótulo de pontos de outra pessoa esperando revisão." : "Nenhuma pintura de placa de outra pessoa esperando revisão.");

  function contar() {
    const n = fila.length + (emTela ? 1 : 0);
    $("pendentes").textContent = n ? `${n} esperando revisão` : "";
  }

  /** Relê a fila da pessoa (sem o que está na tela e sem o que já foi decidido aqui); null se a pessoa mudou. */
  async function lerFila(pessoa) {
    const pend = await pendentesRevisao(indice, tarefa, pessoa, { sinal });
    if (!vivo || ctx.pessoa() !== pessoa) return null;
    const naTela = emTela?.arquivo.caminho;
    fila = pend.filter((e) => !decididos.has(e.arquivo.caminho) && e.arquivo.caminho !== naTela);
    pessoaDaFila = pessoa;
    contar();
    return fila;
  }

  /** A imagem (e, nas placas, a máscara) de uma entrada da fila, pronta para a tela. */
  async function preparar(entrada) {
    const { arquivo, rotulo, item: daFila } = entrada;
    const regiao = pontos ? null : daFila?.regiao ?? null;
    const item = { tarefa, partida: arquivo.partida, quadro: arquivo.quadro, largura: rotulo.largura, altura: rotulo.altura };
    const { img, url } = await abrirImagem(pasta, item);
    try {
      const mascara = !pontos && rotulo.mascara ? (await indice.mascara(`${pasta.rotulos(arquivo.partida, tarefa)}/${rotulo.mascara}`)).dados : null;
      return { entrada, img, url, mascara, regiao };
    } catch (e) {
      URL.revokeObjectURL(url);
      throw e;
    }
  }

  function soltarPronto() {
    if (pronto) URL.revokeObjectURL(pronto.url);
    pronto = null;
  }

  /** Carrega por trás a imagem da próxima da fila, para ela entrar na hora depois da decisão. */
  async function prepararSeguinte() {
    const seguinte = fila[0];
    if (!seguinte) return soltarPronto();
    const caminho = seguinte.arquivo.caminho; // a fila relida traz objetos novos: vale o rótulo
    if (pronto?.entrada.arquivo.caminho === caminho || preparando?.arquivo.caminho === caminho) return;
    preparando = seguinte;
    try {
      const p = await preparar(seguinte);
      if (!vivo || fila[0]?.arquivo.caminho !== caminho) {
        URL.revokeObjectURL(p.url);
        return;
      }
      soltarPronto();
      pronto = p;
    } catch {
      // a imagem ainda não chegou na pasta: o erro aparece quando chegar a vez dela
    } finally {
      if (preparando === seguinte) preparando = null;
    }
  }

  /** Põe na tela uma entrada já preparada (sem esperar nada). */
  function mostrar(p, pessoa) {
    const { arquivo, rotulo } = p.entrada;
    largarTela();
    soltarImagem();
    urlImagem = p.url;
    if (pontos) {
      tela = new Marcador($("tela"), {
        imagem: p.img,
        pontos: rotulo.pontos,
        somenteLeitura: true,
        aoMudar: atualizarPontos,
        aoPassar: (nome) => {
          $("dica").textContent = nome ? descricaoPonto(nome) : "";
          mapa.atualizar({ destaque: nome });
        },
        aoPendente: atualizarPontos,
        aoCruzamento: (e) => {
          $("erro").textContent = e.erro || e.aviso || "";
          atualizarPontos();
        },
      });
    } else {
      tela = new Pintor($("tela"), { imagem: p.img, mascara: p.mascara, regiao: p.regiao, somenteLeitura: true, aoMudar: ferramentas.mostrar });
      $("r-pixels").textContent = rotulo.mascara ? (rotulo.pixels ? `${numero(rotulo.pixels, 0)} pixels` : "nada (nada na frente da placa)") : "—";
    }
    window.revisando = tela; // ajuda a depurar e a testar
    $("r-situacao").textContent = textoSituacao(rotulo, tarefa);
    $("r-partiu").textContent = PARTIU[rotulo.partiu_de.fonte] || rotulo.partiu_de.fonte;
    $("r-comentario").textContent = rotulo.comentario || "—";
    $("comentario-dev").value = "";
    $("painel").hidden = false;
    $("vazio").hidden = true;
    atual = { arquivo, rotulo, mascara: p.mascara, regiao: p.regiao, pessoa };
    window.itemRevisao = { partida: arquivo.partida, quadro: arquivo.quadro, rotulo: arquivo.nome };
    camera?.definirItem({ partida: arquivo.partida, largura: rotulo.largura, altura: rotulo.altura });
    modo("ver");
    tempo.zerar();
  }

  /** Abre a próxima da fila: na hora, se já estava preparada. */
  async function abrirSeguinte() {
    const pessoa = ctx.pessoa();
    if (!pessoa) return mostrarVazio("Digite o seu código na página central.");
    atual = null;
    window.itemRevisao = null;
    if (tela) tela.somenteLeitura = true;
    const entrada = fila.shift();
    emTela = entrada ?? null;
    contar();
    if (!entrada) return mostrarVazio(nadaParaRevisar());
    let p;
    if (pronto?.entrada.arquivo.caminho === entrada.arquivo.caminho) {
      p = pronto;
      pronto = null;
    } else {
      soltarPronto();
      try {
        p = await preparar(entrada);
      } catch (e) {
        if (emTela === entrada) fila.unshift(entrada); // volta para a frente: o vigia tenta de novo
        throw e;
      }
      if (!vivo || emTela !== entrada) {
        URL.revokeObjectURL(p.url);
        return;
      }
    }
    mostrar(p, pessoa);
    prepararSeguinte();
  }

  function modo(qual) {
    $("decidir").hidden = qual !== "ver";
    $("secao-devolver").hidden = qual !== "devolver";
    $("secao-corrigir").hidden = qual !== "corrigir";
    if (tela) {
      tela.somenteLeitura = qual !== "corrigir";
      if (pontos) tela.cancelarCruzamento();
      if (qual !== "corrigir") {
        // voltou: a correção começada some
        if (pontos) tela.definir(atual?.rotulo.pontos ?? []);
        else tela.definir(atual?.mascara ?? null);
      }
      tela.desenhar();
    }
    if (qual === "corrigir") $("comentario-corr").value = "";
    if (pontos) atualizarPontos();
    else ferramentas.mostrar();
  }

  /** Lê a fila (a primeira vez, com o aviso do que está sendo lido) e abre a primeira. */
  async function carregar() {
    limparErro($("erro"));
    atual = null;
    emTela = null;
    window.itemRevisao = null;
    soltarPronto();
    if (tela) tela.somenteLeitura = true;
    const pessoa = ctx.pessoa();
    if (!pessoa) return mostrarVazio("Digite o seu código na página central.");
    // o que outra página ainda grava por trás conta (sem esperar para sempre)
    const pedido = gravador.esperar(10_000).then(() => lerFila(pessoa));
    // a primeira leitura da fila pode demorar numa pasta grande: a tela diz o que está fazendo
    const lida = primeiraVez ? await esperandoLeitura(pedido, indice, { painel: $("painel"), vazio: $("vazio") }, "Lendo a fila de revisão…") : await pedido;
    primeiraVez = false;
    if (!vivo || !lida) return;
    await abrirSeguinte();
  }

  const abrirProximo = () => carregar().catch((e) => mostrarVazio(mensagemDeErro(e)));

  /** A decisão sai da tela na hora (a próxima entra) e é gravada por trás. */
  async function enviar(decisao) {
    if (!atual || cx.aberta()) return;
    if (ctx.pessoa() !== atual.pessoa) {
      await abrirProximo();
      $("erro").textContent = "A pessoa escolhida mudou em outra aba.";
      return;
    }
    limparErro($("erro"));
    const feito = atual;
    const entrada = emTela;
    const segundos = tempo.segundos();
    decididos.add(feito.arquivo.caminho);
    gravador.enfileirar({
      descricao: `a revisão de ${feito.arquivo.quadro}`,
      gravar: async () => {
        await salvarRevisao(indice, tarefa, feito.pessoa, feito.arquivo, { ...decisao, segundos_ativos: segundos });
        ctx.registrarCodigo(feito.pessoa);
      },
      aoFalhar: (e) => {
        if (!vivo) return false; // a página já foi fechada: o aviso vai para a barra de erros
        if (e instanceof ForaDaFila) {
          avisoQueFica($("erro"), `O rótulo de ${feito.arquivo.quadro} já tinha sido revisado por outra pessoa: a sua decisão não foi gravada.`);
          return true;
        }
        // não gravou: o rótulo volta para a fila, logo depois do que está na tela
        decididos.delete(feito.arquivo.caminho);
        if (entrada && ctx.pessoa() === feito.pessoa) fila.unshift(entrada);
        contar();
        avisoQueFica($("erro"), `A revisão de ${feito.arquivo.quadro} não foi gravada (${mensagemDeErro(e)}); o rótulo voltou para a fila.`);
        if (!emTela) abrirSeguinte().catch((e2) => mostrarVazio(mensagemDeErro(e2)));
        else prepararSeguinte();
        return true;
      },
    });
    await abrirSeguinte().catch((e) => mostrarVazio(mensagemDeErro(e)));
  }

  /** A atualização por trás: a fila relida (o que outras pessoas fizeram, o que chegou de novo). */
  async function atualizarFila() {
    const pessoa = ctx.pessoa();
    if (!vivo || !pessoa) return;
    if (pessoa !== pessoaDaFila) return abrirProximo();
    if (!(await lerFila(pessoa))) return;
    if (!emTela && fila.length) return abrirSeguinte().catch((e) => mostrarVazio(mensagemDeErro(e))); // estava vazia
    prepararSeguinte();
  }

  async function salvarCorrecao() {
    if (!atual || !tela || cx.aberta()) return;
    const comentario = $("comentario-corr").value.trim();
    if (pontos) {
      if (tela.pendente) {
        $("erro").textContent = "Falta dizer qual é o ponto marcado com “?”: clique nele no mapa (ou Esc para cancelar).";
        return;
      }
      if (tela.cruzamento) {
        $("erro").textContent = "Termine o cruzamento (dois cliques em cada linha) ou cancele com Esc.";
        return;
      }
      const lista = tela.lista();
      if (!lista.length && !(await cx.confirmar("Salvar a correção sem nenhum ponto?", "Só quando nenhum ponto do campo aparece na imagem."))) return;
      await enviar({ decisao: "corrigir", correcao: { pontos: lista, situacao: "ok", motivo_descarte: null, comentario, segundos_ativos: tempo.segundos() } });
      return;
    }
    if (tela.laco) {
      $("erro").textContent = "Feche o laço (no primeiro ponto, com dois cliques ou Enter) ou cancele com Esc.";
      return;
    }
    if (!tela.pixels() && !(await cx.confirmar("Salvar a correção sem nada pintado?", "Só quando nada cobre a placa."))) return;
    await enviar({ decisao: "corrigir", correcao: { mascara: tela.mascara(), regiao: atual.regiao, situacao: "ok", motivo_descarte: null, comentario, segundos_ativos: tempo.segundos() } });
  }

  async function corrigirComDescarte() {
    if (!atual || cx.aberta()) return;
    const d = await cx.pedirDescarte();
    if (!d) return;
    const correcao = { situacao: "descartada", motivo_descarte: d.motivo, comentario: d.comentario, segundos_ativos: tempo.segundos() };
    await enviar({ decisao: "corrigir", correcao: pontos ? { ...correcao, pontos: [] } : { ...correcao, mascara: null } });
  }

  const aoTrocarPessoa = (e) => {
    if ((e.key === null || e.key === "anotacao.pessoa") && atual && ctx.pessoa() !== atual.pessoa) abrirProximo();
  };
  window.addEventListener("storage", aoTrocarPessoa, { signal: sinal });

  $("aprovar").onclick = umClique(() => enviar({ decisao: "aprovar" }));
  $("corrigir").onclick = () => modo("corrigir");
  $("devolver").onclick = () => modo("devolver");
  for (const b of raiz.querySelectorAll("[data-voltar]")) b.onclick = () => modo("ver");
  $("confirmar-devolver").onclick = umClique(() => {
    const motivo = $("motivo").value;
    const comentario = $("comentario-dev").value.trim();
    if (motivo === "outro" && !comentario) {
      $("erro").textContent = "“Outro” precisa de comentário.";
      return;
    }
    enviar({ decisao: "devolver", motivo, comentario });
  });
  $("salvar-correcao").onclick = umClique(salvarCorrecao);
  $("descartar").onclick = umClique(corrigirComDescarte);
  const alternarCruzamento = () => {
    if (!tela || !corrigindo()) return;
    $("erro").textContent = "";
    if (tela.cruzamento) tela.cancelarCruzamento();
    else tela.iniciarCruzamento();
  };
  if (pontos) {
    $("cruzamento").onclick = alternarCruzamento;
    $("desfazer").onclick = () => tela?.desfazer();
    $("girar").onclick = () => {
      mapa.girar();
      local.gravar("giro-mapa", mapa.giro);
    };
  }

  const teclas = (e) => {
    if (!tela || cx.aberta() || escrevendo(e)) return;
    const editar = corrigindo();
    if (!pontos && ferramentas.tecla(e, { editar })) return;
    if (pontos && e.key === " ") {
      e.preventDefault();
      tela.espaco = e.type === "keydown";
      return;
    }
    if (e.type !== "keydown") return;
    const k = e.key.toLowerCase();
    if (pontos) {
      if (editar && (e.ctrlKey || e.metaKey) && k === "z") {
        e.preventDefault();
        if (e.shiftKey) tela.refazer();
        else tela.desfazer();
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (k === "r") return $("girar").click();
      if (k === "0") return tela.ajustarVista();
      if (k === "+" || k === "=") return tela.aproximar(1.25);
      if (k === "-") return tela.aproximar(0.8);
      if (k === "h") {
        tela.mostrarPontos = !tela.mostrarPontos;
        return tela.desenhar();
      }
      if (k === "l") {
        tela.mostrarNomes = !tela.mostrarNomes;
        return tela.desenhar();
      }
      if (editar) {
        if (k === "x") alternarCruzamento();
        else if (k === "escape") {
          if (tela.cruzamento || tela.construcao) tela.cancelarCruzamento();
          else tela.cancelar();
        } else if (k === "backspace" && tela.cruzamento) {
          e.preventDefault();
          tela.tirarCliqueDoCruzamento();
        } else if ((k === "delete" || k === "backspace") && (tela.destaque ?? tela.selecionado)) {
          e.preventDefault();
          tela.apagar(tela.destaque ?? tela.selecionado);
        }
        return;
      }
    } else if (e.ctrlKey || e.metaKey || e.altKey || editar) {
      return;
    }
    // vendo: as decisões (segurar a tecla não decide as imagens seguintes)
    if (!$("secao-devolver").hidden || e.repeat) return;
    if (k === "a") enviar({ decisao: "aprovar" });
    else if (k === "c") modo("corrigir");
    else if (k === "d") modo("devolver");
  };
  window.addEventListener("keydown", teclas, { signal: sinal });
  window.addEventListener("keyup", teclas, { signal: sinal });

  const pararGravacoes = mostrarGravacoes($("gravando"));
  await abrirProximo();
  // a fila é relida por trás: o que outras pessoas revisaram sai, o que chegou (pelo Drive) entra
  const vigia = vigiar(ctx, () => true, atualizarFila);

  return {
    desmontar() {
      vivo = false;
      vigia.parar();
      pararGravacoes();
      soltarPronto();
      window.removeEventListener("keydown", teclas);
      window.removeEventListener("keyup", teclas);
      window.removeEventListener("storage", aoTrocarPessoa);
      tempo.destruir();
      camera?.destruir();
      cx.destruir();
      mapa?.destruir();
      largarTela();
      soltarImagem();
    },
  };
}

export const revisaoPontos = { CLASSE: "pagina-editor", montar: (raiz, ctx, sinal) => montarRevisao(raiz, ctx, "pontos", sinal) };
export const revisaoPlacas = { CLASSE: "pagina-editor", montar: (raiz, ctx, sinal) => montarRevisao(raiz, ctx, "placas", sinal) };
