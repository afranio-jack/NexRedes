// Regras dos slots SFP: um slot é padronizado e removível; o módulo
// (transceptor) inserido nele tem tipo, velocidade e conector próprios.
// Módulo de 10G em slot SFP (1G), por exemplo, é inválido.

export const QTD_SLOTS_SFP = [0, 2, 4, 6, 8]

// Equipamentos salvos antes da mudança podem ter 1 ou 3 "uplinks". Manter a
// opção legada quando ela é o valor atual evita que o select fique em branco
// (e que a edição seja bloqueada) sem oferecer quantidades inválidas para
// equipamentos novos.
export function opcoesQuantidadeSlotsSfp(valorAtual) {
  const opcoes = QTD_SLOTS_SFP.map((n) => ({
    valor: String(n),
    label: `${n} ${n === 1 ? 'slot' : 'slots'}`,
  }))
  const atual = String(valorAtual ?? '')
  if (atual && !QTD_SLOTS_SFP.some((n) => String(n) === atual)) {
    opcoes.push({
      valor: atual,
      label: `${atual} ${Number(atual) === 1 ? 'slot' : 'slots'} (legado)`,
    })
  }
  return opcoes
}

export const PADROES_SLOT_SFP = [
  { id: 'sfp', label: 'SFP (1G)', velocidadeMaxGbps: 1 },
  { id: 'sfp_plus', label: 'SFP+ (10G)', velocidadeMaxGbps: 10 },
  { id: 'sfp28', label: 'SFP28 (25G)', velocidadeMaxGbps: 25 },
]

export const VELOCIDADES_MODULO_SFP = [
  { id: '1gbps', label: '1 Gbps', gbps: 1 },
  { id: '10gbps', label: '10 Gbps', gbps: 10 },
  { id: '25gbps', label: '25 Gbps', gbps: 25 },
]

export const TIPOS_MODULO_SFP = [
  { id: 'fibra_multimodo_sx', label: 'Fibra multimodo SX', fibra: true },
  { id: 'fibra_monomodo_lx_lr', label: 'Fibra monomodo LX/LR', fibra: true },
  { id: 'cobre_rj45', label: 'Cobre RJ45', fibra: false },
  { id: 'dac', label: 'DAC', fibra: false },
  { id: 'aoc', label: 'AOC', fibra: true },
]

export const CONECTORES_MODULO_SFP = ['LC', 'LC Duplex', 'SC']

export function padraoSlotSfpInfo(id) {
  return PADROES_SLOT_SFP.find((item) => item.id === id) || PADROES_SLOT_SFP[0]
}

export function velocidadeModuloSfpInfo(id) {
  return VELOCIDADES_MODULO_SFP.find((item) => item.id === id) || null
}

export function tipoModuloSfpInfo(id) {
  return TIPOS_MODULO_SFP.find((item) => item.id === id) || null
}

// Devolve uma mensagem de erro ou null quando o slot está consistente.
export function validarModuloSfp(slot) {
  if (!slot?.sfp || !slot.modulo?.presente) return null

  const padrao = padraoSlotSfpInfo(slot.padraoSlot)
  const tipo = tipoModuloSfpInfo(slot.modulo.tipo)
  const velocidade = velocidadeModuloSfpInfo(slot.modulo.velocidade)

  if (!tipo) return 'Escolha o tipo do módulo instalado.'
  if (!velocidade) return 'Escolha a velocidade do módulo instalado.'
  if (velocidade.gbps > padrao.velocidadeMaxGbps) {
    return `Módulo de ${velocidade.label} não cabe no padrão ${padrao.label}: o slot aceita até ${padrao.velocidadeMaxGbps} Gbps.`
  }
  if (tipo.fibra && !slot.modulo.conector) {
    return 'Escolha o conector do módulo de fibra.'
  }
  return null
}
