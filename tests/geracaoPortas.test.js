import test from 'node:test'
import assert from 'node:assert/strict'
import { gerarPortas, slotsSfpDoEquipamento } from '../src/utils/geracaoPortas.js'

test('switch gera todas as portas RJ45 a partir do valor atual do formulário', () => {
  // O select devolve texto ("48"), como acontece no navegador.
  const portas = gerarPortas({
    tipo: 'switch',
    quantidadePortas: '48',
    quantidadeSlotsSfp: '4',
  })

  const rj45 = portas.filter((porta) => !porta.sfp)
  const sfp = portas.filter((porta) => porta.sfp)

  assert.equal(rj45.length, 48)
  assert.equal(sfp.length, 4)
  assert.deepEqual(
    rj45.map((porta) => porta.numero),
    Array.from({ length: 48 }, (_, indice) => indice + 1)
  )
  assert.deepEqual(
    sfp.map((porta) => porta.numero),
    [1, 2, 3, 4]
  )
  assert.equal(new Set(portas.map((porta) => porta.id)).size, portas.length)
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
})

test('slots SFP usam o campo atual e aceitam o legado quantidadeUplink', () => {
  assert.equal(slotsSfpDoEquipamento({ quantidadeSlotsSfp: '6' }), 6)
  assert.equal(slotsSfpDoEquipamento({ quantidadeUplink: '2' }), 2)
  assert.equal(slotsSfpDoEquipamento({ quantidadeSlotsSfp: 0 }), 0)
  assert.equal(slotsSfpDoEquipamento({}), 0)
})
