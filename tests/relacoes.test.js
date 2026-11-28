import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { envVar, sql } from '../server/db.js'
import { carregarSalas, salvarSalas } from '../server/repositorio.js'

const temBanco = Boolean(envVar('DATABASE_URL'))

function portaRj45(numero, sobre = {}) {
  return {
    id: randomUUID(),
    numero,
    sfp: false,
    estado: 'ativa',
    dispositivoConectado: { tipo: '', nome: '', mac: '', ip: '' },
    pontoRede: { pontoId: null, identificacao: '', local: '' },
    vinculo: null,
    conexaoSwitch: null,
    categoriaCabo: '',
    velocidade: 'auto',
    poe: 'desligado',
    historico: [],
    ...sobre,
  }
}

function slotSfp(numero, sobre = {}) {
  return {
    ...portaRj45(numero, {}),
    sfp: true,
    padraoSlot: 'sfp_plus',
    modulo: {
      presente: true,
      tipo: 'dac',
      velocidade: '10gbps',
      conector: '',
      alcance: '',
    },
    ...sobre,
  }
}

function equipamento(tipo, nome, portas, sobre = {}) {
  return {
    id: randomUUID(),
    rackId: null,
    tipo,
    nome,
    modelo: '',
    quantidadePortas: tipo === 'switch' ? 2 : 2,
    quantidadeSlotsSfp: tipo === 'switch' ? 2 : 0,
    posicaoU: 1,
    ipGerencia: '',
    categoriaCaboPadrao: 'Cat6',
    observacoes: '',
    portas,
    ...sobre,
  }
}

test('salvar/carregar preserva slots, conexão SFP, vínculo do patch e ponto por id', { skip: !temBanco }, async () => {
  const usuarioId = randomUUID()
  const login = `teste${randomUUID().slice(0, 8)}`
  try {
    await sql(
      `INSERT INTO usuarios (id, nome, nome_usuario, email, senha_hash)
       VALUES ($1, $2, $3, $4, 'x')`,
      [usuarioId, 'Teste', login, `${login}@teste.local`]
    )

    const salaId = randomUUID()
    const rackId = randomUUID()
    const switchAId = randomUUID()
    const switchBId = randomUUID()
    const ppId = randomUUID()
    const pontoId = randomUUID()

    const rjA = portaRj45(1)
    const slotA = slotSfp(1)
    const rjB = portaRj45(1)
    const slotB = slotSfp(1)

    slotA.conexaoSwitch = {
      portaId: slotB.id,
      equipamentoId: switchBId,
      nomeSwitch: 'Switch B',
      numeroSlot: 1,
    }
    slotB.conexaoSwitch = {
      portaId: slotA.id,
      equipamentoId: switchAId,
      nomeSwitch: 'Switch A',
      numeroSlot: 1,
    }

    const frente = {
      ...portaRj45(1),
      lado: 'frente',
      vinculo: { equipamentoId: switchAId, portaId: rjA.id, lado: null },
    }
    const verso = { ...portaRj45(1), lado: 'verso' }
    verso.pontoRede.pontoId = pontoId

    const switchA = equipamento('switch', 'Switch A', [rjA, slotA], {
      id: switchAId,
      rackId,
      posicaoU: 1,
    })
    const switchB = equipamento('switch', 'Switch B', [rjB, slotB], {
      id: switchBId,
      rackId,
      posicaoU: 2,
    })
    const patch = equipamento('patch_panel', 'Patch A', [frente, verso], {
      id: ppId,
      rackId,
      posicaoU: 3,
      quantidadePortas: 2,
      quantidadeSlotsSfp: 0,
    })

    const sala = {
      id: salaId,
      nome: 'Sala teste',
      codigo: 'TESTE',
      tipo: 'Laboratório',
      cor: 'azul',
      icone: 'rede',
      racks: [
        {
          id: rackId,
          salaId,
          nome: 'Rack teste',
          alturaU: 12,
          equipamentos: [switchA, switchB, patch],
        },
      ],
      pontos: [
        {
          id: pontoId,
          salaId,
          identificacao: 'PR-01-01',
          local: 'Secretaria, parede 2',
          categoriaCabo: 'Cat6',
          portaPatchPanelId: verso.id,
          portaSwitchId: null,
        },
      ],
      pontosRede: [],
      equipamentos: [],
      falhas: [],
    }

    await salvarSalas(usuarioId, [sala])
    const carregadas = await carregarSalas(usuarioId, login)
    const salaSalva = carregadas.find((item) => item.id === salaId)
    assert.ok(salaSalva)

    const equip = salaSalva.racks[0].equipamentos
    const a = equip.find((item) => item.id === switchAId)
    const b = equip.find((item) => item.id === switchBId)
    const pp = equip.find((item) => item.id === ppId)

    const slotASalvo = a.portas.find((porta) => porta.sfp)
    const slotBSalvo = b.portas.find((porta) => porta.sfp)
    assert.equal(slotASalvo.conexaoSwitch.portaId, slotB.id)
    assert.equal(slotBSalvo.conexaoSwitch.portaId, slotA.id)
    assert.equal(slotASalvo.modulo.velocidade, '10gbps')

    const frenteSalva = pp.portas.find((porta) => porta.lado === 'frente')
    assert.equal(frenteSalva.vinculo.portaId, rjA.id)
    const rjASalvo = a.portas.find((porta) => !porta.sfp)
    assert.equal(rjASalvo.vinculo.portaId, frente.id)

    const pontoSalvo = salaSalva.pontos.find((item) => item.id === pontoId)
    assert.equal(pontoSalvo.local, 'Secretaria, parede 2')
    const rjBSalvo = b.portas.find((porta) => !porta.sfp)
    assert.equal(pp.portas.find((porta) => porta.lado === 'verso').pontoRede.pontoId, pontoId)
    assert.equal(rjBSalvo.pontoRede.pontoId, null)

    // O banco também tem os registros relacionais.
    const conexoes = await sql('SELECT * FROM conexoes_switch WHERE usuario_id = $1', [usuarioId])
    const vinculos = await sql('SELECT * FROM vinculos_patch WHERE usuario_id = $1', [usuarioId])
    const slots = await sql('SELECT * FROM sfp_slots WHERE usuario_id = $1', [usuarioId])
    assert.equal(conexoes.rowCount, 1)
    assert.equal(vinculos.rowCount, 1)
    assert.equal(slots.rowCount, 2)
  } finally {
    await sql('DELETE FROM usuarios WHERE id = $1', [usuarioId])
  }
})
