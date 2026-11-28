// Sessão do usuário logado no navegador.
//
// A autorização de verdade fica no servidor: o token aleatório vive em um
// cookie httpOnly (o JavaScript não o lê) e cada requisição é validada contra
// a tabela `sessoes`. Aqui guardamos apenas um marcador com o nome de usuário
// em sessionStorage, usado pela interface para não piscar a tela de login e
// para as camadas de dados continuarem síncronas. O marcador nunca é aceito
// pelo servidor como prova de identidade.

const SESSAO_KEY = 'nexredes_sessao'

export function iniciarSessao(username) {
  try {
    sessionStorage.setItem(
      SESSAO_KEY,
      JSON.stringify({ username: (username || '').toLowerCase() })
    )
  } catch {
    // Sessão indisponível (modo privado restrito): a API ainda funciona pelo
    // cookie; o marcador é só uma otimização visual.
  }
}

export function encerrarSessao() {
  try {
    sessionStorage.removeItem(SESSAO_KEY)
  } catch {
    // Sem sessionStorage: nada a limpar.
  }
}

export function usuarioDaSessao() {
  try {
    const bruto = sessionStorage.getItem(SESSAO_KEY)
    if (!bruto) return null
    const sessao = JSON.parse(bruto)
    const username = (sessao?.username || '').toLowerCase()
    return username || null
  } catch {
    return null
  }
}

export function sessaoAtiva() {
  return Boolean(usuarioDaSessao())
}

// Mantidas para compatibilidade com as camadas de dados e migracao.js.
export function chaveParaUsuario(base, username) {
  return `${base}:${(username || '').toLowerCase()}`
}

export function chaveDeUsuario(base) {
  const usuario = usuarioDaSessao()
  return usuario ? chaveParaUsuario(base, usuario) : null
}

// Carimba o dono no registro (nível superior). Listas recebem o carimbo em
// cada item; objetos, no próprio objeto. O servidor reaplica o isolamento e
// ignora este campo.
export function carimbarDono(dados, usuario) {
  if (Array.isArray(dados)) {
    return dados.map((item) => ({ ...item, usuario }))
  }
  if (dados && typeof dados === 'object') {
    return { ...dados, usuario }
  }
  return dados
}
