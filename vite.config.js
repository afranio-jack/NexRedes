import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { handleApi } from './server/api.js'

// A API roda dentro do dev server e do preview, na mesma origem do SPA.
// Assim o navegador nunca recebe a DATABASE_URL.
function apiLocal() {
  const middleware = (req, res, next) => {
    if (!req.url?.startsWith('/api/')) return next()
    handleApi(req, res).catch((erro) => {
      console.error('[NexRedes API]', erro?.message ?? erro)
      if (!res.headersSent) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' })
      }
      res.end(JSON.stringify({ erro: 'Erro interno no servidor' }))
    })
  }
  return {
    name: 'nexredes-api',
    configureServer(server) {
      server.middlewares.use(middleware)
    },
    configurePreviewServer(server) {
      server.middlewares.use(middleware)
    },
  }
}

export default defineConfig({
  plugins: [react(), apiLocal()],
})
