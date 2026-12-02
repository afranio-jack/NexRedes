import test from 'node:test'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { envVar, sql } from '../server/db.js'
import { carregarSalas, salvarSalas } from '../server/repositorio.js'

const temBanco = Boolean(envVar('DATABASE_URL'))

function portaComum(numero, sobre = {}) {
  return {
    id: randomUUID(),
    numero,
    estado: 'ativa',
    dispositivoConectado: { tipo: '', nome: '', mac: '', ip: '' },
    pontoRede: { pontoId: null, identificacao: '', local: '' },
    vinculo: null,
    categoriaCabo: '',
    velocidade: 'auto',
    poe: 'desligado',
    historico: [],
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
    quantidadePortas: portas.length,
    posicaoU: 1,
    ipGerencia: '',
    categoriaCaboPadrao: 'Cat6',
    observacoes: '',
    portas,
    ...sobre,
  }
}

test('salvar/carregar preserva portas comuns, vínculo do patch e ponto por id', { skip: !temBanco }, async () => {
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

    const rjA1 = portaComum(1)
    const rjA2 = portaComum(2)
    const rjB1 = portaComum(1)

    const frente = {
      ...portaComum(1),
      lado: 'frente',
      vinculo: { equipamentoId: switchAId, portaId: rjA1.id, lado: null },
    }
    const verso = { ...portaComum(1), lado: 'verso' }
    verso.pontoRede.pontoId = pontoId

    const switchA = equipamento('switch', 'Switch A', [rjA1, rjA2], {
      id: switchAId,
      rackId,
      posicaoU: 1,
    })
    const switchB = equipamento('switch', 'Switch B', [rjB1], {
      id: switchBId,
      rackId,
      posicaoU: 2,
    })
    const patch = equipamento('patch_panel', 'Patch A', [frente, verso], {
      id: ppId,
      rackId,
      posicaoU: 3,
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

    // Portas comuns dos switches continuam intactas (numeração 1..N).
    assert.deepEqual(
      a.portas.map((porta) => porta.numero),
      [1, 2]
    )
    assert.deepEqual(
      b.portas.map((porta) => porta.numero),
      [1]
    )

    // O vínculo do patch panel (frente) é espelhado na porta do switch.
    const frenteSalva = pp.portas.find((porta) => porta.lado === 'frente')
    assert.equal(frenteSalva.vinculo.portaId, rjA1.id)
    const rjA1Salvo = a.portas.find((porta) => porta.id === rjA1.id)
    assert.equal(rjA1Salvo.vinculo.portaId, frente.id)

    // O ponto de rede sobrevive pelo id, com o local preservado.
    const pontoSalvo = salaSalva.pontos.find((item) => item.id === pontoId)
    assert.equal(pontoSalvo.local, 'Secretaria, parede 2')
    const versoSalvo = pp.portas.find((porta) => porta.lado === 'verso')
    assert.equal(versoSalvo.pontoRede.pontoId, pontoId)
    const rjB1Salvo = b.portas.find((porta) => porta.id === rjB1.id)
    assert.equal(rjB1Salvo.pontoRede.pontoId, null)

    // O banco também tem o registro relacional do vínculo do patch panel.
    const vinculos = await sql(
      'SELECT * FROM vinculos_patch WHERE usuario_id = $1',
      [usuarioId]
    )
    assert.equal(vinculos.rowCount, 1)
  } finally {
    await sql('DELETE FROM usuarios WHERE id = $1', [usuarioId])
  }
})
