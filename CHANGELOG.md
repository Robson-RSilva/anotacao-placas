# Changelog

Formato de [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/); versões em
[SemVer](https://semver.org/lang/pt-BR/).

## [Não lançado]

## [0.18.2] - 2026-12-06

Confirmar na hora. Aprovar uma revisão, salvar uma marcação ou uma pintura levava até 30 s numa pasta
grande antes da próxima imagem aparecer.

### Corrigido

- **A próxima imagem aparece na hora.** Enquanto a pessoa trabalha numa imagem, a página já prepara a
  seguinte (escolhe o item e abre a imagem, e nas placas a máscara). Ao confirmar, ela entra na hora e a
  decisão é gravada por trás (`ui/gravador.js`): uma gravação de cada vez, com "salvando…" e "tudo
  salvo" no alto da página. Na revisão, a fila fica na memória e é relida por trás a cada atualização.
  Até aqui, cada confirmação esperava gravar o arquivo e reler a pasta inteira duas vezes: uma para
  conferir se o rótulo ainda esperava revisão e outra para escolher o próximo. Num teste com 10.640
  arquivos no Chrome, de 0,7–2 s para uns 15 ms na revisão e de 0,4–1,6 s para 10–40 ms na marcação. Por
  confirmação, o trabalho na pasta caiu de 28 listagens (22 mil itens) e umas 250 consultas para 3 ou 4
  listagens e umas 15 consultas, todas por trás.
- **A gravação por trás não perde nada em silêncio.** Se ela falhar, o aviso fica pelo menos 15 s na tela
  e o item volta para a fila. Se a página que pediu já foi fechada, o aviso vai para a barra de erros.
  Fechar a aba com gravação pendente pede confirmação. Ao abrir, a central, a página da partida e as de
  marcar, pintar e revisar esperam (até 10 s) o que a página anterior ainda grava antes de ler a pasta, e
  os .zip esperam as gravações antes de montar a cópia.
- **Conflitos continuam tratados.** A revisão confere, antes de gravar, se outra pessoa já revisou o
  rótulo — agora lendo só a partida dele, e não todas — e avisa quando a decisão não foi gravada por isso.
  Na marcação, o próximo item é refeito por trás a cada atualização (o que outras pessoas marcaram nesse
  meio-tempo conta).
- O segundo clique de um clique duplo e a tecla segurada não decidem a imagem seguinte.
- A pasta guarda as pastas já abertas: cada leitura e cada gravação descia desde a raiz (partidas →
  partida → revisoes → pontos). Uma pasta que sumiu (apagada em outro computador) é aberta de novo.
- O número da versão da revisão é calculado uma vez só (a pasta das revisões era listada duas vezes).
- O teste do gabarito, que mostra o resultado, e a edição pela página da partida continuam esperando a
  gravação, como antes.

## [0.18.1] - 2026-12-06

A página numa pasta grande. Com milhares de rótulos e revisões, a central ficava em "calculando…" e,
indo para a revisão, o "← Central" mudava o endereço sem voltar para a página.

### Corrigido

- **A troca de página nunca fica presa** (`ui/roteador.js`). Até aqui, cada troca esperava a página
  anterior terminar de abrir, e a revisão lia a fila antes de mostrar o primeiro item. Agora o clique mais
  recente sempre vale: a página que ainda abria é abandonada (os atalhos de teclado dela saem na hora) e
  fechada quando terminar.
- **O índice lê cada rótulo e revisão uma vez só.** Esses arquivos nunca mudam depois de gravados (uma
  mudança é uma versão nova, com outro nome), então as atualizações só listam as pastas e leem os nomes
  novos; um nome que sai da pasta (o item foi excluído) sai também do índice. Antes, cada atualização da
  central consultava cada arquivo de novo, duas vezes por tarefa (a fila de revisão e o placar), a cada 15 s,
  e a revisão relia tudo antes de cada item.
- A mesma leitura pedida duas vezes ao mesmo tempo divide o trabalho, e a primeira leitura abre 16
  arquivos de cada vez. Num teste com 12.620 arquivos no Chrome, as tabelas da central passaram de 14 s para
  5,6 s na primeira vez e para menos de meio segundo nas seguintes, e o "← Central" volta em 25 ms (antes,
  até 18 s).
- **Um arquivo que não abre em 10 s fica de fora** como "ainda sincronizando" (o Drive ainda trazendo, uma
  pasta de rede travada), em vez de prender a página. Uma partida cujo manifesto não abre aparece nos
  problemas da central.
- **A primeira leitura mostra o que está fazendo**: a central diz quantos arquivos da pasta já leu, e as
  páginas de marcar, pintar e revisar mostram "Lendo os arquivos da pasta: N de M…" em vez da tela vazia.
- A central não começa uma atualização por cima de outra que ainda corre, e para a conta quando a pessoa
  sai dela.
- **A conferência da câmera não para mais a página.** A medida do campo usa uma amostra de até 200
  quadros da partida (com 1.500 rótulos eram quase 4 s com a página parada; agora, menos de 1 s, com a
  mesma medida a 10 cm), e numa partida com 200 rótulos ou mais só é refeita quando a lista muda mais de 10%.
- As máscaras decodificadas ficam numa memória própria (as usadas há mais tempo saem primeiro), em vez de
  o índice inteiro se esvaziar quando passava de 4.000 arquivos.

## [0.18.0] - 2026-11-13

O detector de pontos na importação: os quadros já chegam com os pontos do modelo, para quem anota
conferir e corrigir (ADR-0017).

### Adicionado

- **A detecção na importação**: com um detector em `modelos/` da pasta da equipe (a pasta que o laboratório
  exporta a partir da 0.7.0 dele, com o `detector.onnx` e o `cartao.json`), a importação roda a rede no
  computador de quem importa — no navegador, na CPU, com o ONNX Runtime Web que vem junto com a página — e
  grava em `previsoes/pontos/` os pontos de escore 0,5 ou mais de cada quadro. Os "sem previsão" e os da
  dupla às cegas ficam do zero. Se a detecção falhar, a importação segue sem ela e diz por quê.
- **O conjunto da partida na importação** (treino, validação, teste congelado, teste externo), com a
  detecção ao lado: ligada, menos no teste, em que a recomendação é anotar do zero. A página grava a
  partida na divisão (`divisao.json`) no fim da importação.
- **"Gerar previsões" na página da partida**: os pontos do detector em uso nos quadros que ainda não têm
  rótulo (a previsão que já é desse modelo fica; a de outro é refeita), num worker que continua se a pessoa
  sair da página. No teste, pergunta antes. A ficha da partida mostra o conjunto, a detecção da importação e
  quantos quadros têm previsão.
- **A coordenação mostra o detector em uso** (e por que um modelo da pasta não dá para usar).
- A preparação da imagem e a decodificação são as do `modelo.py` do laboratório, conferidas byte a byte
  contra o OpenCV e com a rede rodando no ONNX Runtime Web, em casos gerados pelo próprio laboratório
  (`scripts/casos_do_detector.py`). O ONNX Runtime Web vem do npm pelo `scripts/onnxruntime_web.py`, com a
  integridade conferida (`web/vendor/onnxruntime-web/VERSAO.json`).

### Mudado

- **As previsões não impedem mais importar de novo**: elas são do detector e se refazem (rótulos, revisões e
  recortes continuam impedindo).
- Os itens da dupla às cegas começam do zero mesmo quando há previsão — na fila da página e no `anotacao
  prever` (pontos e placas).
- A coordenação relê a divisão antes de salvar: uma partida posta num conjunto por uma importação feita com
  a página aberta não volta para o treino.

## [0.17.0] - 2026-11-12

Os pontos do campo no meio das linhas, onde o anotador clica (ADR-0016).

### Mudado

- **O campo** (`src/anotacao/campo.py` e `web/js/nucleo/campo.js`): a regra mede as áreas até a borda de fora
  da linha; o anotador clica no meio do cruzamento (e, no gol, no meio do tubo). Com linhas de 12 cm
  (`largura_linha`), cada linha anda meia largura para dentro da área que ela fecha — a pequena área tem 5,38 m
  de fundo entre os meios das linhas, o topo da trave fica a 2,50 m. A conferência da câmera dos rótulos fica
  mais justa (menos avisos à toa, sobretudo nos closes). Com largura 0, a geometria é a da regra ao pé da
  letra, que os testes comparam com a do laboratório. Nada muda na hora de anotar.

## [0.16.0] - 2026-11-10

A câmera dos rótulos: a página calcula a câmera de cada quadro pelos pontos e confere se eles batem
entre si (ADR-0015).

### Adicionado

- **Conferência pela câmera** (`web/js/nucleo/camera.js`): a homografia do gramado dá a focal e a pose,
  um Levenberg–Marquardt refina com todos os pontos (o topo das traves junto), e a câmera refeita sem
  cada ponto diz onde ele devia estar. Avisos: um ponto longe de onde os outros dizem (atenção acima de
  5 px, conferir acima de 10 px na referência de 960 px, com mais folga para o ponto que os outros mal
  determinam), os nomes espelhados (a câmera ficaria embaixo do gramado), os nomes girados meia-volta
  (a câmera do lado oposto às cabines) e a câmera impossível.
- **A medida do campo de cada partida** pelos rótulos (comprimento e largura; as medidas internas são as
  da regra), resistente a rótulos errados. Sem quadros para medir, só valem os avisos do espelho, do
  giro e da câmera impossível.
- **Na página da partida**: o resumo da câmera (quadros para conferir, com atenção, a medida do campo),
  filtros pela conferência, o selo "câmera: conferir/atenção" nas miniaturas e, no visor, o diagnóstico,
  onde fica a câmera e, com `C` ("campo da câmera"), as linhas do campo vistas por ela por cima da
  imagem, com a seta do ponto acusado até onde os outros o põem.
- **Na página de marcar e na revisão dos pontos**: uma linha embaixo dos pontos, com 5 ou mais, que
  avisa na hora (não impede salvar).

## [0.15.0] - 2026-11-07

### Adicionado

- **Ajudante de cruzamento** nos pontos (`X`, ou o botão "Cruzamento"), também ao corrigir na
  revisão e ao editar pela página da partida: para o ponto coberto por um jogador, a trave ou um
  grafismo, dois cliques em cada uma das duas linhas retas que se cruzam nele, e a página marca o
  ponto onde as retas se encontram. A reta tracejada segue o mouse (na imagem e na lupa), para
  alinhar com o meio da linha pintada, e um círculo mostra onde o ponto vai ficar antes do último
  clique. Com o ponto escolhido antes no mapa, ele vai direto para lá; senão, fica o "?" esperando o
  nome. Backspace desfaz o último clique, Esc cancela; linhas quase paralelas (menos de 3°) não
  servem, um ângulo pequeno (menos de 10°) pede para conferir na lupa, e um cruzamento fora da
  imagem não se marca. O Ctrl (mouse lento) vale nos cliques do cruzamento.

### Mudado

- "Como marcar" diz quando marcar um ponto coberto: no cruzamento de duas retas que aparecem, sim
  (com o cruzamento); a marca do pênalti ou do centro coberta, ou um ponto numa curva com um vão
  grande, não.

## [0.14.1] - 2026-11-07

### Mudado

- Na lupa dos pontos, a mira fica preta em cima do que é claro e branca no resto, pixel a pixel. Antes,
  sempre branca, ela sumia em cima das linhas do campo — justamente onde ficam os pontos. Os braços
  passaram a ter 2 px, centrados no ponto (antes, 1 px borrado entre dois pixels).

## [0.14.0] - 2026-11-06

A página de cada partida, para ver, editar e excluir; e o mouse lento com Ctrl (ADR-0014).

### Adicionado

- **A página da partida**, aberta pelo nome da partida na central (`#/partida?id=<partida>`): a ficha
  do jogo, do vídeo e da importação; as miniaturas dos quadros e dos recortes das placas, com a
  anotação por cima e a situação de cada um, e filtros; um visor com zoom e lupa, com cada versão de
  cada rótulo (e as revisões dela), a previsão do modelo ou só a imagem; a lista de arquivos, para ver
  os JSON e baixar; baixar a partida em .zip.
- **Editar** pelo visor: abre o item na página de marcar ou de pintar, a partir da versão que estava
  na tela, e volta ao salvar. Com um rótulo aprovado (ou de outra pessoa) no item, a versão salva é a
  correção dele e vale como revisão; senão, é um rótulo da pessoa, que vai para a revisão.
- **Excluir** um quadro, vários (marcando na grade), um recorte, um lote de recortes ou a partida
  inteira (só com o nome dela escrito), depois de mostrar o que vai junto: o quadro leva os rótulos,
  as revisões, a previsão e os recortes das placas tirados dele. Nada se exclui enquanto a partida está
  sendo importada.
- **Mouse lento**: marcando pontos ou pintando (também corrigindo na revisão), `Ctrl` apertado faz a
  mira andar 1/4 do que o mouse anda; a página esconde o cursor e desenha a mira, que é onde o clique
  vale.

### Mudado

- **A regra do aprovado** (páginas e `unificar`): uma correção do próprio aprovado o substitui, e de
  correção em correção vale a mais recente. Na revisão às cegas o rótulo corrigido nunca está aprovado,
  então nada muda nos dados de antes.
- A caixa de confirmar das páginas aceita o texto dos botões (a de excluir diz "Excluir").

## [0.13.0] - 2026-11-06

Vinhetas e grafismos animados não enchem mais o sorteio de quadros quase iguais.

### Corrigido

- Numa vinheta de replay ou num grafismo animado, cada passo da animação parecia um corte (a 15 q/s
  num vídeo a 60 q/s, um "corte" a cada 4 quadros): o trecho virava dezenas de tomadas de 4 quadros,
  o sorteio aceitava o quadro do meio de cada uma, e elas ainda formavam grupos próprios, com cota.
  Numa partida real de 14 min, 53 dos 100 quadros saíram de 4 s de vinhetas. Agora cortes a menos de
  1 s um do outro viram uma transição, com corte só nas pontas (vão em `transicoes` no
  `tomadas.json`, e o manifesto conta as `rajadas`), e tomada com menos de 1 s não entra no sorteio
  (`sorteio_tomada_min_s`). Com os cortes daquela partida: 51 tomadas, 79 quadros de 51 tomadas,
  nenhum a menos de 1,2 s do seguinte (antes, metade ficava a menos de 0,3 s).
- Só as tomadas que podem dar quadro formam os grupos de aparência: as de transição e as de fora dos
  trechos lidos tomavam grupos para si.

### Adicionado

- Uma partida que ninguém começou a usar (sem rótulos, revisões, recortes nem previsões) pode ser
  importada de novo: a página avisa que a partida já existe e oferece apagar a importação anterior e
  refazer tudo. Com qualquer trabalho na partida, continua recusando.

### Mudado

- O resumo da importação diz quanto tempo ela levou com todas as letras ("A importação levou 15 min
  41 s"), conta só as tomadas que podiam dar quadro, diz quantas rajadas ficaram de fora e explica
  quando saem menos quadros que os pedidos (no máximo 1 por tomada, 2 nas de 6 s ou mais). A mesma
  regra aparece ao lado de "Quadros a sortear".

## [0.12.0] - 2026-10-31

O lote de ouro das imagens reais sai de um botão da página, sem comando.

### Adicionado

- **Gerar lote de ouro (.zip)**, no cartão do gabarito da central: monta o lote de ouro com as imagens
  aprovadas que ainda não foram para nenhum lote — os mesmos itens do `anotacao ouro` —, guarda em
  `conjuntos/ouro-reais-<n>.zip` com o registro e baixa o .zip; diz quantos itens entraram, de cada
  tarefa, e quantos ficaram de fora (esperando revisão, descartados…). Sem nada novo, avisa e não
  grava nada.

### Mudado

- Os ids de uma rodada continuam também dos que já estão no gabarito da pasta, e não só dos do
  registro: com o registro perdido, as imagens podem virar itens de novo, mas os ids nunca colidem.
- Um `ouro-reais-<n>.zip` que sobrou de uma gravação interrompida (sem a rodada no registro) é trocado,
  em vez de travar as rodadas seguintes; um item que não passasse na validação fica de fora em vez de
  parar a rodada.

## [0.11.0] - 2026-10-31

Lotes de ouro tirados das imagens reais: o que a equipe anota e aprova vira gabarito (ADR-0013).

### Adicionado

- `anotacao ouro --pasta P` monta um lote de ouro (`conjuntos/ouro-reais-<n>.zip`) com os itens
  aprovados na revisão que ainda não foram para nenhum lote: nos pontos, os pontos do rótulo aprovado
  (os rentes à borda, opcionais); nas placas, a máscara aprovada, com cada pedaço pintado como uma
  coisa na frente da placa, ou "descartar" quando o recorte foi descartado como fora do lugar. Um em
  cada três itens vai para o treino (`PR<n>-treino`, `PLR<n>-treino`) e os outros para os escondidos
  (`PR<n>-controle`, `PLR<n>-controle`). Cada rodada leva só o que é novo, com ids que nunca se
  repetem (g5xxx nos pontos, g6xxx nas placas); o registro fica em `conjuntos/ouro-reais.json`.
- Itens do gabarito com `fora_de`: quem anotou, revisou ou corrigiu a imagem de origem não recebe o
  item, nem no teste nem escondido, e não fica "em teste" por causa dele. A central e a página do
  gabarito dizem quando o gabarito da pasta não vale para a pessoa.

## [0.10.0] - 2026-10-30

A pintura passa a ser no recorte de cada placa: a página recebe a placa pronta, endireitada, e só se
pinta o que está na frente dela (ADR-0012).

### Mudado

- A tarefa "Pessoas em campo" vira **"Oclusão nas placas"** (`#/placas`, `#/revisao-placas`). Cada
  item é o recorte de uma placa num quadro — o retângulo da placa com um pouco em volta, escurecido —
  e pinta-se, só dentro do contorno dela (o pincel e o laço não pintam fora), tudo o que a esconde de
  quem assiste: gente, bola, trave e travessão, outra placa mais perto, câmera, bandeira, o grafismo da
  emissora. Não se pintam o anúncio, sombra, reflexo nem a rede. O contorno é considerado certo e não
  se ajusta: se não está na placa, o recorte se descarta ("o recorte não está na placa"). Os endereços
  da 0.8 e da 0.9 (`#/jogadores`, `#/pessoas` e as revisões) levam às páginas novas.
- Formatos novos: `recortes.lote/1` (os recortes de uma partida, em `partidas/<partida>/recortes/`,
  com as imagens ao lado; id `<quadro>_<placa>`), `rotulo.placas/1`, `revisao.placas/1` (motivos
  `faltou_pintar`, `contorno_impreciso`, `pintou_o_que_nao_cobre`, `descarte_errado` e `outro`) e
  `gabarito.placas/1` (o recorte, a região e a resposta: `pintar`, com a máscara verdadeira, ou
  `descartar`). Motivos de descarte das placas: `placa_fora_do_lugar`, `transicao`, `borrao` e
  `outro`. Manual `placas-0.1` e revisão `revisao-0.4`.
- O gabarito das placas compara só dentro da região da placa; o item para descartar dá certo só
  descartado como "o recorte não está na placa". A liberação nas placas pede **pelo menos 12 itens**
  (o lote de treino inteiro) além de 4 certos dos últimos 5: só com os 4 de 5, quem começa era
  liberado com 5 itens, quase sempre antes de ver a trave, o grafismo e o recorte fora do lugar.
- `anotacao unificar`: `placas.parquet` (um recorte por linha, com a região, os cantos da placa no
  recorte e no quadro, os pixels pintados e a cobertura) no lugar de `pessoas.parquet`; manifesto
  `conjuntos/5` (com `sem_nada_na_frente`). `anotacao prever --tarefa pontos|placas` (a pré-pintura
  das placas sai no recorte, só dentro da região). `anotacao validar` confere os lotes de recortes, as
  imagens e que nenhuma máscara pinta fora da região.
- Lotes de ouro novos, em ids novos: PL1-treino (g4001–g4012) e PL2-variado (g4101–g4116), com gente,
  trave e grafismo na frente das placas, placas sem nada na frente e recortes fora do lugar; o índice
  `indice-placas.csv` diz o que é cada coisa na máscara. `scripts/conferir_regras.py` ganha os perfis
  de quem pinta só as pessoas e de quem nunca descarta, e a chance de liberação ao fim do treino.

### Adicionado

- `anotacao recortes LOTE.json --pasta P` traz um lote de recortes para a partida (confere as imagens,
  recusa recorte repetido, nunca sobrescreve); o .zip da página também traz `recortes/`.
- `scripts/lotes_de_ouro.py --demonstracao`: uma partida sintética com 21 recortes do simulador (3
  fora do lugar), para experimentar a página das placas numa pasta de teste.
- A região da placa em pixels (`nucleo/regiao.js` e `mascara.rasterizar`) com a mesma conta nas
  páginas e no Python, conferida com os mesmos polígonos.

### Removido

- A tarefa "Pessoas em campo" da 0.9, os formatos `rotulo.pessoas/1`, `revisao.pessoas/1` e
  `gabarito.pessoas/1` e os lotes PE1-treino e PE2-variado. Os arquivos da 0.9 ficam na pasta, mas não
  entram em nada: pintavam as pessoas no quadro inteiro.

### Corrigido

- No resultado do teste, a legenda das cores (certo, faltou, a mais) só aparece na vista do resultado,
  não na da resposta nem na da própria pintura.
- Na página do gabarito, quem ainda não fez nenhum item do teste vê “nenhum item feito ainda”, e não
  “0 feito(s), 0 certo(s) nos últimos 0”.

## [0.9.0] - 2026-10-30

A pintura passa a ser de todas as pessoas em campo — quem pode ficar na frente de uma placa —, e o
placar mede o tempo direito (ADR-0011).

### Mudado

- A tarefa "Jogadores" vira **"Pessoas em campo"** (`#/pessoas`, `#/revisao-pessoas`): pinta-se toda
  pessoa no gramado e em volta dele, até as placas — jogadores e goleiros, árbitros e assistentes,
  gandulas, fotógrafos e cinegrafistas, comissão técnica e reservas, seguranças, maqueiros. A torcida
  e as sombras não se pintam. Os endereços da 0.8 (`#/jogadores`, `#/revisao-jogadores`) levam às
  páginas novas.
- Formatos novos: `rotulo.pessoas/1`, `revisao.pessoas/1` (motivos `faltou_pessoa`,
  `contorno_impreciso`, `pintou_o_que_nao_e_pessoa`, `descarte_errado` e `outro`) e
  `gabarito.pessoas/1` (a máscara verdadeira com as pessoas de 1 a N, sem "outras pessoas"); as
  pastas `rotulos/pessoas`, `revisoes/pessoas` e `previsoes/pessoas`; o Manual `pessoas-0.1` e o da
  revisão `revisao-0.3`.
- O gabarito da pintura: cada pessoa pintada em pelo menos metade da área (as menores que 30 px, ref.
  960, não contam) e a sobreposição (IoU) de 80%; sai a regra de "outra pessoa pintada". O motivo do
  erro diz se pintou a mais (a torcida, uma sombra, um contorno largo) ou se ficou parte das pessoas
  sem pintar. Uma imagem sem ninguém dá certo sem nada pintado.
- O placar: o **tempo por imagem** passa a ser a mediana do tempo ativo só dos rótulos da própria
  pessoa — sem os descartes, que levam segundos, e sem as correções que ela fez revisando, que
  entravam como se fossem anotação e são trabalho de revisão. Entra o **tempo por revisão** (a
  mediana das revisões feitas). Os dois aparecem com a unidade ("42 s", "1 min 5 s"), no lugar de
  "0:42", que se lia como horas e minutos; o cabeçalho explica a conta. As correções feitas revisando
  também deixam de contar como rótulos de quem revisou.
- `anotacao unificar`: `pessoas.parquet` no lugar de `jogadores.parquet`, manifesto `conjuntos/4`
  (com `sem_pessoas`). `anotacao prever --tarefa pontos|pessoas`.
- Lotes de ouro novos da pintura, em ids novos: PE1-treino (g3001–g3012) e PE2-variado
  (g3101–g3116). Cada um tem itens com o árbitro e quem trabalha em volta do campo, um item só com um
  gandula ou fotógrafo (que se pinta) e um só com a torcida (nada se pinta). O índice
  `indice-pessoas.csv` diz quem é quem em cada máscara, e `scripts/conferir_regras.py` ganha o perfil
  de quem pinta só os jogadores (a regra da 0.8), que reprova.

### Removido

- A tarefa "Jogadores" da 0.8, os formatos `rotulo.jogadores/1`, `revisao.jogadores/1` e
  `gabarito.jogadores/1` e os lotes J1-treino e J2-variado. Os arquivos da 0.8 ficam na pasta, mas não
  entram em nada (placar, filas, `unificar`, .zip): foram pintados sem quem não joga.

### Corrigido

- O teste de ponta a ponta de dois computadores esperava a gravação do registro do computador
  terminar antes de recarregar a página (recarregar no meio deixava o temporário `.crswap` do
  navegador na pasta).

## [0.8.0] - 2026-10-30

Marcar e pintar direto na imagem: sai o molde do campo que se esticava e arrastava (a câmera do
quadro) e sai a oclusão nas placas; entram os pontos do campo, clicados um a um com o mapa do campo,
e a pintura de todos os jogadores da imagem. Mais: descartar imagem, a página do gabarito e a revisão
com passo a passo (ADR-0010).

### Adicionado

- Página "Pontos do campo" (`#/pontos`): a imagem sem nada por cima e, ao lado, o mapa do campo com
  os 39 pontos que se marcam. Escolher o ponto no mapa e clicar na imagem (ou o contrário), arrastar
  para ajustar, botão direito (ou `Delete`) para apagar, desfazer e refazer, zoom pela roda do mouse
  com a lupa do pixel, girar o mapa de 90 em 90 graus (`R`) e os nomes na imagem (`L`). A mesma
  marcação vista do outro lado do campo (girada 180°) vale.
- Página "Jogadores" (`#/jogadores`): pintar todos os jogadores da imagem, goleiros inclusive (não
  árbitros, gandulas, fotógrafos, comissão técnica, torcida nem a sombra), com pincel, laço (à mão ou
  clique a clique) e borracha; a máscara (1 onde há jogador) vai num PNG ao lado do rótulo.
- Descartar imagem (`D`) nas duas tarefas, com o motivo: transição, borrão, grafismo da emissora ou
  outro (com comentário). O descarte vai para a revisão como qualquer rótulo. Imagem sem nenhum
  ponto, ou sem jogador, é salva vazia (a página confirma) e entra no treino.
- Revisão às cegas de cada tarefa (`#/revisao-pontos`, `#/revisao-jogadores`), com o passo a passo
  "Como revisar", a correção ali mesmo e "Descartar em vez disso".
- Página do gabarito (`#/gabarito`): como funciona o teste, o andamento de cada tarefa com "Fazer o
  teste", os seus resultados item a item (com o motivo de cada erro e "Ver": a sua resposta e a
  certa) e os lotes de ouro da pasta, com "Importar lote de ouro (.zip)". A central troca "Marcar
  pontos" e "Pintar jogadores" por "Fazer o teste" enquanto a pessoa não foi liberada.
- No teste, o resultado na hora: nos pontos, cada ponto no lugar, perto, errado ou que faltou, na
  imagem e no mapa; nos jogadores, o que acertou, o que faltou e o que pintou a mais. "Ver a resposta"
  (`V`) e "Próximo" (`N`).
- Formatos `rotulo.pontos/1`, `revisao.pontos/1`, `gabarito.pontos/1`, `previsao.pontos/1`,
  `rotulo.jogadores/1`, `revisao.jogadores/1` e `gabarito.jogadores/1` (a máscara verdadeira com um
  número por pessoa: os jogadores de 1 a N, as outras pessoas de 255 para baixo).
- Lotes de ouro novos, em `scripts/lotes_de_ouro.py`: P1-treino (g1001–g1030), P2-variado
  (g1101–g1140) e P3-noite (g1201–g1220) nos pontos; J1-treino (g2001–g2012) e J2-variado
  (g2101–g2116) nos jogadores. A resposta sai do renderizador do laboratório (os pontos onde ele os
  desenhou; cada pessoa à vista, separada das outras), e as regras foram conferidas com anotadores
  simulados nesses lotes — `scripts/conferir_regras.py` refaz a conferência com as contas da própria
  página.
- `anotacao unificar`: `pontos.parquet`, `pontos_lista.parquet` (um ponto por linha) e
  `jogadores.parquet`, com o manifesto `conjuntos/3` e os descartes por motivo.
  `anotacao prever --tarefa pontos|jogadores`.

### Mudado

- Os campos de número (quadros a sortear, na importação) viram campos de texto conferidos ao
  processar: no Chrome, um clique perto da borda do campo (nas setinhas) ou a roda do mouse por cima
  mudavam o número sem querer.
- O gabarito, por tarefa. Pontos: um item dá certo sem ponto errado (a mais de 8 px ou com o nome
  trocado), com 80% dos pontos que aparecem marcados e o erro mediano até 2 px (ref. 960); libera com
  8 certos dos últimos 10. Jogadores: com 1 px de tolerância na borda, cada jogador pintado pelo menos
  na metade, ninguém que não é jogador pintado e a sobreposição (IoU) de 80%; libera com 4 dos
  últimos 5. Os itens escondidos continuam a cada 15 rótulos, e quem cai volta para o teste.
- O placar tem uma aba por tarefa, com os descartes, a concordância dos quadros em dupla (a distância
  mediana dos pontos; a sobreposição das máscaras) e os acertos no gabarito.
- O manifesto da partida não leva mais o pacote do estádio (`pacote` fica opcional e é ignorado): as
  partidas importadas antes continuam valendo.
- `tests/fixtures/campo_laboratorio.json` (era `camera_laboratorio.json`) guarda só o campo do
  laboratório, que é o que a ferramenta ainda copia.

### Removido

- O molde do campo arrastável, a câmera do quadro, as medidas do campo, o campo genérico e os
  pacotes de estádio; a oclusão nas placas e a revisão dela; "Criar pasta de exemplo" na central; os
  formatos `rotulo`, `revisao` e `gabarito` `.camera` e `.oclusao`, `pacote.estadio/1` e
  `previsao.camera/1`; `scripts/gabarito_do_laboratorio.py`.
- Os rótulos, as revisões e os itens do gabarito das versões até a 0.7 ficam na pasta, mas não entram
  em nada: nem no placar, nem no `unificar`, nem nos .zip (um .zip com um item antigo do gabarito é
  recusado com o motivo).

## [0.7.0] - 2026-10-24

A segunda tarefa do Manual: pintar o que cobre as placas — com revisão cruzada, gabarito próprio,
lotes de ouro de máscaras e o conjunto da oclusão no `unificar` (ADR-0009).

### Adicionado

- Página "Oclusão nas placas" (`#/oclusao`): os quadros com a câmera aprovada, com o contorno das
  placas desenhado pela câmera, para pintar o que está na frente — pessoa, bola, rede, grafismo,
  objeto e, nas faixas, "não é placa". Pincel e laço (à mão, fechando ao soltar, ou clique a
  clique), só dentro das placas; desfazer e refazer; "Ir às placas"; esconder a pintura, os contornos
  ou mostrar as linhas do campo. A pintura aparece listrada, para se ver mesmo em cima de uma camisa
  da cor da classe. Placa mais baixa que 10 px (ref. 960) fica de fora; "Câmera errada" quando o
  contorno não fecha.
- Faixas de placas no campo genérico: distância da linha, altura, comprimento e vão no meio, as
  laterais juntas e os fundos juntos, ajustados no primeiro quadro da partida e herdados pelos
  seguintes. Com um pacote que tem as placas do levantamento, valem as placas do pacote.
- Revisão da oclusão (`#/revisao-oclusao`), às cegas: aprovar, corrigir (a pintura e as faixas) ou
  devolver com motivo, com "Ir às placas" (`Z`) e `H` para ver a imagem sem a pintura. O devolvido
  volta com a pintura anterior.
- `rotulo.oclusao/1` com a máscara PNG (8 bits, paleta, uma classe por pixel) ao lado, de mesmo nome,
  e o que ela diz de cada placa; `revisao.oclusao/1`; `gabarito.oclusao/1` com as placas exatas e a
  máscara verdadeira. Pré-pintura de um modelo em `previsoes/oclusao/<quadro>.png`, por
  `anotacao prever --tarefa oclusao`.
- Gabarito da oclusão com liberação própria (mediana dos últimos 5 até 5% de cada placa diferente da
  resposta, com 1 px de tolerância na borda), resultado e resposta na hora no treino, e um item
  escondido a cada 15 pinturas.
- Lotes de ouro L5 (oclusão de dia, 20 itens, g0401–g0420) e L6 (à noite, 10 itens, g0501–g0510),
  com a verdade tirada do renderizador do laboratório, em `scripts/lotes_de_ouro.py`.
- Placar da oclusão (botões "Câmera" e "Oclusão") e a coluna "Oclusão" nas partidas: pinturas
  aprovadas dos quadros com a câmera aprovada, e quantos voltaram com "câmera errada".
- `anotacao unificar`: `oclusao.parquet` (um quadro por linha, com a máscara) e
  `oclusao_placas.parquet` (uma placa por linha, com o retângulo para recortar); o manifesto passa a
  `conjuntos/2`, com a seção `oclusao`. `anotacao validar` confere as máscaras e as contas de cada
  pintura; `anotacao gabarito` importa os itens da oclusão com a máscara.

### Corrigido

- Uma leitura da pasta que terminava depois de a pessoa trocar de página mexia na página seguinte (e
  podia mostrar um erro nela): cada página fica agora no seu próprio invólucro.

## [0.6.0] - 2026-10-24

Lotes de ouro prontos e um gabarito que mede o que se faz hoje no campo genérico: esticar o molde
e ajustar a câmera (ADR-0008).

### Adicionado

- `scripts/lotes_de_ouro.py`: os lotes de ouro do gabarito, gerados com o simulador do laboratório
  e prontos para "Trazer arquivos de um .zip" — L1 (treino e liberação, 30 itens), L2 (medidas do
  campo, 20), L3 (controle de dia, 60) e L4 (controle à noite, 30), com faixas de id separadas, um
  filtro de quadro justo e a câmera de cada item conferida pelo modelo do `anotacao`. Sementes
  fixas: o mesmo comando dá os mesmos lotes.
- `campo` no item do gabarito (opcional): as medidas verdadeiras do campo quando não são as do
  pacote. O item abre no molde do pacote (o campo genérico) e só fecha com as medidas certas.

### Corrigido

- Sem placas no molde (o campo genérico), o gabarito e a concordância dos rótulos cegos comparavam
  as marcações de mesmo nome e davam como erro grande a câmera do lado espelhado, que desenha o mesmo
  campo. Agora vale a menor distância entre a câmera e a espelhada dela. Com o pacote de um estádio,
  o lado espelhado continua sendo erro.

## [0.5.0] - 2026-10-24

Cada pessoa no seu computador: quem anota e quem revisa trabalham em computadores diferentes, ligados
pela pasta sincronizada (ou por .zip). Sai o download do YouTube.

### Removido

- `anotacao baixar`, o extra `baixar` e o "Vídeo do YouTube" da importação (ADR-0007 revogada): os
  vídeos voltam a ser importados do computador, como na 0.3.0, com os trechos escolhidos na página.

### Adicionado

- As páginas paradas sem nada a fazer — a revisão sem rótulos, a câmera sem quadros, a central —
  conferem a pasta a cada 15 segundos e quando a pessoa volta para a aba, e mostram o que chegou de
  outro computador sem recarregar. Uma pasta que ainda está sincronizando vira pasta de trabalho
  sozinha quando os arquivos chegam.
- Aviso quando o código digitado já é usado em outro computador (`pessoas/<código>/<navegador>.json`,
  um arquivo por computador): duas pessoas com o mesmo código gravariam os mesmos arquivos e uma não
  revisaria a outra. A mesma pessoa em dois computadores confirma uma vez ("Sou eu, em outro
  computador"). O `anotacao validar` confere esses registros.
- "Trazer a cópia de um .zip" com o armazenamento ainda vazio: quem recebe a pasta de outra pessoa
  começa direto por ela, sem conflitos com uma pasta recém-criada.
- Testes de ponta a ponta com duas pessoas em dois navegadores separados: pela pasta sincronizada (o
  rótulo vai, a devolução volta, o placar fica igual) e por .zip.
- No CI, cada teste do Python que falha vira uma anotação do trabalho.

## [0.4.0] - 2026-10-24

Vídeos do YouTube: baixar o jogo inteiro ou só os trechos que interessam, e importar na página
(ADR-0007).

### Adicionado

- `anotacao baixar LINK [--trechos ...]` (extra `baixar`: yt-dlp, Deno e ffmpeg pelo pip). Baixa só a
  imagem, em MP4 com H.264 até 1080p; com trechos, baixa só eles (cada um do quadro-chave antes do
  início até o fim, sem recodificar) e junta num arquivo só, em ordem. O arquivo guarda a origem no
  comentário do MP4. Opções `--pasta`, `--altura-max` e `--cookies-do-navegador` (quando o YouTube
  pede para confirmar que não é um robô).
- Importar partida → Vídeo do YouTube: a página monta o comando a partir do link e dos trechos, para
  copiar.
- A importação lê a origem do arquivo baixado e registra no manifesto (`origem`, `origem_url`,
  `origem_trechos`); num arquivo que já veio só com uns trechos, outros trechos são recusados antes de
  ler o vídeo, e os mesmos não são aplicados de novo.
- O mesmo leitor de trechos no Python e na página, testado com os mesmos casos.

## [0.3.0] - 2026-10-23

Anotar sem cadastrar equipe nem levantar o estádio antes (ADR-0006), e importar só os trechos do
vídeo que interessam.

### Adicionado

- Campo genérico (`generico/pacote-1.0`): 105 × 68 m, sem placas, com posições típicas de câmera. É o
  molde padrão da importação; a página grava o pacote ao criar a pasta, e a página e o Python o têm
  embutido para pastas mais antigas.
- Medidas do campo na página da câmera: o comprimento e a largura do molde se ajustam em cada quadro
  (as marcações continuam na medida da regra), o que está travado continua no lugar e "Desfazer"
  volta as medidas. O rótulo grava as medidas usadas (`campo`), os próximos quadros da partida abrem
  com as últimas medidas usadas nela, e a revisão e a correção usam as do rótulo.
- Trechos do vídeo na importação (`0:05:00-0:50:00, 1:05:00-1:50:00`; também `a` e `até` entre o
  início e o fim): só eles são decodificados e sorteados, o começo e o fim de cada um viram cortes, e
  o manifesto registra os trechos e quantos quadros caíram neles. Trecho ilegível ou fora do vídeo
  avisa antes de ler o vídeo.
- `unificar`: colunas `campo_comprimento` e `campo_largura`; rótulo cujo pacote não dá para ler fica
  pendente e o pacote aparece nos problemas, em vez de parar tudo.
- Concordância da dupla e acerto no gabarito comparam o que cada rótulo desenha, com as medidas do
  campo que ele usou (no campo genérico, sem placas, pelas marcações).
- ADR-0006.

### Mudado

- Quem anota digita o próprio código no alto da página central (2 a 10 letras e números, começando
  por letra), em vez de escolher numa lista da equipe. `equipe.json` só dá nomes aos códigos.
- Filas abertas: a importação não distribui mais os quadros. Quem chega pega o próximo, cada código
  começando num ponto próprio da fila; um quadro sai da fila com um rótulo, ou com duas pessoas nos
  quadros em dupla às cegas. Filas da 0.2 com quadros atribuídos continuam como foram atribuídas.
- Revisão aberta: qualquer pessoa menos o autor revisa, cada rótulo uma vez. Nos quadros em dupla, a
  revisão só abre depois que as duas pessoas anotaram.
- Importação: o estádio é só um nome (entra no ID da partida); o pacote de um estádio levantado,
  quando a pasta tem algum, aparece como outro molde. Sem gabarito na pasta, todo mundo anota direto
  ("Pode anotar").
- Coordenação é opcional: nomes, link do Manual, divisão, gabarito e pacotes de estádio.

## [0.2.1] - 2026-10-23

Correções de uma revisão independente do código e de testes com vídeos maiores.

### Corrigido

- Câmera e revisão: depois de salvar, se o próximo quadro não abria (imagem ainda sincronizando), o
  editor anterior ficava na tela e salvar de novo gravava a câmera do quadro anterior no próximo — ou
  aprovava um rótulo que ninguém viu. Agora nada fica salvável até o próximo abrir inteiro.
- O rótulo e a revisão saem em nome de quem abriu o item; se a pessoa escolhida muda em outra aba, a
  página recarrega a fila certa em vez de gravar no nome errado.
- Uma partida incompleta (a fila ainda sincronizando) ou com arquivo inválido não trava mais as filas,
  o placar e a importação dos outros: fica de fora e aparece na lista de partidas com o motivo. O
  `anotacao unificar` também a deixa de fora e avisa, e o `anotacao validar` a lista em vez de parar
  com erro.
- Arquivo vazio (escrita interrompida, ou que o Drive ainda está sincronizando) conta como ausente: não
  bloqueia mais reimportar a partida e pode ser regravado.
- Dupla às cegas: quem também anota o quadro não é sorteado para revisar o rótulo do outro (só quando
  não há mais ninguém, e depois de fazer o próprio), e o revisor sorteado não muda quando o outro
  termina; uma correção feita na revisão não tira o quadro da fila da pessoa, nem esconde o rótulo
  dela da revisão, e a concordância compara só os rótulos cegos.
- Revisão: se o rótulo sai da fila enquanto está aberto (outra pessoa revisou), a página passa para o
  próximo em vez de falhar a cada tentativa.
- Os itens escondidos do gabarito contam a partir da liberação: rótulos reais de antes de importar o
  gabarito não viram uma rajada de itens escondidos.
- Importação: o MP4 que marca como quadro-chave um quadro que não é (quadros I de H.264 que não são
  IDR, comuns em gravações de TV) era recusado pelo navegador e a importação parava; agora a leitura
  começa no primeiro quadro-chave aceito e a extração volta até um começo aceito. Quadros que não deu
  para decodificar nunca são sorteados, e um vídeo que não começa num quadro-chave é aceito.
- Importação: vídeo cortado (cópia ou download interrompido) é lido até onde vai, em vez de falhar no
  fim; MP4 fragmentado com o som antes do vídeo sem endereço base agora acha os quadros certos.
- Importação: duas pessoas não importam a mesma partida ao mesmo tempo — uma marca `importando.json`
  na pasta da partida, renovada a cada minuto, segura a segunda (e deixa de valer 10 minutos depois
  de uma importação que parou); antes de gravar, confere de novo se a partida já existe, e nunca
  troca as imagens de uma partida que já existe.
- Trazer um .zip mostra os conflitos: um arquivo com o mesmo nome e outro conteúdo (a mesma pessoa
  anotando o quadro em dois computadores) era contado como "já existia" sem aviso.

### Adicionado

- Tempo que falta na importação, pelo ritmo até ali.
- Testes: vídeo com quadros marcados como chave sem ser, CSP ligada no navegador, MP4 cortado e
  fragmentado com som, filas com partidas incompletas, dupla às cegas e gabarito depois de rótulos
  reais.

## [0.2.0] - 2026-10-23

Tudo roda no navegador de cada pessoa, publicado no GitHub Pages: ninguém precisa instalar nada para
anotar (ADR-0005).

### Adicionado

- Aplicativo de uma página (central, câmera, revisão, importar e coordenação) em `web/`, publicado
  pelo CI no GitHub Pages; funciona sem internet depois da primeira visita.
- Pasta de trabalho escolhida no computador (File System Access API, Chrome e Edge), lembrada entre
  visitas, ou guardada no próprio navegador, com entrada e saída por .zip.
- Importação de partida no navegador: leitor de MP4/MOV (comum e fragmentado; H.264, H.265, VP9 e
  AV1), decodificação com WebCodecs num worker, SHA-256 por partes, os mesmos descritores, cortes,
  agrupamento e sorteio da 0.1, e extração dos quadros sorteados em JPEG.
- Página de coordenação: equipe, projeto (link do Manual), pacotes de estádio, gabarito e divisão por
  partida.
- `projeto.json` (formato `projeto/1`, opcional): nome e link do Manual mostrados nas páginas.
- `anotacao prever`: grava as previsões do modelo para os quadros sorteados (antes era na importação).
- Validação no navegador pelos mesmos JSON Schemas do Python, mais as regras entre campos.
- Testes: lógica das páginas no Node (filas, gabarito, placar, formatos, pasta, .zip, leitor de MP4
  comparado com o ffprobe, descritores e cortes comparados com a 0.1) e ponta a ponta no navegador
  (importar, anotar, revisar e unificar em Python o que a página gravou).

### Mudado

- O Python fica para quem coordena e treina: `exemplo`, `gabarito`, `prever`, `validar`, `unificar`
  e `esquemas`. Os esquemas passam para `web/esquemas/` (`scripts/gerar_arquivos_web.py`).
- A data e a hora da partida guardam o fuso local (antes iam em UTC e uma partida à noite podia ganhar
  o dia seguinte no ID).
- O placar é calculado em cada navegador e não grava mais `metricas/placar.json` (um arquivo escrito
  por várias máquinas dava conflito no Drive).
- O gabarito escondido conta a partir da liberação de verdade, não dos 10 primeiros itens.
- Rótulo ou revisão cujo conteúdo não bate com o nome do arquivo conta como inválido.
- O gabarito só aceita imagens JPEG.
- O revisor de cada rótulo é sorteado pelo SHA-256 do nome do arquivo (antes SHA-1): rótulos da 0.1
  ainda sem revisão podem mudar de revisor.

### Removido

- O servidor local (`anotacao abrir`, FastAPI) e a importação pela linha de comando
  (`anotacao importar`): a importação é feita nas páginas.
- A detecção de replays pela vinheta da emissora (replays são conferidos na solução assistida).

## [0.1.0] - 2026-10-23

### Adicionado

- Servidor local (só 127.0.0.1) e linha de comando `anotacao` (`exemplo`, `abrir`, `importar`,
  `gabarito`, `validar`, `unificar`, `esquemas`).
- Página central: escolha de quem anota, importação de partida com progresso, partidas, placar e
  unificar.
- Pré-processamento local: hash, PTS, cortes e replays (regras do laboratório), agrupamento das
  tomadas, sorteio de 1 ou 2 quadros por tomada, dupla às cegas (~10%), quadros sem previsão (~10%) e
  distribuição na equipe.
- Página de câmera do quadro: molde do campo arrastável com ajuste da câmera no navegador, pontos e
  linhas travados, virar o lado, placas com o nome, situações e tempo ativo.
- Revisão cruzada às cegas: aprovar, corrigir (versão nova do revisor) ou devolver com motivo.
- Gabarito: treino com resultado na hora, liberação (mediana ≤ 2 px nos últimos 10) e itens escondidos
  na fila.
- Placar com cache local; unificar em Parquet com manifesto e divisão por partida.
- Formatos versionados com JSON Schemas; modelo de câmera e molde testados contra o laboratório em
  Python e em JavaScript; teste de ponta a ponta no navegador.
