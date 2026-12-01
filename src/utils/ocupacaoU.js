// Ocupação de posições U no rack.
//
// O modelo atual posiciona cada equipamento em 1U, mas o cálculo é feito por
// intervalo (início até início + altura - 1) para que equipamentos de 2U ou
// mais continuem corretos caso a altura seja adicionada ao cadastro.
// Estas funções são puras e não dependem de sessão nem de backend.

export function alturaDoEquipamento(equipamento) {
  const altura = Number(
    equipamento?.alturaU ?? equipamento?.quantidadeU ?? 1
  )
  return Number.isInteger(altura) && altura > 0 ? altura : 1
}

export function intervaloDoEquipamento(equipamento) {
  const inicio = Number(equipamento?.posicaoU)
  if (!Number.isInteger(inicio) || inicio < 1) return null
  return { inicio, fim: inicio + alturaDoEquipamento(equipamento) - 1 }
}

// Posições U ocupadas no rack, ignorando opcionalmente o próprio equipamento
// (necessário ao editar sem acusar conflito consigo mesmo).
export function posicoesOcupadasNoRack(rack, ignorarId = null) {
  const ocupadas = new Set()
  for (const equipamento of rack?.equipamentos || []) {
    if (ignorarId && equipamento.id === ignorarId) continue
    const intervalo = intervaloDoEquipamento(equipamento)
    if (!intervalo) continue
    for (let u = intervalo.inicio; u <= intervalo.fim; u += 1) {
      ocupadas.add(u)
    }
  }
  return ocupadas
}

function sobrepoem(a, b) {
  return a.inicio <= b.fim && b.inicio <= a.fim
}

// Primeiro equipamento (e a posição U exata) que colide com o intervalo
// pretendido. Devolve null quando não há sobreposição real.
export function conflitoDePosicao(rack, posicao, altura = 1, ignorarId = null) {
  const inicio = Number(posicao)
  const tamanho = Number(altura)
  if (!Number.isInteger(inicio) || inicio < 1) return null
  const alvo = {
    inicio,
    fim: inicio + (Number.isInteger(tamanho) && tamanho > 0 ? tamanho : 1) - 1,
  }

  for (const equipamento of rack?.equipamentos || []) {
    if (ignorarId && equipamento.id === ignorarId) continue
    const intervalo = intervaloDoEquipamento(equipamento)
    if (!intervalo || !sobrepoem(intervalo, alvo)) continue
    const u = Math.max(intervalo.inicio, alvo.inicio)
    return { equipamento, posicao: u }
  }
  return null
}
