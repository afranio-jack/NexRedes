// Acesso ao Neon somente no servidor. A DATABASE_URL nunca é enviada ao navegador.
// Usa o driver `pg` (TCP) para permitir transações de verdade — as migrações e
// a gravação de uma sala inteira precisam ser atômicas.
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import pg from 'pg'

const { Pool } = pg

let urlCache = null

function lerEnv() {
  const arquivos = [resolve(process.cwd(), '.env'), resolve(process.cwd(), '.env.local')]
  const valores = {}
  for (const arquivo of arquivos) {
    let texto
    try {
      texto = readFileSync(arquivo, 'utf8')
    } catch {
      continue
    }
    for (const linhaCrua of texto.split(/\r?\n/)) {
      const linha = linhaCrua.trim()
      if (!linha || linha.startsWith('#')) continue
      const indice = linha.indexOf('=')
      if (indice < 1) continue
      const chave = linha.slice(0, indice).trim()
      let valor = linha.slice(indice + 1).trim()
      valor = valor.replace(/^['"]|['"]$/g, '')
      if (!(chave in valores)) valores[chave] = valor
    }
  }
  return valores
}

export function envVar(chave, padrao = '') {
  if (process.env[chave]) return process.env[chave]
  return lerEnv()[chave] ?? padrao
}

export function connectionString() {
  if (urlCache) return urlCache
  const valor = envVar('DATABASE_URL')
  if (!valor) throw new Error('DATABASE_URL não configurada no arquivo .env')
  const url = new URL(valor)
  if (!url.hostname.endsWith('.neon.tech')) {
    throw new Error('DATABASE_URL deve apontar para um host do Neon')
  }
  urlCache = valor
  return urlCache
}

// Um único pool por processo (o Vite recarrega o config em dev; sem isso
// abriríamos conexões novas a cada reload).
export function obterPool() {
  if (globalThis.__nexredesPool) return globalThis.__nexredesPool
  const url = connectionString()
  const serverless = Boolean(process.env.VERCEL)
  const pool = new Pool({
    connectionString: url,
    ssl: /sslmode=disable/i.test(url) ? false : { rejectUnauthorized: false },
    max: serverless ? 1 : 10,
    idleTimeoutMillis: serverless ? 5_000 : 30_000,
    connectionTimeoutMillis: 15_000,
  })
  pool.on('error', (erro) => {
    console.error('[NexRedes DB] erro no pool:', erro?.message ?? erro)
  })
  globalThis.__nexredesPool = pool
  return pool
}

// Mantém a assinatura usada pelo restante do servidor: devolve { rows, rowCount }.
export async function sql(query, params = []) {
  return obterPool().query(query, params)
}

// Executa várias instruções na mesma conexão/transação. O callback recebe um
// cliente `pg` com a mesma API de query.
export async function comTransacao(callback) {
  const cliente = await obterPool().connect()
  try {
    await cliente.query('BEGIN')
    const resultado = await callback(cliente)
    await cliente.query('COMMIT')
    return resultado
  } catch (erro) {
    try {
      await cliente.query('ROLLBACK')
    } catch {
      // Se a conexão caiu, o rollback já é implícito.
    }
    throw erro
  } finally {
    cliente.release()
  }
}

export function linhas(resultado) {
  return resultado?.rows ?? []
}

export function primeiraLinha(resultado) {
  return linhas(resultado)[0] ?? null
}
