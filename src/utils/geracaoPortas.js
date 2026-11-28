// Geração pura das portas/racks. Este módulo não importa storage, API nem
// React: pode ser testado diretamente no Node e é usado pela camada de racks.
//
// O valor das quantidades é lido do próprio equipamento/formulário no momento
// da criação e convertido com Number(...). O select do navegador devolve texto;
// confiar no texto (ou em uma constante de preset) fazia a geração parar na
// quantidade padrão.

import { novoId } from './ids.js'

export function criarPortaBase(numero, extra = {}) {
  return {
    id: novoId(),
    numero: Number(numero),
    lado: null, // 'frente' | 'verso' — usado apenas em patch panels
    sfp: false, // true = slot SFP removível (nunca "porta de uplink")
    nome: '',
    estado: 'ativa', // ativa | desativada | reservada
    dispositivoConectado: { tipo: '', nome: '', mac: '', ip: '' },
    pontoRede: { pontoId: null, identificacao: '', local: '' },
    vinculo: null, // { equipamentoId, portaId, lado }
    conexaoSwitch: null, // { id, portaId, equipamentoId, nomeSwitch, numeroSlot }
    categoriaCabo: '',
    comprimentoM: '',
    velocidade: 'auto',
    poe: 'desligado',
    vlanNativa: '',
    vlansPermitidas: '',
    uplink: { ativo: false, destino: '' }, // legado de portas RJ45
    // Slot SFP: padrão do slot + módulo (transceptor) removível. A numeração
    // dos slots é independente da numeração das portas RJ45.
    padraoSlot: 'sfp', // sfp (1G) | sfp_plus (10G) | sfp28 (25G)
    modulo: { presente: false, tipo: '', velocidade: '', conector: '', alcance: '' },
    funcao: '', // ex.: "Tronco para o rack 2" (somente slots SFP)
    ultimoTeste: 'SEM_TESTE',
    dataUltimoTeste: null, // ISO com data e hora do último teste registrado
    falhaId: null,
    observacao: '',
    historico: [],
    ...extra,
  }
}

// Quantidade de slots SFP. `quantidadeUplink` é o nome legado do campo.
export function slotsSfpDoEquipamento(equipamento) {
  const valor =
    equipamento?.quantidadeSlotsSfp ?? equipamento?.quantidadeUplink ?? 0
  return Number(valor) || 0
}

// Geração síncrona a partir do valor REAL do equipamento recebido — sem
// constantes, useEffect ou useMemo: chamada na criação, antes de salvar.
export function gerarPortas(equipamento) {
  const portas = []
  const quantidade = Number(equipamento.quantidadePortas) || 0
  if (equipamento.tipo === 'switch') {
    for (let i = 1; i <= quantidade; i++) {
      portas.push(criarPortaBase(i, { sfp: false }))
    }
    const slots = slotsSfpDoEquipamento(equipamento)
    for (let i = 1; i <= slots; i++) {
      portas.push(criarPortaBase(i, { sfp: true, padraoSlot: 'sfp' }))
    }
  } else {
    for (let i = 1; i <= quantidade; i++) {
      portas.push(
        criarPortaBase(i, {
          lado: 'frente',
          categoriaCabo: equipamento.categoriaCaboPadrao || '',
        })
      )
    }
    for (let i = 1; i <= quantidade; i++) {
      portas.push(
        criarPortaBase(i, {
          lado: 'verso',
          categoriaCabo: equipamento.categoriaCaboPadrao || '',
        })
      )
    }
  }
  return portas
}
