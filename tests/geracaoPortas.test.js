import test from 'node:test'
import assert from 'node:assert/strict'
import { gerarPortas } from '../src/utils/geracaoPortas.js'

// O select do navegador devolve texto ("48"); a geração deve funcionar igual.
for (const quantidade of [8, 16, 24, 48]) {
  test(`switch com ${quantidade} portas gera a numeração 1..${quantidade}`, () => {
    const portas = gerarPortas({
      tipo: 'switch',
      quantidadePortas: String(quantidade),
    })

    assert.equal(portas.length, quantidade)
    assert.deepEqual(
      portas.map((porta) => porta.numero),
      Array.from({ length: quantidade }, (_, indice) => indice + 1)
    )
    assert.ok(portas.every((porta) => porta.lado === null))
    assert.ok(portas.every((porta) => !('sfp' in porta)))
    assert.equal(new Set(portas.map((porta) => porta.id)).size, portas.length)
  })
}

test('switch ignora campos legados de slots/uplink e gera só as portas comuns', () => {
  const portas = gerarPortas({
    tipo: 'switch',
    quantidadePortas: '24',
    quantidadeSlotsSfp: '4',
    quantidadeUplink: '2',
  })

  assert.equal(portas.length, 24)
  assert.deepEqual(
    portas.map((porta) => porta.numero),
    Array.from({ length: 24 }, (_, indice) => indice + 1)
  )
  assert.ok(portas.every((porta) => !('sfp' in porta)))
})

test('patch panel gera frente e verso com a quantidade escolhida e a categoria do cabo', () => {
  const portas = gerarPortas({
    tipo: 'patch_panel',
    quantidadePortas: '24',
    categoriaCaboPadrao: 'Cat6',
  })

  const frente = portas.filter((porta) => porta.lado === 'frente')
  const verso = portas.filter((porta) => porta.lado === 'verso')

  assert.equal(portas.length, 48)
  assert.equal(frente.length, 24)
  assert.equal(verso.length, 24)
  assert.deepEqual(
    frente.map((porta) => porta.numero),
    Array.from({ length: 24 }, (_, indice) => indice + 1)
  )
  assert.deepEqual(
    verso.map((porta) => porta.numero),
    frente.map((porta) => porta.numero)
  )
  assert.ok(portas.every((porta) => porta.categoriaCabo === 'Cat6'))
  assert.ok(portas.every((porta) => !('sfp' in porta)))
})
