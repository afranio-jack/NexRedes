// Detecção pura de caminho/loop entre switches a partir dos vínculos das
// portas. Este módulo não importa storage, API nem React: pode ser testado
// diretamente no Node e é usado pelo seletor de vínculos para avisar quando
// uma conexão entre switches fecharia um loop de rede.
//
// Lê os dois formatos de vínculo persistidos, como racks.js:
//   atual:  { tipoDestino, idDestino, portaDestino, lado }
//   legado: { equipamentoId, portaId }
// O vínculo é espelhado nas duas portas, então o mesmo cabo aparece duas
// vezes: as arestas são deduplicadas pelo par ordenado de ids de porta.
// Vínculos de patch panel não ligam switches e nunca viram aresta; cabos
// diretos entre switches podem existir em paralelo — mais de um cabo entre o
// mesmo par de switches também fecha um loop.

// Lê o vínculo nos formatos atual e legado; null quando não aponta para nada.
function lerDestinoDoVinculo(vinculo) {
  if (!vinculo) return null
  const idDestino =
    vinculo.idDestino || vinculo.id_destino || vinculo.equipamentoId || null
  const portaDestino =
    vinculo.portaDestino || vinculo.porta_destino || vinculo.portaId || null
  if (!idDestino || !portaDestino) return null
  return {
    tipoDestino: vinculo.tipoDestino || vinculo.tipo_destino || null,
    idDestino,
    portaDestino,
  }
}

// Nó do caminho devolvido: dados do switch e o nome da sala em que ele está.
function noDeSwitch(registro) {
  return {
    id: registro.equipamento.id,
    nome: registro.equipamento.nome,
    salaNome: registro.salaNome,
  }
}

// Caminho mais curto (BFS) entre dois switches, origem→destino inclusivos,
// como Array<{ id, nome, salaNome }>; null quando não existe caminho ou quando
// algum dos dois ids não é um switch do acervo. `opcoes.ignorarPortaId`
// desconsidera a aresta que toca essa porta — usada ao editar um vínculo, para
// detectar o loop que o novo cabo fecharia: se o caminho entre os dois
// switches continua existindo sem a porta em edição, há loop (paralelo incluso).
export function caminhoEntreSwitches(salas, idOrigem, idDestino, opcoes = {}) {
  const ignorarPortaId = opcoes?.ignorarPortaId || null

  // 1ª passada: índice de todos os switches do acervo, em qualquer sala/rack.
  const switchesPorId = new Map()
  for (const sala of salas || []) {
    for (const rack of sala.racks || []) {
      for (const equipamento of rack.equipamentos || []) {
        if (equipamento?.tipo !== 'switch') continue
        switchesPorId.set(equipamento.id, {
          equipamento,
          salaNome: sala.nome || '',
        })
      }
    }
  }
  if (!switchesPorId.has(idOrigem) || !switchesPorId.has(idDestino)) return null
  if (idOrigem === idDestino) {
    return [noDeSwitch(switchesPorId.get(idOrigem))]
  }

  // 2ª passada: arestas switch↔switch a partir dos vínculos das portas.
  const arestasVistas = new Set() // pares ordenados de ids de porta (espelho)
  const vizinhosPorSwitch = new Map() // id do switch -> Set de ids vizinhos
  for (const { equipamento } of switchesPorId.values()) {
    for (const porta of equipamento.portas || []) {
      const destino = lerDestinoDoVinculo(porta.vinculo)
      if (!destino) continue
      if (destino.tipoDestino === 'patch_panel') continue
      if (
        ignorarPortaId &&
        (porta.id === ignorarPortaId ||
          destino.portaDestino === ignorarPortaId)
      ) {
        continue
      }
      // O destino precisa existir no acervo e ser switch: vínculo fantasma é
      // ignorado. O mapa só tem switches, então a busca cobre os dois casos.
      const alvo = switchesPorId.get(destino.idDestino)
      if (!alvo) continue
      const chave = [porta.id, destino.portaDestino].sort().join('|')
      if (arestasVistas.has(chave)) continue
      arestasVistas.add(chave)
      if (!vizinhosPorSwitch.has(equipamento.id)) {
        vizinhosPorSwitch.set(equipamento.id, new Set())
      }
      if (!vizinhosPorSwitch.has(alvo.equipamento.id)) {
        vizinhosPorSwitch.set(alvo.equipamento.id, new Set())
      }
      vizinhosPorSwitch.get(equipamento.id).add(alvo.equipamento.id)
      vizinhosPorSwitch.get(alvo.equipamento.id).add(equipamento.id)
    }
  }

  // BFS da origem ao destino; os nós são ids de switch.
  const anterior = new Map([[idOrigem, null]]) // id -> id anterior no caminho
  const fila = [idOrigem]
  for (let indice = 0; indice < fila.length; indice += 1) {
    const atual = fila[indice]
    for (const vizinho of vizinhosPorSwitch.get(atual) || []) {
      if (anterior.has(vizinho)) continue
      anterior.set(vizinho, atual)
      if (vizinho === idDestino) {
        // Reconstrói do destino até a origem e inverte.
        const caminho = []
        let passo = vizinho
        while (passo) {
          caminho.unshift(noDeSwitch(switchesPorId.get(passo)))
          passo = anterior.get(passo)
        }
        return caminho
      }
      fila.push(vizinho)
    }
  }
  return null
}
