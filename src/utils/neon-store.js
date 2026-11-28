// Cache em memória dos dados do Neon.
//
// As camadas de dados existentes (salas.js, testes.js, racks.js, pontos.js,
// etiquetas.js) são síncronas e são chamadas diretamente no render. Para
// preservar todas essas assinaturas, este módulo hidrata o cache uma vez a
// cada login (via API) e mantém as leituras síncronas. Toda gravação é
// enfileirada e enviada de verdade ao Neon; nenhum dado é gravado em
// localStorage.

import { api } from './api'

const vazio = () => ({ salas: [], testes: [], modelos: [], config: null })
let estado = vazio()
let fila = Promise.resolve()
let pendente = 0

export function obterSalas() {
  return estado.salas
}

export function definirSalas(salas) {
  estado.salas = salas
}

export function obterTestes() {
  return estado.testes
}

export function definirTestes(testes) {
  estado.testes = testes
}

export function obterModelos() {
  return estado.modelos
}

export function definirModelos(modelos) {
  estado.modelos = modelos
}

export function obterConfigCache() {
  return estado.config
}

export function definirConfig(config) {
  estado.config = config
}

export function limparCache() {
  estado = vazio()
  fila = Promise.resolve()
  pendente = 0
}

function avisarErro(erro) {
  console.error('[NexRedes] falha ao salvar no Neon:', erro)
  try {
    window.dispatchEvent(
      new CustomEvent('nexredes:erro-persistencia', { detail: erro?.message ?? 'Erro ao salvar' })
    )
  } catch {
    // Sem DOM (testes Node): apenas o console.
  }
}

function enfileirar(tarefa) {
  pendente += 1
  fila = fila
    .then(tarefa)
    .catch(avisarErro)
    .then(() => {
      pendente -= 1
    })
  return fila
}

export function agendarGravacao(colecao, dados) {
  const corpo = colecao === 'config' ? { valor: dados } : { itens: dados }
  return enfileirar(() => api(`/dados/${colecao}`, { metodo: 'PUT', corpo }))
}

export function agendarLimpeza(colecoes) {
  limparCache()
  return enfileirar(() =>
    Promise.all(colecoes.map((colecao) => api(`/dados/${colecao}`, { metodo: 'DELETE' })))
  )
}

export async function aguardarGravacoes() {
  await fila
}

// Busca tudo no Neon. Chamada após login e antes de renderizar o dashboard.
export async function carregarDadosDoNeon() {
  await aguardarGravacoes()
  const [salas, testes, modelos, config] = await Promise.all([
    api('/dados/salas'),
    api('/dados/testes'),
    api('/dados/etiquetas'),
    api('/dados/config'),
  ])
  estado = { salas: Array.isArray(salas) ? salas : [], testes: Array.isArray(testes) ? testes : [], modelos: Array.isArray(modelos) ? modelos : [], config: config && typeof config === 'object' ? config : null }
  return estado
}

// Garante que as gravações pendentes chegaram ao Neon e recarrega o cache.
export async function sincronizarComNeon() {
  await aguardarGravacoes()
  return carregarDadosDoNeon()
}

export function gravacoesPendentes() {
  return pendente
}
