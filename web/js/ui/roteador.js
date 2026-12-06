// Troca de vista sem nunca ficar presa: a navegação mais recente sempre vale.
//
// Até a 0.18.0 cada troca esperava a vista anterior terminar de abrir. A revisão, que lê a fila antes de
// mostrar o primeiro item, prendia o "← Central": o endereço mudava e a página não. Agora a vista que
// ainda está abrindo quando a pessoa vai para outra é abandonada na hora. O sinal dela é cancelado (os
// atalhos de teclado que ela ligou com esse sinal saem junto), a vista nova abre logo, e a abandonada é
// fechada (`desmontar`) quando terminar de abrir — fora da página, sem mexer em nada da vista nova.

/**
 * @param {object} op
 * @param {(rota: unknown, sinal: AbortSignal) => Promise<{desmontar?: () => unknown} | null>} op.abrir põe a
 *   vista da rota na página e devolve o que a vista montou (com `desmontar`)
 * @param {(erro: unknown) => void} [op.aoErro] o erro ao abrir a vista que vale (o de uma abandonada só
 *   vai para o console)
 * @returns {{ir: (rota: unknown) => Promise<void>, readonly abrindo: boolean}}
 */
export function criarRoteador({ abrir, aoErro = (e) => console.error(e) }) {
  let geracao = 0;
  let atual = null; // {vista, controle}: a vista montada que vale
  let pendente = null; // o controle da vista que ainda está abrindo

  const fechar = async (vista) => {
    try {
      await vista?.desmontar?.();
    } catch (e) {
      console.error(e);
    }
  };

  async function ir(rota) {
    const minha = ++geracao;
    pendente?.abort(); // a que ainda abria fica para trás: é fechada quando terminar de abrir
    pendente = null;
    const anterior = atual;
    atual = null;
    if (anterior) {
      anterior.controle.abort();
      await fechar(anterior.vista);
      if (minha !== geracao) return; // outra navegação chegou enquanto esta fechava a anterior
    }
    const controle = new AbortController();
    pendente = controle;
    let vista;
    try {
      vista = await abrir(rota, controle.signal);
    } catch (e) {
      if (minha !== geracao) {
        console.error(e);
        return;
      }
      pendente = null;
      aoErro(e);
      return;
    }
    if (minha !== geracao) {
      controle.abort();
      await fechar(vista);
      return;
    }
    pendente = null;
    atual = { vista, controle };
  }

  return {
    ir,
    get abrindo() {
      return pendente !== null;
    },
  };
}
