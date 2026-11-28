import test from 'node:test'
import assert from 'node:assert/strict'
import { envVar, sql, primeiraLinha } from '../server/db.js'

const temBanco = Boolean(envVar('DATABASE_URL'))

test('migração 009 cria as tabelas e colunas do modelo relacional', { skip: !temBanco }, async () => {
  const tabelas = await sql(`
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_name IN ('sfp_slots', 'conexoes_switch', 'vinculos_patch')
  `)
  assert.deepEqual(
    linhasOrdenadas(tabelas, (linha) => linha.table_name),
    ['conexoes_switch', 'sfp_slots', 'vinculos_patch']
  )

  const colunas = await sql(`
    SELECT table_name, column_name
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND (
        (table_name = 'pontos_rede' AND column_name = 'local')
        OR (table_name IN ('switch_portas', 'patch_panel_portas') AND column_name = 'ponto_id')
      )
    ORDER BY table_name, column_name
  `)
  assert.deepEqual(
    linhasOrdenadas(colunas, (linha) => `${linha.table_name}.${linha.column_name}`),
    [
      'patch_panel_portas.ponto_id',
      'pontos_rede.local',
      'switch_portas.ponto_id',
    ]
  )
})

test('migração 009 registra os índices únicos parciais das portas', { skip: !temBanco }, async () => {
  const indice = await sql(`
    SELECT indexdef
    FROM pg_indexes
    WHERE schemaname = 'public' AND indexname = 'switch_portas_ponto_id_uniq'
  `)
  assert.match(primeiraLinha(indice)?.indexdef ?? '', /WHERE \(ponto_id IS NOT NULL\)/)
})

function linhasOrdenadas(resultado, extrair) {
  return (resultado.rows ?? []).map(extrair).sort()
}
