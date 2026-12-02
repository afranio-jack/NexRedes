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
    nome: '',
    estado: 'ativa', // ativa | desativada | reservada
    dispositivoConectado: { tipo: '', nome: '', mac: '', ip: '' },
    pontoRede: { pontoId: null, identificacao: '', local: '' },
    vinculo: null, // { equipamentoId, portaId, lado }
    categoriaCabo: '',
    comprimentoM: '',
    velocidade: 'auto',
    poe: 'desligado',
    vlanNativa: '',
    vlansPermitidas: '',
    ultimoTeste: 'SEM_TESTE',
    dataUltimoTeste: null, // ISO com data e hora do último teste registrado
    falhaId: null,
    observacao: '',
    historico: [],
    ...extra,
  }
}

// Geração síncrona a partir do valor REAL do equipamento recebido — sem
// constantes, useEffect ou useMemo: chamada na criação, antes de salvar.
export function gerarPortas(equipamento) {
  const portas = []
  const quantidade = Number(equipamento.quantidadePortas) || 0
  if (equipamento.tipo === 'switch') {
    for (let i = 1; i <= quantidade; i++) {
      portas.push(criarPortaBase(i))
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
