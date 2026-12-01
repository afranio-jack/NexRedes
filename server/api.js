// API do NexRedes. Roda no Node: o navegador nunca recebe a DATABASE_URL.
// O dono de cada registro é sempre derivado da sessão (cookie httpOnly),
// nunca de parâmetros enviados pelo front.
import { createHash, randomBytes } from 'node:crypto'
import { isIP } from 'node:net'
import bcrypt from 'bcryptjs'
import { sql, linhas, primeiraLinha, comTransacao } from './db.js'
import * as repo from './repositorio.js'

const DIAS_SESSAO = 7
const COOKIE_SESSAO = 'nexredes_sessao'
const CUSTO_BCRYPT = 12

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const NOME_USUARIO_REGEX = /^[a-z0-9_.]{3,30}$/

function erroHttp(status, mensagem) {
  const erro = new Error(mensagem)
  erro.status = status
  return erro
}

function texto(valor, padrao = '') {
  if (valor === null || valor === undefined) return padrao
  return String(valor).trim()
}

function normalizar(valor) {
  return texto(valor).toLowerCase()
}

function json(res, status, dados, extras = {}) {
  const corpo = JSON.stringify(dados)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(corpo),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extras,
  })
  res.end(corpo)
}

function vazio(res, status = 204) {
  res.writeHead(status, { 'Cache-Control': 'no-store' })
  res.end()
}

async function lerCorpo(req) {
  const pedacos = []
  let tamanho = 0
  for await (const pedaco of req) {
    tamanho += pedaco.length
    if (tamanho > 8 * 1024 * 1024) {
      throw erroHttp(413, 'Corpo da requisição muito grande')
    }
    pedacos.push(pedaco)
  }
  if (!pedacos.length) return {}
  try {
    return JSON.parse(Buffer.concat(pedacos).toString('utf8'))
  } catch {
    throw erroHttp(400, 'JSON inválido')
  }
}

function usuarioPublico(linha) {
  return {
    id: linha.id,
    nome: linha.nome,
    nomeUsuario: linha.nome_usuario,
    email: linha.email,
    // Aliases usados pela interface atual (o banco usa nome/nome_usuario).
    name: linha.nome,
    username: linha.nome_usuario,
  }
}

function hashToken(token) {
  return createHash('sha256').update(token).digest('hex')
}

function ipDaRequisicao(req) {
  const encaminhado = texto(req.headers['x-forwarded-for']).split(',')[0].trim()
  return encaminhado || req.socket?.remoteAddress || 'desconhecido'
}

function ipParaInet(ip) {
  if (!ip) return null
  const limpo = ip.replace(/^::ffff:/i, '')
  return isIP(limpo) ? limpo : null
}

function lerCookies(req) {
  const cookies = {}
  for (const parte of texto(req.headers.cookie).split(';')) {
    const indice = parte.indexOf('=') 
    if (indice < 1) continue
    cookies[parte.slice(0, indice).trim()] = parte.slice(indice + 1).trim()
  }
  return cookies
}

function lerToken(req) {
  return lerCookies(req)[COOKIE_SESSAO] || ''
}

// O atributo Secure acompanha o ambiente, não o Host: em produção (ou atrás
// de um proxy que informa HTTPS) o cookie é sempre Secure; em dev local, onde
// a API roda em http://localhost, ele continua funcionando sem Secure.
function cookieSeguro(req) {
  if (process.env.NODE_ENV === 'production') return true
  const protocolo = texto(req.headers['x-forwarded-proto'])
    .split(',')[0]
    .trim()
    .toLowerCase()
  return protocolo === 'https'
}

function definirCookieSessao(req, res, token, maxAgeSegundos) {
  const partes = [
    `${COOKIE_SESSAO}=${token}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${maxAgeSegundos}`,
  ]
  if (cookieSeguro(req)) partes.push('Secure')
  res.setHeader('Set-Cookie', partes.join('; '))
}

function limparCookieSessao(req, res) {
  const partes = [
    `${COOKIE_SESSAO}=`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ]
  if (cookieSeguro(req)) partes.push('Secure')
  res.setHeader('Set-Cookie', partes.join('; '))
}

function verificarOrigem(req) {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return
  const origem = req.headers.origin
  if (!origem) return
  let host
  try {
    host = new URL(origem).host
  } catch {
    throw erroHttp(403, 'Origem inválida')
  }
  if (host !== req.headers.host) throw erroHttp(403, 'Origem não permitida')
}

// ---------------------------------------------------------------------------
// Rate limit simples em memória (por IP e por usuário)
// ---------------------------------------------------------------------------

const limites = new Map()

function limparLimitesExpirados() {
  const agora = Date.now()
  for (const [chave, registro] of limites) {
    if (registro.expira <= agora) limites.delete(chave)
  }
}

function limitar(chave, maximo, janelaMs) {
  const agora = Date.now()
  const atual = limites.get(chave)
  if (!atual || atual.expira <= agora) {
    limites.set(chave, { contagem: 1, expira: agora + janelaMs })
    if (limites.size > 2000) limparLimitesExpirados()
    return
  }
  atual.contagem += 1
  if (atual.contagem > maximo) {
    const erro = erroHttp(429, 'Muitas tentativas. Aguarde alguns minutos.')
    erro.retryAfter = Math.max(1, Math.ceil((atual.expira - agora) / 1000))
    throw erro
  }
}

// ---------------------------------------------------------------------------
// Sessão
// ---------------------------------------------------------------------------

async function usuarioDaRequisicao(req) {
  const token = lerToken(req)
  if (!token) throw erroHttp(401, 'Sem sessão ativa')
  const tokenHash = hashToken(token)
  const usuario = primeiraLinha(
    await sql(
      `SELECT u.id, u.nome, u.nome_usuario, u.email, u.senha_hash
         FROM sessoes s
         JOIN usuarios u ON u.id = s.usuario_id
        WHERE s.token_hash = $1 AND s.expira_em > now()`,
      [tokenHash]
    )
  )
  if (!usuario) {
    await sql('DELETE FROM sessoes WHERE token_hash = $1', [tokenHash])
    throw erroHttp(401, 'Sessão expirada')
  }
  return usuario
}

async function criarSessao(req, usuarioId) {
  const token = randomBytes(32).toString('base64url')
  await sql(
    `INSERT INTO sessoes (usuario_id, token_hash, expira_em, ip, user_agent)
     VALUES ($1, $2, now() + make_interval(days => $3::int), $4, $5)`,
    [
      usuarioId,
      hashToken(token),
      DIAS_SESSAO,
      ipParaInet(ipDaRequisicao(req)),
      texto(req.headers['user-agent']).slice(0, 500),
    ]
  )
  return token
}

// ---------------------------------------------------------------------------
// Autenticação
// ---------------------------------------------------------------------------

async function autenticacao(req, res, caminho, url) {
  if ((caminho === '/api/auth/signup' || caminho === '/api/auth/register') && req.method === 'POST') {
    limitar(`signup:ip:${ipDaRequisicao(req)}`, 5, 60 * 60 * 1000)
    const corpo = await lerCorpo(req)
    const nome = texto(corpo.nome ?? corpo.name)
    const nomeUsuario = normalizar(corpo.nomeUsuario ?? corpo.username)
    const email = normalizar(corpo.email)
    const senha = String(corpo.senha ?? corpo.password ?? '')
    const confirmar = String(
      corpo.confirmarSenha ?? corpo.confirmPassword ?? ''
    )

    if (!nome) throw erroHttp(400, 'Informe seu nome.')
    if (!NOME_USUARIO_REGEX.test(nomeUsuario)) {
      throw erroHttp(
        400,
        'O nome de usuário deve ter de 3 a 30 caracteres: letras, números, ponto ou underline.'
      )
    }
    if (!EMAIL_REGEX.test(email)) {
      throw erroHttp(400, 'E-mail em formato inválido.')
    }
    if (senha.length < 8) {
      throw erroHttp(400, 'A senha precisa ter ao menos 8 caracteres.')
    }
    if (Buffer.byteLength(senha) > 72) {
      throw erroHttp(400, 'A senha é muito longa.')
    }
    if (!confirmar) {
      throw erroHttp(400, 'Confirme a senha.')
    }
    if (senha !== confirmar) {
      throw erroHttp(400, 'As senhas não coincidem.')
    }

    const existente = primeiraLinha(
      await sql(
        `SELECT nome_usuario, email FROM usuarios
          WHERE lower(nome_usuario) = $1 OR lower(email) = $2
          LIMIT 1`,
        [nomeUsuario, email]
      )
    )
    if (existente) {
      if (normalizar(existente.nome_usuario) === nomeUsuario) {
        throw erroHttp(409, 'Nome de usuário já em uso')
      }
      throw erroHttp(409, 'E-mail já cadastrado')
    }

    const senhaHash = await bcrypt.hash(senha, CUSTO_BCRYPT)
    let usuario
    try {
      usuario = await comTransacao(async (cliente) => {
        const resultado = await cliente.query(
          `INSERT INTO usuarios (nome, nome_usuario, email, senha_hash)
           VALUES ($1, $2, $3, $4)
           RETURNING id, nome, nome_usuario, email`,
          [nome, nomeUsuario, email, senhaHash]
        )
        const linha = resultado.rows[0]
        await cliente.query(
          `INSERT INTO configuracoes (usuario_id) VALUES ($1)
           ON CONFLICT (usuario_id) DO NOTHING`,
          [linha.id]
        )
        return linha
      })
    } catch (erro) {
      // Corrida entre a checagem e o INSERT: traduz a violação dos índices
      // únicos (usuário/e-mail em minúsculas) para a mensagem exata.
      if (erro?.code === '23505') {
        const conflito = primeiraLinha(
          await sql(
            `SELECT nome_usuario, email FROM usuarios
              WHERE lower(nome_usuario) = $1 OR lower(email) = $2
              LIMIT 1`,
            [nomeUsuario, email]
          )
        )
        if (conflito) {
          if (normalizar(conflito.nome_usuario) === nomeUsuario) {
            throw erroHttp(409, 'Nome de usuário já em uso')
          }
          throw erroHttp(409, 'E-mail já cadastrado')
        }
      }
      throw erro
    }
    return json(res, 201, { user: usuarioPublico(usuario) })
  }

  if (caminho === '/api/auth/login' && req.method === 'POST') {
    const ip = ipDaRequisicao(req)
    const corpo = await lerCorpo(req)
    const nomeUsuario = normalizar(corpo.nomeUsuario ?? corpo.username)
    const senha = String(corpo.senha ?? corpo.password ?? '')

    limitar(`login:ip:${ip}`, 30, 5 * 60 * 1000)
    if (nomeUsuario) limitar(`login:usuario:${nomeUsuario}`, 10, 5 * 60 * 1000)

    if (!nomeUsuario || !senha) {
      throw erroHttp(401, 'Usuário ou senha incorretos')
    }

    const registro = primeiraLinha(
      await sql(
        `SELECT id, nome, nome_usuario, email, senha_hash
           FROM usuarios WHERE lower(nome_usuario) = $1`,
        [nomeUsuario]
      )
    )
    const valido = Boolean(
      registro && (await bcrypt.compare(senha, registro.senha_hash))
    )
    if (!valido) throw erroHttp(401, 'Usuário ou senha incorretos')

    await sql(
      'DELETE FROM sessoes WHERE usuario_id = $1 AND expira_em <= now()',
      [registro.id]
    )
    const token = await criarSessao(req, registro.id)
    await sql('UPDATE usuarios SET ultimo_login_em = now() WHERE id = $1', [
      registro.id,
    ])
    definirCookieSessao(req, res, token, DIAS_SESSAO * 24 * 60 * 60)
    return json(res, 200, { user: usuarioPublico(registro) })
  }

  if (caminho === '/api/auth/me' && req.method === 'GET') {
    const usuario = await usuarioDaRequisicao(req)
    return json(res, 200, { user: usuarioPublico(usuario) })
  }

  if (caminho === '/api/auth/logout' && req.method === 'POST') {
    const token = lerToken(req)
    if (token) {
      await sql('DELETE FROM sessoes WHERE token_hash = $1', [hashToken(token)])
    }
    limparCookieSessao(req, res)
    return vazio(res)
  }

  if (caminho === '/api/auth/verify' && req.method === 'POST') {
    const usuario = await usuarioDaRequisicao(req)
    limitar(`verify:usuario:${usuario.id}`, 10, 5 * 60 * 1000)
    const corpo = await lerCorpo(req)
    const senha = String(corpo.senha ?? corpo.password ?? '')
    if (!senha) throw erroHttp(400, 'Informe a senha.')
    const valido = await bcrypt.compare(senha, usuario.senha_hash)
    return json(res, 200, { valido })
  }

  if (caminho === '/api/auth/exists' && req.method === 'GET') {
    limitar(`exists:ip:${ipDaRequisicao(req)}`, 60, 60 * 1000)
    const nomeUsuario = normalizar(url.searchParams.get('username'))
    const email = normalizar(url.searchParams.get('email'))
    const encontrados = linhas(
      await sql(
        `SELECT nome_usuario, email FROM usuarios
          WHERE lower(nome_usuario) = $1 OR lower(email) = $2`,
        [nomeUsuario, email]
      )
    )
    return json(res, 200, {
      username: nomeUsuario
        ? encontrados.some(
            (linha) => normalizar(linha.nome_usuario) === nomeUsuario
          )
        : false,
      email: email
        ? encontrados.some((linha) => normalizar(linha.email) === email)
        : false,
    })
  }

  return null
}

// ---------------------------------------------------------------------------
// Conta
// ---------------------------------------------------------------------------

async function conta(req, res, usuario) {
  const corpo = await lerCorpo(req)
  const nome = corpo.nome ?? corpo.name
  const senhaAtual = corpo.senhaAtual ?? corpo.currentPassword
  const novaSenha = corpo.novaSenha ?? corpo.password

  const trocarSenha =
    novaSenha !== undefined && novaSenha !== null && String(novaSenha) !== ''

  if (trocarSenha) {
    limitar(`conta:senha:${usuario.id}`, 10, 5 * 60 * 1000)
    if (!senhaAtual) throw erroHttp(400, 'Informe a senha atual.')
    const atualConfere = await bcrypt.compare(
      String(senhaAtual),
      usuario.senha_hash
    )
    if (!atualConfere) throw erroHttp(401, 'A senha atual está incorreta.')
    if (String(novaSenha).length < 8) {
      throw erroHttp(400, 'A nova senha precisa ter ao menos 8 caracteres.')
    }
    if (Buffer.byteLength(String(novaSenha)) > 72) {
      throw erroHttp(400, 'A nova senha é muito longa.')
    }
    await sql('UPDATE usuarios SET senha_hash = $2 WHERE id = $1', [
      usuario.id,
      await bcrypt.hash(String(novaSenha), CUSTO_BCRYPT),
    ])
  }

  if (nome !== undefined) {
    const nomeLimpo = texto(nome)
    if (!nomeLimpo) throw erroHttp(400, 'Nome não pode ficar vazio.')
    await sql('UPDATE usuarios SET nome = $2 WHERE id = $1', [
      usuario.id,
      nomeLimpo,
    ])
  }

  const atualizado = primeiraLinha(
    await sql(
      'SELECT id, nome, nome_usuario, email FROM usuarios WHERE id = $1',
      [usuario.id]
    )
  )
  return json(res, 200, { user: usuarioPublico(atualizado) })
}

// ---------------------------------------------------------------------------
// Dados
// ---------------------------------------------------------------------------

const COLECOES = {
  salas: {
    tipo: 'lista',
    carregar: (usuario) => repo.carregarSalas(usuario.id, usuario.nome_usuario),
    salvar: (usuario, itens) => repo.salvarSalas(usuario.id, itens),
    limpar: (usuario) => repo.limparSalas(usuario.id),
  },
  testes: {
    tipo: 'lista',
    carregar: (usuario) => repo.carregarTestes(usuario.id, usuario.nome_usuario),
    salvar: (usuario, itens) => repo.salvarTestes(usuario.id, itens),
    limpar: (usuario) => repo.limparTestes(usuario.id),
  },
  etiquetas: {
    tipo: 'lista',
    carregar: (usuario) => repo.carregarModelos(usuario.id, usuario.nome_usuario),
    salvar: (usuario, itens) => repo.salvarModelos(usuario.id, itens),
    limpar: (usuario) => repo.limparModelos(usuario.id),
  },
  config: {
    tipo: 'objeto',
    carregar: (usuario) => repo.carregarConfig(usuario.id, usuario.nome_usuario),
    salvar: (usuario, valor) => repo.salvarConfig(usuario.id, valor),
    limpar: (usuario) => repo.resetarConfig(usuario.id),
  },
}

async function dados(req, res, caminho, usuario) {
  const nome = decodeURIComponent(caminho.slice('/api/dados/'.length)).replace(
    /\/+$/,
    ''
  )
  const colecao = COLECOES[nome]
  if (!colecao) throw erroHttp(404, 'Coleção desconhecida')

  if (req.method === 'GET') {
    return json(res, 200, await colecao.carregar(usuario))
  }

  if (req.method === 'PUT') {
    const corpo = await lerCorpo(req)
    if (colecao.tipo === 'objeto') {
      const valor = corpo.valor ?? corpo.dados ?? {}
      const resultado = await colecao.salvar(usuario, valor)
      return json(res, 200, resultado)
    }
    if (!Array.isArray(corpo.itens)) {
      throw erroHttp(400, 'Esperado um array em "itens"')
    }
    const resultado = await colecao.salvar(usuario, corpo.itens)
    return json(res, 200, resultado)
  }

  if (req.method === 'DELETE') {
    return json(res, 200, await colecao.limpar(usuario))
  }

  throw erroHttp(405, 'Método não permitido')
}

// ---------------------------------------------------------------------------
// Pontos de rede, portas RJ45 e vínculos do patch panel
// ---------------------------------------------------------------------------

async function rede(req, res, caminho, usuario) {
  if (caminho === '/api/pontos' && req.method === 'GET') {
    return json(res, 200, await repo.listarPontos(usuario.id))
  }

  let correspondencia = caminho.match(/^\/api\/pontos\/([^/]+)$/)
  if (correspondencia && req.method === 'DELETE') {
    const resultado = await repo.excluirPonto(usuario.id, correspondencia[1])
    return json(res, 200, resultado)
  }

  correspondencia = caminho.match(/^\/api\/portas\/([^/]+)\/ponto$/)
  if (correspondencia && (req.method === 'PUT' || req.method === 'DELETE')) {
    const corpo = req.method === 'DELETE' ? {} : await lerCorpo(req)
    const resultado = await repo.definirPontoNaPorta(
      usuario.id,
      correspondencia[1],
      corpo.pontoId ?? null,
      corpo.tipoPorta
    )
    return json(res, 200, resultado)
  }

  if (caminho === '/api/vinculos-patch') {
    if (req.method === 'POST') {
      const corpo = await lerCorpo(req)
      const resultado = await repo.vincularPatchSwitch(
        usuario.id,
        corpo.portaPatchId,
        corpo.portaSwitchId
      )
      return json(res, 200, resultado)
    }
    if (req.method === 'DELETE') {
      const corpo = await lerCorpo(req)
      const resultado = await repo.desvincularPatchSwitch(
        usuario.id,
        corpo.portaPatchId
      )
      return json(res, 200, resultado)
    }
    throw erroHttp(405, 'Método não permitido')
  }

  throw erroHttp(404, 'Rota não encontrada')
}

// ---------------------------------------------------------------------------
// Entrada
// ---------------------------------------------------------------------------

export async function handleApi(req, res) {
  try {
    verificarOrigem(req)
    const url = new URL(req.url ?? '/', 'http://localhost')
    const caminho = url.pathname.replace(/\/+$/, '') || '/'

    if (caminho === '/api/health' && req.method === 'GET') {
      const linha = primeiraLinha(
        await sql('SELECT current_database() AS banco, current_user AS usuario')
      )
      return json(res, 200, {
        ok: true,
        banco: linha?.banco ?? null,
        usuario: linha?.usuario ?? null,
      })
    }

    const respostaAuth = await autenticacao(req, res, caminho, url)
    if (respostaAuth !== null) return respostaAuth

    const usuario = await usuarioDaRequisicao(req)

    if (caminho === '/api/conta' && req.method === 'PATCH') {
      return await conta(req, res, usuario)
    }

    if (
      caminho === '/api/pontos' ||
      caminho.startsWith('/api/pontos/') ||
      caminho.startsWith('/api/portas/') ||
      caminho === '/api/vinculos-patch'
    ) {
      return await rede(req, res, caminho, usuario)
    }

    if (caminho.startsWith('/api/dados/')) {
      return await dados(req, res, caminho, usuario)
    }

    return json(res, 404, { erro: 'Rota não encontrada' })
  } catch (erro) {
    if (erro?.status) {
      const extras = {}
      if (erro.retryAfter) extras['Retry-After'] = String(erro.retryAfter)
      return json(res, erro.status, { erro: erro.message }, extras)
    }
    if (erro?.code === '23505') {
      const origem = String(erro?.constraint ?? erro?.message ?? '')
      let mensagem = 'Já existe um registro com esses dados.'
      if (/ponto|pontos_rede/i.test(origem)) {
        mensagem = /identificacao/i.test(origem)
          ? 'Já existe um ponto com esta identificação.'
          : 'Este ponto acabou de ser ocupado'
      } else if (/rack_posicao|posicao_u/i.test(origem)) {
        mensagem =
          'Já existe um equipamento nesta posição do rack. Recarregue e escolha outra posição U.'
      } else if (/vinculos_patch|switch_porta|destino/i.test(origem)) {
        mensagem = 'Este destino acabou de ser ocupado'
      }
      return json(res, 409, { erro: mensagem })
    }
    if (erro?.code === '23503') {
      return json(res, 400, {
        erro: 'Referência inválida entre os dados.',
      })
    }
    if (erro?.code === '23514') {
      return json(res, 400, {
        erro: 'Valor inválido para um dos campos.',
      })
    }
    if (erro?.code === '22P02') {
      return json(res, 400, { erro: 'Identificador inválido.' })
    }
    console.error('[NexRedes API]', erro?.message ?? erro)
    return json(res, 500, { erro: 'Erro interno no servidor' })
  }
}
