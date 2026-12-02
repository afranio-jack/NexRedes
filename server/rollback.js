// Executa um arquivo de rollback (.down.sql) do NexRedes em uma transação.
// Uso: node server/rollback.js [arquivo]
//
// O padrão é 016_remover_sfp.down.sql. A pasta migrations/rollback fica fora
// da varredura de migrate.js de propósito: rollback é sempre uma ação
// explícita e não entra na lista de migrações aplicadas automaticamente.
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { comTransacao } from './db.js'

const pasta = join(dirname(fileURLToPath(import.meta.url)), 'migrations', 'rollback')
const arquivo = process.argv[2] || '016_remover_sfp.down.sql'

if (!arquivo.endsWith('.down.sql')) {
  console.error('Informe um arquivo .down.sql da pasta server/migrations/rollback.')
  process.exit(1)
}

const caminho = join(pasta, arquivo)

let conteudo
try {
  conteudo = readFileSync(caminho, 'utf8')
} catch {
  console.error(`Rollback não encontrado: ${caminho}`)
  process.exit(1)
}

try {
  // O driver pg aceita múltiplas instruções; qualquer erro desfaz tudo.
  await comTransacao(async (cliente) => {
    await cliente.query(conteudo)
  })
  console.log(`Rollback ${arquivo} aplicado.`)
} catch (erro) {
  console.error(`Falha no rollback ${arquivo}: ${erro?.message ?? erro}`)
  process.exit(1)
}

console.log('Rollback concluído.')
process.exit(0)
