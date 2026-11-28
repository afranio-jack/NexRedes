// Cliente da API do NexRedes. O navegador só conhece esta rota local (/api);
// a URL do Neon e as credenciais ficam exclusivamente no servidor.
//
// A sessão é um cookie httpOnly definido pelo servidor: o JavaScript não lê
// nem envia token manualmente. `credentials: 'same-origin'` garante o envio
// do cookie nas requisições da mesma origem.
import { encerrarSessao } from './sessao'

export async function api(caminho, { metodo = 'GET', corpo, autenticado = true } = {}) {
  const cabecalhos = {}
  if (corpo !== undefined) cabecalhos['Content-Type'] = 'application/json'

  let resposta
  try {
    resposta = await fetch(`/api${caminho}`, {
      method: metodo,
      headers: cabecalhos,
      credentials: 'same-origin',
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    })
  } catch {
    throw new Error('Não foi possível conectar ao servidor do NexRedes.')
  }

  let dados = null
  try {
    dados = await resposta.json()
  } catch {
    dados = null
  }

  if (!resposta.ok) {
    if (resposta.status === 401 && autenticado) {
      encerrarSessao()
      try {
        window.dispatchEvent(new CustomEvent('nexredes:sessao-expirada'))
      } catch {
        // Sem DOM (testes Node): o erro abaixo já informa a falha.
      }
    }
    const erro = new Error(dados?.erro ?? `Erro ${resposta.status} na API`)
    erro.status = resposta.status
    throw erro
  }
  return dados
}

export function apiComQuery(caminho, parametros = {}) {
  const busca = new URLSearchParams()
  for (const [chave, valor] of Object.entries(parametros)) {
    if (valor !== null && valor !== undefined && valor !== '') busca.set(chave, String(valor))
  }
  const sufixo = busca.toString()
  return api(`${caminho}${sufixo ? `?${sufixo}` : ''}`)
}
