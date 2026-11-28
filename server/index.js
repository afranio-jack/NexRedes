// Servidor de produção: serve o dist/ e a API /api na mesma origem.
// A DATABASE_URL é lida somente aqui (server/db.js), nunca no navegador.
import { createServer } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import { dirname, extname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { handleApi } from './api.js'
import { envVar } from './db.js'

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(raiz, 'dist')
const porta = Number(envVar('PORT', '4173'))

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

function arquivoSeguro(caminho) {
  const alvo = resolve(dist, `.${caminho}`)
  if (alvo !== dist && !alvo.startsWith(dist + sep)) return null
  return alvo
}

function servir(req, res) {
  const url = new URL(req.url ?? '/', 'http://localhost')
  let caminho = decodeURIComponent(url.pathname)
  if (caminho === '/' || !extname(caminho)) caminho = '/index.html'
  const alvo = arquivoSeguro(caminho)
  if (!alvo || !existsSync(alvo) || !statSync(alvo).isFile()) {
    const fallback = join(dist, 'index.html')
    if (!existsSync(fallback)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
      return res.end('Rode npm run build antes de npm start.')
    }
    res.writeHead(200, { 'Content-Type': MIME['.html'] })
    return createReadStream(fallback).pipe(res)
  }
  res.writeHead(200, { 'Content-Type': MIME[extname(alvo)] ?? 'application/octet-stream' })
  createReadStream(alvo).pipe(res)
}

createServer((req, res) => {
  if ((req.url ?? '').startsWith('/api/')) {
    handleApi(req, res).catch((erro) => {
      console.error('[NexRedes API]', erro?.message ?? erro)
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' })
      }
      res.end(JSON.stringify({ erro: 'Erro interno no servidor' }))
    })
    return
  }
  servir(req, res)
}).listen(porta, () => {
  console.log(`NexRedes rodando em http://localhost:${porta} (API /api no mesmo servidor)`)
})
