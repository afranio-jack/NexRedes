// Camada de dados das salas — persistência real no Neon (tabela `salas`),
// ISOLADA POR USUÁRIO: o dono vem da sessão no servidor. Entidades filhas
// (racks, equipamentos, portas, pontos e falhas) herdam o dono da sala.

import { ICONES_SALA, CORES_SALA } from '../components/sala/opcoes'
import { usuarioDaSessao, carimbarDono } from './sessao'
import { obterSalas, definirSalas, agendarGravacao } from './neon-store'
import {
  migrarTiposDispositivoRemovidos,
  migrarVinculos,
} from './migracao'
import { novoId } from './ids'

export { aguardarUltimaGravacao } from './neon-store'

function criarId() {
  return novoId()
}

function criarIdItem() {
  return novoId()
}

// Garante id em pontos, equipamentos e falhas vindos do formulário
function normalizarItens(dados) {
  return {
    ...dados,
    pontosRede: (dados.pontosRede || []).map((item) => ({
      ...item,
      id: item.id || criarIdItem('ponto'),
    })),
    equipamentos: (dados.equipamentos || []).map((item) => ({
      ...item,
      id: item.id || criarIdItem('equip'),
    })),
    falhas: (dados.falhas || []).map((item) => ({
      ...item,
      id: item.id || criarIdItem('falha'),
    })),
  }
}

// Primitivas de persistência — também usadas pelas camadas de racks,
// pontos, testes e equipamentos. Sem sessão: leitura devolve vazio,
// gravação é bloqueada (equivalente a 401).
export function carregarSalas() {
  const usuario = usuarioDaSessao()
  if (!usuario) return []
  const doUsuario = obterSalas().filter((sala) => sala.usuario === usuario)
  // Migra valores legados (tipos de dispositivo removidos); salva apenas
  // quando algo mudou — idempotente.
  if (migrarTiposDispositivoRemovidos(doUsuario) > 0) {
    salvarSalas(doUsuario)
  }
  if (migrarVinculos(doUsuario) > 0) {
    salvarSalas(doUsuario)
  }
  return doUsuario
}

export function salvarSalas(salas) {
  const usuario = usuarioDaSessao()
  if (!usuario) throw new Error('Salvar salas exige usuário autenticado.')
  const carimbadas = carimbarDono(salas, usuario)
  definirSalas(carimbadas)
  agendarGravacao('salas', carimbadas)
}

export function listarSalas() {
  return carregarSalas()
}

export function criarSala(dados) {
  const usuario = usuarioDaSessao()
  if (!usuario) throw new Error('Criar sala exige usuário autenticado.')
  const agora = new Date().toISOString()
  const nova = {
    ...normalizarItens(dados),
    id: criarId(),
    usuario, // dono gravado automaticamente, nunca pelo formulário
    racks: [],
    pontos: [],
    criadoEm: agora,
    atualizadoEm: agora,
  }
  const salas = carregarSalas()
  salas.push(nova)
  salvarSalas(salas)
  return nova
}

export function editarSala(id, dados) {
  const salas = carregarSalas()
  const indice = salas.findIndex((sala) => sala.id === id)
  if (indice === -1) return null
  const atualizada = {
    ...salas[indice],
    ...normalizarItens(dados),
    // Racks e pontos estruturados são gerenciados apenas pelas camadas
    // utils/racks.js e utils/pontos.js: preservar o que já existe ao editar
    // a sala pelo modal.
    racks: salas[indice].racks || [],
    pontos: salas[indice].pontos || [],
    id,
    atualizadoEm: new Date().toISOString(),
  }
  salas[indice] = atualizada
  salvarSalas(salas)
  return atualizada
}

export function excluirSala(id) {
  const salas = carregarSalas()
  const alvo = salas.find((sala) => sala.id === id)

  // Portas de OUTRAS salas podem apontar para equipamentos da sala excluída
  // (vínculos entre salas): limpar esses espelhos antes de filtrar, enquanto
  // os ids ainda existem. A limpeza é inline (sem importar utils/racks.js)
  // porque racks.js já importa este módulo — evitar ciclo.
  const idsEquipamentos = new Set()
  for (const rack of alvo?.racks || []) {
    for (const equipamento of rack.equipamentos || []) {
      idsEquipamentos.add(equipamento.id)
    }
  }
  if (idsEquipamentos.size > 0) {
    for (const outraSala of salas) {
      if (outraSala.id === id) continue
      for (const rack of outraSala.racks || []) {
        for (const equipamento of rack.equipamentos || []) {
          for (const porta of equipamento.portas || []) {
            const destino =
              porta.vinculo?.idDestino ||
              porta.vinculo?.id_destino ||
              porta.vinculo?.equipamentoId
            if (destino && idsEquipamentos.has(destino)) {
              porta.vinculo = null
            }
          }
        }
      }
    }
  }

  salvarSalas(salas.filter((sala) => sala.id !== id))
}

// Sugere o próximo código sequencial disponível: SALA-01, SALA-02, ...
export function gerarCodigoSalas() {
  const salas = carregarSalas()
  let maior = 0
  for (const sala of salas) {
    const match = /^SALA-(\d+)$/.exec((sala.codigo || '').trim().toUpperCase())
    if (match) maior = Math.max(maior, Number(match[1]))
  }
  return `SALA-${String(maior + 1).padStart(2, '0')}`
}

// Status sempre derivado das falhas — nunca é salvo.
export function calcularStatus(falhas = []) {
  const ativas = falhas.filter((falha) => falha.status !== 'resolvida')
  if (ativas.some((falha) => falha.gravidade === 'critica')) return 'critico'
  if (ativas.length > 0) return 'atencao'
  return 'operacional'
}

export function contarFalhasAtivas(falhas = []) {
  return falhas.filter((falha) => falha.status !== 'resolvida').length
}

// Resolução de cor/ícone com fallbacks seguros
export function corDaSala(corId) {
  const cor = CORES_SALA.find((item) => item.id === corId)
  return cor ? cor.valor : CORES_SALA[0].valor
}

export function iconeSala(iconeId) {
  const icone = ICONES_SALA.find((item) => item.id === iconeId)
  return icone ? icone.Icon : ICONES_SALA[0].Icon
}
