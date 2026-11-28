// Aplica as migrações SQL do NexRedes diretamente no Neon.
// Uso: node server/migrate.js [--status|--dry-run]
//
// Cada arquivo .sql é executado inteiro dentro de uma transação (o driver pg
// aceita múltiplas instruções), e o nome do arquivo é registrado em `migracoes`.
// O controle usa SOMENTE a tabela `migracoes`. A tabela de controle antiga foi
// arquivada pela migração 005 e não é consultada por este arquivo.
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sql, primeiraLinha, comTransacao } from './db.js'

const pasta = join(dirname(fileURLToPath(import.meta.url)), 'migrations')
const apenasStatus = process.argv.includes('--status')
const modoSimulacao = process.argv.includes('--dry-run')

async function controleExiste() {
  const linha = primeiraLinha(
    await sql("SELECT to_regclass('public.migracoes') AS tabela")
  )
  return Boolean(linha?.tabela)
}

// Só cria a tabela de controle quando vai aplicar de verdade. Em --status e
// --dry-run nada é escrito no banco.
async function garantirRegistro() {
  await sql(`CREATE TABLE IF NOT EXISTS migracoes (
    nome text PRIMARY KEY,
    aplicada_em timestamptz NOT NULL DEFAULT now()
  )`)
}

const existeControle = await controleExiste()
if (!apenasStatus && !modoSimulacao) await garantirRegistro()

async function jaAplicada(nome) {
  if (!existeControle) return false
  return Boolean(
    primeiraLinha(await sql('SELECT nome FROM migracoes WHERE nome = $1', [nome]))
  )
}

const arquivos = readdirSync(pasta)
  .filter((nome) => nome.endsWith('.sql'))
  .sort()

if (apenasStatus || modoSimulacao) {
  console.log('Migrações disponíveis:', arquivos.length)
  if (modoSimulacao) console.log('Modo simulação: nenhuma alteração será feita no banco.')
  for (const arquivo of arquivos) {
    const nome = arquivo.replace(/\.sql$/, '')
    const aplicada = await jaAplicada(nome)
    console.log(`- ${nome}: ${aplicada ? 'aplicada' : 'pendente'}`)
  }
  process.exit(0)
}

for (const arquivo of arquivos) {
  const nome = arquivo.replace(/\.sql$/, '')
  if (await jaAplicada(nome)) {
    console.log(` Migração ${nome} já aplicada — pulando.`)
    continue
  }

  const conteudo = readFileSync(join(pasta, arquivo), 'utf8')
  try {
    // A reserva acontece antes do SQL: se outra execução ganhar a corrida, a
    // transação atual não aplica nada. Se o SQL falhar, o rollback desfaz a
    // reserva. Rodar duas vezes nunca reaplica nem duplica registro.
    const aplicou = await comTransacao(async (cliente) => {
      const reserva = await cliente.query(
        'INSERT INTO migracoes (nome) VALUES ($1) ON CONFLICT (nome) DO NOTHING RETURNING nome',
        [nome]
      )
      if (!reserva.rowCount) return false
      await cliente.query(conteudo)
      return true
    })
    console.log(
      aplicou
        ? ` Migração ${nome} aplicada.`
        : ` Migração ${nome} já aplicada — pulando.`
    )
  } catch (erro) {
    console.error(` Falha na migração ${nome}: ${erro?.message ?? erro}`)
    process.exit(1)
  }
}

console.log('Migrações concluídas no Neon.')
process.exit(0)
