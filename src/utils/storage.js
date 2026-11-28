// Contas de usuário no Neon, via API. A senha é hasheada no servidor; o
// navegador recebe apenas o cookie de sessão httpOnly.
import { api, apiComQuery } from './api'
import { encerrarSessao, iniciarSessao } from './sessao'
import { carregarDadosDoNeon, limparCache } from './neon-store'

export async function userExists(username, email) {
  const resultado = await apiComQuery('/auth/exists', { username, email })
  if (resultado.username) return 'username'
  if (resultado.email) return 'email'
  return null
}

export async function createUser(dados) {
  const resposta = await api('/auth/signup', {
    metodo: 'POST',
    corpo: {
      nome: dados.nome ?? dados.name,
      nomeUsuario: dados.nomeUsuario ?? dados.username,
      email: dados.email,
      senha: dados.senha ?? dados.password,
      confirmarSenha: dados.confirmarSenha ?? dados.confirmPassword,
    },
    autenticado: false,
  })
  return resposta.user
}

export async function findUser(username, password) {
  const resposta = await api('/auth/login', {
    metodo: 'POST',
    corpo: { nomeUsuario: username, senha: password },
    autenticado: false,
  })
  iniciarSessao(resposta.user.username)
  await carregarDadosDoNeon()
  return resposta.user
}

export async function verificarSenha(username, password) {
  const resposta = await api('/auth/verify', {
    metodo: 'POST',
    corpo: { senha: password },
  })
  return Boolean(resposta.valido)
}

// Atualiza dados da conta do próprio usuário (nome de exibição e senha).
// O nome de usuário nunca muda — é a chave de isolamento dos dados.
export async function atualizarUsuario(username, dados) {
  const resposta = await api('/conta', { metodo: 'PATCH', corpo: dados })
  return resposta.user
}

export async function restaurarSessao() {
  const resposta = await api('/auth/me')
  iniciarSessao(resposta.user.username)
  await carregarDadosDoNeon()
  return resposta.user
}

export async function encerrarSessaoRemota() {
  try {
    await api('/auth/logout', { metodo: 'POST' })
  } finally {
    encerrarSessao()
    limparCache()
  }
}
