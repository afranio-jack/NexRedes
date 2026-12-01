import test from 'node:test'
import assert from 'node:assert/strict'
import {
  conflitoDePosicao,
  intervaloDoEquipamento,
  posicoesOcupadasNoRack,
} from '../src/utils/ocupacaoU.js'

function rackDeTeste() {
  return {
    alturaU: 12,
    equipamentos: [
      { id: 'sw-u3', nome: 'Switch U3', posicaoU: 3 },
      { id: 'pp-u5', nome: 'Patch panel U5', posicaoU: 5, alturaU: 2 },
    ],
  }
}

test('equipamento de 1U ocupa somente a própria posição', () => {
  assert.deepEqual(intervaloDoEquipamento({ posicaoU: 3 }), {
    inicio: 3,
    fim: 3,
  })
  const rack = rackDeTeste()
  assert.equal(conflitoDePosicao(rack, 2, 1), null)
  assert.equal(conflitoDePosicao(rack, 3, 1)?.equipamento.id, 'sw-u3')
  assert.equal(conflitoDePosicao(rack, 4, 1), null)
})

test('equipamento de 2U ocupa início até início + altura - 1', () => {
  const rack = rackDeTeste()
  assert.equal(conflitoDePosicao(rack, 5, 1)?.posicao, 5)
  assert.equal(conflitoDePosicao(rack, 6, 1)?.posicao, 6)
  assert.equal(conflitoDePosicao(rack, 7, 1), null)
  assert.deepEqual(posicoesOcupadasNoRack(rack), new Set([3, 5, 6]))
})

test('um novo equipamento de 2U só colide quando o intervalo se sobrepõe', () => {
  const rack = rackDeTeste()
  // U2–U3 encosta no switch em U3.
  assert.equal(conflitoDePosicao(rack, 2, 2)?.posicao, 3)
  // U1–U2 fica livre.
  assert.equal(conflitoDePosicao(rack, 1, 2), null)
  // U4–U5 encosta no patch panel de 2U em U5.
  assert.equal(conflitoDePosicao(rack, 4, 2)?.posicao, 5)
})

test('edição ignora o próprio equipamento', () => {
  const rack = rackDeTeste()
  assert.equal(conflitoDePosicao(rack, 3, 1, 'sw-u3'), null)
  assert.equal(conflitoDePosicao(rack, 5, 1, 'pp-u5'), null)
  assert.deepEqual(posicoesOcupadasNoRack(rack, 'pp-u5'), new Set([3]))
})

test('posição inválida não gera colisão falsa', () => {
  const rack = rackDeTeste()
  assert.equal(conflitoDePosicao(rack, 0, 1), null)
  assert.equal(conflitoDePosicao(rack, Number.NaN, 1), null)
})
