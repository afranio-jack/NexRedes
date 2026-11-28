// Roteamento mínimo do app (sem biblioteca externa):
// - "/"                 → Salas (grade de salas)
// - "/redes/pontos"     → aba Redes, sub-aba Pontos (padrão)
// - "/redes/pontos/:id" → página do ponto de rede
// - "/redes/testes"     → aba Redes, sub-aba Testes
// - "/redes/etiquetas"  → aba Redes, sub-aba Etiquetas
// - "/equipamentos"     → aba Equipamentos
// - "/relatorios"       → aba Relatórios
// - "/configuracoes"    → Configurações
// - "/entrar"           → tela de Entrar (alias: /login)
// - "/criar-conta"      → tela de Criar conta (alias: /signup)
// - "/esqueci-senha"    → recuperação de senha (alias: /recuperar-senha)
// A navegação usa history.pushState + um evento popstate próprio, então o
// botão voltar/avançar do navegador e o refresh funcionam nas sub-abas.
// Rotas desconhecidas continuam caindo na tela "não encontrada".

const ROTAS_DE_ACESSO = {
  '/entrar': 'login',
  '/login': 'login',
  '/criar-conta': 'signup',
  '/signup': 'signup',
  '/esqueci-senha': 'forgot',
  '/recuperar-senha': 'forgot',
}

// Rotas das telas de acesso. A APP decide qual tela mostrar; o Dashboard nunca
// as recebe (usuário logado nelas é levado para a home).
export function rotaDeAcesso(caminho = window.location.pathname) {
  const limpo = caminho.replace(/\/+$/, '') || '/'
  return ROTAS_DE_ACESSO[limpo] ?? null
}

export function caminhoDaRotaDeAcesso(vista) {
  const caminho = {
    login: '/entrar',
    signup: '/criar-conta',
    forgot: '/esqueci-senha',
  }[vista]
  return caminho ?? '/entrar'
}

export function analisarRota(caminho = window.location.pathname) {
  const limpo = caminho.replace(/\/+$/, '') || '/'
  const acesso = rotaDeAcesso(limpo)
  if (acesso) return { vista: acesso }
  if (limpo === '/') return { vista: 'projetos' }
  if (limpo === '/configuracoes') return { vista: 'configuracoes' }
  if (limpo === '/equipamentos') return { vista: 'equipamentos' }
  if (limpo === '/relatorios') return { vista: 'relatorios' }
  if (limpo === '/redes' || limpo === '/redes/pontos') {
    return { vista: 'redes', subaba: 'pontos', pontoId: null }
  }
  if (limpo === '/redes/testes') {
    return { vista: 'redes', subaba: 'testes', pontoId: null }
  }
  if (limpo === '/redes/etiquetas') {
    return { vista: 'redes', subaba: 'etiquetas', pontoId: null }
  }
  const achado = /^\/redes\/pontos\/([^/]+)$/.exec(limpo)
  if (achado) {
    return {
      vista: 'redes',
      subaba: 'pontos',
      pontoId: decodeURIComponent(achado[1]),
    }
  }
  return null
}

export function rotaConhecida(caminho) {
  return analisarRota(caminho) !== null
}

// Troca a URL e avisa os ouvintes (mesma fila de eventos do popstate)
export function navegar(caminho) {
  if (window.location.pathname !== caminho) {
    window.history.pushState(null, '', caminho)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }
}

// Troca a URL sem criar histórico: usada ao redirecionar o login para a rota
// pretendida e ao levar um usuário já logado das telas de acesso para a home.
export function substituirRota(caminho) {
  if (window.location.pathname !== caminho) {
    window.history.replaceState(null, '', caminho)
    window.dispatchEvent(new PopStateEvent('popstate'))
  }
}
