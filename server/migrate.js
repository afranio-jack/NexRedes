// Aplica as migrações SQL do NexRedes diretamente no Neon.
// Uso: node server/migrate.js [--status]
//
// Cada arquivo .sql é executado inteiro dentro de uma transação (o driver pg
// aceita múltiplas instruções), e o nome do arquivo é registrado em `migracoes`.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sql, primeiraLinha, comTransacao } from './db.js'

const pasta = join(dirname(fileURLToPath(import.meta.url)), 'migrations')
const apenasStatus = process.argv.includes('--status')

async function garantirRegistro() {
  await sql(`CREATE TABLE IF NOT EXISTS migracoes (
    nome text PRIMARY KEY,
    aplicada_em timestamptz NOT NULL DEFAULT now()
  )`)

  // Banco que já existia antes desta refatoração: copia o histórico antigo
  // (nexredes_migracoes) para a tabela nova, sem rodar 001 de novo.
  const legado = primeiraLinha(
    await sql(`SELECT to_regclass('public.nexredes_migracoes') AS tabela`)
  )
  if (legado?.tabela) {
    await sql(`
      INSERT INTO migracoes (nome, aplicada_em)
      SELECT versao, aplicada_em FROM nexredes_migracoes
      ON CONFLICT (nome) DO NOTHING
    `)
  }
}

await garantirRegistro()

const arquivos = readdirSync(pasta)
  .filter((nome) => nome.endsWith('.sql'))
  .sort()

if (apenasStatus) {
  console.log('Migrações disponíveis:', arquivos.length)
  for (const arquivo of arquivos) {
    const nome = arquivo.replace(/\.sql$/, '')
    const aplicada = primeiraLinha(
      await sql('SELECT nome FROM migracoes WHERE nome = $1', [nome])
    )
    console.log(`- ${nome}: ${aplicada ? 'aplicada' : 'pendente'}`)
  }
  process.exit(0)
}

for (const arquivo of arquivos) {
  const nome = arquivo.replace(/\.sql$/, '')
  const aplicada = primeiraLinha(
    await sql('SELECT nome FROM migracoes WHERE nome = $1', [nome])
  )
  if (aplicada) {
    console.log(` Migração ${nome} já aplicada — pulando.`)
    continue
  }

  const conteudo = readFileSync(join(pasta, arquivo), 'utf8')
  try {
    await comTransacao(async (cliente) => {
      await cliente.query(conteudo)
      await cliente.query('INSERT INTO migracoes (nome) VALUES ($1)', [nome])
    })
    console.log(` Migração ${nome} aplicada.`)
  } catch (erro) {
    console.error(` Falha na migração ${nome}: ${erro?.message ?? erro}`)
    process.exit(1)
  }
}

console.log('Migrações concluídas no Neon.')
process.exit(0)
