// Tema global: a escolha explícita fica no localStorage e vale para todas as
// telas (inclusive login/cadastro). Sem escolha, segue o preferido do sistema.
// O valor é aplicado no <html> pelo script inline do index.html antes do React.

export const CHAVE_TEMA = 'nexredes_tema'
const EVENTO = 'nexredes:tema'
const MODOS = ['claro', 'escuro', 'auto']

function preferenciaDoSistema() {
  return window.matchMedia('(prefers-color-scheme: dark)').matches
    ? 'escuro'
    : 'claro'
}

export function modoAtual() {
  try {
    const salvo = localStorage.getItem(CHAVE_TEMA)
    return MODOS.includes(salvo) ? salvo : 'auto'
  } catch {
    return 'auto'
  }
}

export function temaAtivo() {
  return document.documentElement.dataset.theme === 'dark' ? 'escuro' : 'claro'
}

function aplicar(modo) {
  const tema = modo === 'auto' ? preferenciaDoSistema() : modo
  const raiz = document.documentElement
  raiz.dataset.theme = tema === 'escuro' ? 'dark' : 'light'
  raiz.style.colorScheme = tema === 'escuro' ? 'dark' : 'light'
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: { modo, tema } }))
}

export function definirTema(modo) {
  if (!MODOS.includes(modo)) return
  try {
    if (modo === 'auto') localStorage.removeItem(CHAVE_TEMA)
    else localStorage.setItem(CHAVE_TEMA, modo)
  } catch {
    // Navegação privada pode bloquear o storage: o tema ainda é aplicado.
  }
  aplicar(modo)
}

export function alternarTema() {
  definirTema(temaAtivo() === 'escuro' ? 'claro' : 'escuro')
}

export function inscreverTema(callback) {
  function ouvir(event) {
    callback(event.detail)
  }
  window.addEventListener(EVENTO, ouvir)
  return () => window.removeEventListener(EVENTO, ouvir)
}

// Chamado no entrypoint, antes de montar o React. O script inline já aplicou
// o tema; aqui só mantemos "auto" reativo às mudanças do sistema.
export function iniciarTema() {
  aplicar(modoAtual())
  const consulta = window.matchMedia('(prefers-color-scheme: dark)')
  consulta.addEventListener('change', () => {
    if (modoAtual() === 'auto') aplicar('auto')
  })
}
