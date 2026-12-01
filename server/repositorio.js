// Repositório central do NexRedes.
//
// O front continua trabalhando com o objeto aninhado em camelCase (salas →
// racks → equipamentos → portas, pontos, falhas). Este módulo é o único lugar
// que conhece os nomes das tabelas/colunas normalizadas: ele monta o objeto do
// front na leitura e desmonta na gravação. Todas as consultas são
// parametrizadas e sempre filtram por usuario_id (vindo da sessão).

import { randomUUID } from 'node:crypto'
import { sql, linhas, primeiraLinha, comTransacao } from './db.js'

// ---------------------------------------------------------------------------
// Utilidades
// ---------------------------------------------------------------------------

function erroHttp(status, mensagem) {
  const erro = new Error(mensagem)
  erro.status = status
  return erro
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

function texto(valor, padrao = '') {
  if (valor === null || valor === undefined) return padrao
  return String(valor).trim()
}

// Colunas opcionais do slot SFP guardam null quando o módulo não está presente.
function nuloSeVazio(valor) {
  const limpo = texto(valor)
  return limpo ? limpo : null
}

function inteiro(valor, padrao = 0) {
  const numero = Number(valor)
  return Number.isInteger(numero) ? numero : padrao
}

function booleano(valor) {
  return valor === true || valor === 1 || valor === '1' || valor === 'sim'
}

function lista(valor) {
  return Array.isArray(valor) ? valor : []
}

function objeto(valor) {
  return valor && typeof valor === 'object' && !Array.isArray(valor)
    ? valor
    : {}
}

function jsonValor(valor, padrao) {
  if (valor === null || valor === undefined) return padrao
  if (typeof valor === 'string') {
    try {
      return JSON.parse(valor)
    } catch {
      return padrao
    }
  }
  return valor
}

function umDe(valor, permitidos, padrao) {
  return permitidos.includes(valor) ? valor : padrao
}

function uuid(valor, mensagem = 'Identificador inválido') {
  const id = texto(valor)
  if (!UUID_REGEX.test(id)) throw erroHttp(400, mensagem)
  return id.toLowerCase()
}

function paraISO(valor) {
  if (!valor) return null
  if (valor instanceof Date) return valor.toISOString()
  const data = new Date(valor)
  return Number.isNaN(data.getTime()) ? null : data.toISOString()
}

function instanteOuNull(valor) {
  if (!valor) return null
  const data = new Date(valor)
  return Number.isNaN(data.getTime()) ? null : data
}

function dataParaISO(valor) {
  if (!valor) return ''
  if (valor instanceof Date) return valor.toISOString().slice(0, 10)
  return String(valor).slice(0, 10)
}

function dataOuNull(valor) {
  const bruto = texto(valor)
  if (!bruto) return null
  if (/^\d{4}-\d{2}-\d{2}$/.test(bruto)) return bruto
  const data = new Date(bruto)
  return Number.isNaN(data.getTime()) ? null : data.toISOString().slice(0, 10)
}

function hojeISO() {
  return new Date().toISOString().slice(0, 10)
}

// Quantidades vindas da tela chegam como texto nos selects. Aqui elas são
// convertidas e validadas antes de tocar no banco.
function quantidadeInteira(valor, nome, minimo, maximo) {
  const numero = Number(valor)
  if (!Number.isInteger(numero) || numero < minimo || numero > maximo) {
    throw erroHttp(400, `${nome}: informe um número inteiro entre ${minimo} e ${maximo}.`)
  }
  return numero
}

// Validação no servidor da coerência módulo × padrão do slot.
function validarModuloSlot(padraoSlot, modulo) {
  if (modulo.estado !== 'com_modulo') return
  if (!TIPOS_MODULO_SFP.includes(modulo.tipo) || !modulo.tipo) {
    throw erroHttp(400, 'Escolha o tipo do módulo SFP instalado.')
  }
  if (!VELOCIDADES_MODULO_SFP.includes(modulo.velocidade) || !modulo.velocidade) {
    throw erroHttp(400, 'Escolha a velocidade do módulo SFP instalado.')
  }
  if (Gbps_MODULO_SFP[modulo.velocidade] > MAX_GBPS_SLOT_SFP[padraoSlot]) {
    throw erroHttp(400, 'A velocidade do módulo SFP não pode passar do padrão do slot.')
  }
  const tiposFibra = ['fibra_multimodo_sx', 'fibra_monomodo_lx_lr', 'aoc']
  if (tiposFibra.includes(modulo.tipo) && !modulo.conector) {
    throw erroHttp(400, 'Escolha o conector do módulo de fibra.')
  }
}

const TIPOS_SALA = [
  'Administrativo',
  'Sala de aula',
  'Laboratório',
  'Sala de hardware/CPD',
  'Outro',
]
const CORES_SALA = ['azul', 'roxo', 'verde', 'laranja', 'vermelho']
const ICONES_SALA = [
  'predio',
  'servidor',
  'usuarios',
  'equipe',
  'financas',
  'rede',
  'casa',
  'grafico',
]
const GRAVIDADES = ['baixa', 'atencao', 'critica']
const STATUS_FALHA = ['aberta', 'em_andamento', 'resolvida']
const ESTADOS_PORTA = ['ativa', 'desativada', 'reservada']
const TIPOS_DISPOSITIVO = [
  '',
  'computador',
  'impressora',
  'access_point',
  'camera',
  'telefone',
  'outro',
]
const VELOCIDADES = ['auto', '10/100', '1gbps', '2.5gbps', '10gbps']
const MODOS_POE = ['desligado', 'poe', 'poe+', 'poe++']
const RESULTADOS_TESTE = ['SEM_TESTE', 'PASS', 'FAIL']
const MAPAS_FIOS = ['', 'OK', 'Falha']
const TIPOS_PORTA_SWITCH = ['normal', 'sfp']
const QTD_SLOTS_SFP = [0, 2, 4, 6, 8]
const PADROES_SLOT_SFP = ['sfp', 'sfp_plus', 'sfp28']
const ESTADOS_MODULO_SFP = ['vazio', 'com_modulo']
const TIPOS_MODULO_SFP = [
  '',
  'fibra_multimodo_sx',
  'fibra_monomodo_lx_lr',
  'cobre_rj45',
  'dac',
  'aoc',
]
const VELOCIDADES_MODULO_SFP = ['', '1gbps', '10gbps', '25gbps']
const CONECTORES_MODULO_SFP = ['', 'LC', 'LC Duplex', 'SC']
const Gbps_MODULO_SFP = {
  '1gbps': 1,
  '10gbps': 10,
  '25gbps': 25,
}
const MAX_GBPS_SLOT_SFP = {
  sfp: 1,
  sfp_plus: 10,
  sfp28: 25,
}
const TIPOS_EQUIPAMENTO_SALA = [
  'Máquina',
  'Roteador',
  'Access point',
  'Servidor',
  'Outro',
  'Switch',
  'Patch panel',
  'Rack',
]

// ---------------------------------------------------------------------------
// Leitura — salas
// ---------------------------------------------------------------------------

function portaDeLinha(linha, ladoPadrao = null) {
  const pontoId = linha.ponto_id || null
  return {
    id: linha.id,
    numero: linha.numero,
    lado: linha.lado ?? ladoPadrao,
    // `uplink` é o valor legado, convertido para `sfp` pela migração 008.
    sfp: linha.tipo === 'sfp' || linha.tipo === 'uplink',
    nome: linha.nome,
    estado: linha.estado,
    dispositivoConectado: {
      tipo: linha.dispositivo_tipo,
      nome: linha.dispositivo_nome,
      mac: linha.dispositivo_mac,
      ip: linha.dispositivo_ip,
    },
    pontoRede: {
      // A coluna ponto_id é a fonte da verdade. Identificação e local vêm
      // do JOIN com pontos_rede; o texto antigo só serve como fallback.
      pontoId,
      identificacao:
        (pontoId && linha.ponto_identificacao) ||
        linha.ponto_rede_identificacao ||
        '',
      local:
        (pontoId && linha.ponto_local) || linha.ponto_rede_local || '',
    },
    vinculo: null,
    conexaoSwitch: null,
    categoriaCabo: linha.categoria_cabo,
    comprimentoM: linha.comprimento_m,
    velocidade: linha.velocidade,
    poe: linha.poe,
    vlanNativa: linha.vlan_nativa,
    vlansPermitidas: linha.vlans_permitidas,
    uplink: { ativo: linha.uplink_ativo, destino: linha.uplink_destino },
    padraoSlot: linha.padrao_slot || 'sfp',
    modulo: {
      presente: linha.modulo_estado === 'com_modulo',
      tipo: linha.modulo_tipo || '',
      velocidade: linha.modulo_velocidade || '',
      conector: linha.modulo_conector || '',
      alcance: linha.modulo_alcance || '',
    },
    ultimoTeste: linha.ultimo_teste,
    dataUltimoTeste: paraISO(linha.data_ultimo_teste),
    falhaId: linha.falha_id,
    observacao: linha.observacao,
    historico: jsonValor(linha.historico, []),
  }
}

function equipamentoDeLinha(linha, tipo) {
  return {
    id: linha.id,
    rackId: linha.rack_id,
    tipo,
    nome: linha.nome,
    modelo: linha.modelo,
    quantidadePortas: linha.quantidade_portas,
    quantidadeSlotsSfp:
      tipo === 'switch'
        ? (linha.quantidade_slots_sfp ?? linha.quantidade_uplinks ?? 0)
        : 0,
    posicaoU: linha.posicao_u,
    ipGerencia: linha.endereco_ip,
    categoriaCaboPadrao: tipo === 'patch_panel' ? linha.categoria_cabo : '',
    observacoes: linha.observacoes,
    fabricante: linha.fabricante || '',
    numeroSerie: linha.numero_serie || '',
    mac: linha.mac || '',
    dataAquisicao: dataParaISO(linha.data_aquisicao),
    garantia: dataParaISO(linha.garantia),
    atualizadoEm: paraISO(linha.atualizado_em),
    portas: [],
  }
}

export async function carregarSalas(usuarioId, username) {
  const [
    resultadoSalas,
    resultadoRacks,
    resultadoSwitches,
    resultadoPatchPanels,
    resultadoSwitchPortas,
    resultadoPatchPanelPortas,
    resultadoPontos,
    resultadoFalhas,
    resultadoEquipamentos,
    resultadoConexoes,
    resultadoVinculosPatch,
  ] = await Promise.all([
    sql('SELECT * FROM salas WHERE usuario_id = $1 ORDER BY criado_em, id', [usuarioId]),
    sql('SELECT * FROM racks WHERE usuario_id = $1 ORDER BY criado_em, id', [usuarioId]),
    sql('SELECT * FROM switches WHERE usuario_id = $1 ORDER BY posicao_u, id', [usuarioId]),
    sql('SELECT * FROM patch_panels WHERE usuario_id = $1 ORDER BY posicao_u, id', [usuarioId]),
    sql(
      `SELECT p.*, pr.identificacao AS ponto_identificacao, pr.local AS ponto_local
       FROM switch_portas p
       LEFT JOIN pontos_rede pr ON pr.id = p.ponto_id AND pr.usuario_id = p.usuario_id
       WHERE p.usuario_id = $1 ORDER BY p.numero, p.id`,
      [usuarioId]
    ),
    sql(
      `SELECT p.*, pr.identificacao AS ponto_identificacao, pr.local AS ponto_local
       FROM patch_panel_portas p
       LEFT JOIN pontos_rede pr ON pr.id = p.ponto_id AND pr.usuario_id = p.usuario_id
       WHERE p.usuario_id = $1 ORDER BY p.numero, p.lado, p.id`,
      [usuarioId]
    ),
    sql('SELECT * FROM pontos_rede WHERE usuario_id = $1 ORDER BY criado_em, id', [usuarioId]),
    sql('SELECT * FROM falhas WHERE usuario_id = $1 ORDER BY criado_em, id', [usuarioId]),
    sql('SELECT * FROM equipamentos_sala WHERE usuario_id = $1 ORDER BY criado_em, id', [usuarioId]),
    sql('SELECT * FROM conexoes_switch WHERE usuario_id = $1', [usuarioId]),
    sql('SELECT * FROM vinculos_patch WHERE usuario_id = $1', [usuarioId]),
  ])

  const salasPorId = new Map()
  const salas = linhas(resultadoSalas).map((linha) => {
    const sala = {
      id: linha.id,
      usuario: username,
      nome: linha.nome,
      codigo: linha.identificacao,
      tipo: linha.tipo,
      cor: linha.cor,
      icone: linha.icone,
      responsavel: linha.responsavel,
      observacoes: linha.observacoes,
      predio: linha.predio,
      andar: linha.andar,
      descricaoLocalizacao: linha.descricao_localizacao,
      quantidadeMaquinas: linha.quantidade_maquinas,
      tiposMaquinas: linha.tipos_maquinas,
      racks: [],
      pontos: [],
      pontosRede: [],
      equipamentos: [],
      falhas: [],
      criadoEm: paraISO(linha.criado_em),
      atualizadoEm: paraISO(linha.atualizado_em),
    }
    salasPorId.set(sala.id, sala)
    return sala
  })

  const racksPorId = new Map()
  for (const linha of linhas(resultadoRacks)) {
    const sala = salasPorId.get(linha.sala_id)
    if (!sala) continue
    const rack = {
      id: linha.id,
      salaId: linha.sala_id,
      nome: linha.nome,
      alturaU: linha.altura_u,
      localizacao: linha.localizacao_na_sala,
      observacoes: linha.observacoes,
      equipamentos: [],
    }
    racksPorId.set(rack.id, rack)
    sala.racks.push(rack)
  }

  const equipamentosPorId = new Map()
  const switchPorId = new Map()
  const patchPanelPorId = new Map()

  for (const linha of linhas(resultadoSwitches)) {
    const rack = racksPorId.get(linha.rack_id)
    if (!rack) continue
    const equipamento = equipamentoDeLinha(linha, 'switch')
    equipamentosPorId.set(equipamento.id, equipamento)
    switchPorId.set(equipamento.id, equipamento)
    rack.equipamentos.push(equipamento)
  }
  for (const linha of linhas(resultadoPatchPanels)) {
    const rack = racksPorId.get(linha.rack_id)
    if (!rack) continue
    const equipamento = equipamentoDeLinha(linha, 'patch_panel')
    equipamentosPorId.set(equipamento.id, equipamento)
    patchPanelPorId.set(equipamento.id, equipamento)
    rack.equipamentos.push(equipamento)
  }

  const portaSwitchPorId = new Map()
  const portaPatchPanelPorId = new Map()
  const switchIdPorPorta = new Map()
  const patchPanelIdPorPorta = new Map()
  const portaSwitchPorPontoId = new Map()
  const portaPatchPorPontoId = new Map()

  for (const linha of linhas(resultadoSwitchPortas)) {
    const equipamento = switchPorId.get(linha.switch_id)
    if (!equipamento) continue
    const porta = portaDeLinha(linha, null)
    equipamento.portas.push(porta)
    portaSwitchPorId.set(porta.id, porta)
    switchIdPorPorta.set(porta.id, equipamento.id)
    if (linha.ponto_id) portaSwitchPorPontoId.set(linha.ponto_id, porta)
  }
  for (const linha of linhas(resultadoPatchPanelPortas)) {
    const equipamento = patchPanelPorId.get(linha.patch_panel_id)
    if (!equipamento) continue
    const porta = portaDeLinha(linha, 'frente')
    equipamento.portas.push(porta)
    portaPatchPanelPorId.set(porta.id, porta)
    patchPanelIdPorPorta.set(porta.id, equipamento.id)
    if (linha.ponto_id) portaPatchPorPontoId.set(linha.ponto_id, porta)
  }

  // Vínculo frente do patch panel ↔ porta do switch (armazenado só na frente).
  for (const linha of linhas(resultadoPatchPanelPortas)) {
    if (!linha.switch_porta_id) continue
    const frente = portaPatchPanelPorId.get(linha.id)
    const portaSwitch = portaSwitchPorId.get(linha.switch_porta_id)
    const patchPanel = patchPanelPorId.get(linha.patch_panel_id)
    const switchEquipamento = portaSwitch
      ? switchPorId.get(switchIdPorPorta.get(portaSwitch.id))
      : null
    if (!frente || !portaSwitch || !patchPanel || !switchEquipamento) continue
    frente.vinculo = {
      equipamentoId: switchEquipamento.id,
      portaId: portaSwitch.id,
      lado: null,
    }
    portaSwitch.vinculo = {
      equipamentoId: patchPanel.id,
      portaId: frente.id,
      lado: 'frente',
    }
  }

  // Vínculos do patch panel: a tabela vinculos_patch é a fonte da verdade.
  // A coluna antiga switch_porta_id continua sendo gravada para compatibilidade.
  for (const linha of linhas(resultadoVinculosPatch)) {
    const frente = portaPatchPanelPorId.get(linha.porta_patch_id)
    const portaSwitch = portaSwitchPorId.get(linha.porta_switch_id)
    const patchPanel = frente
      ? patchPanelPorId.get(patchPanelIdPorPorta.get(frente.id))
      : null
    const switchEquipamento = portaSwitch
      ? switchPorId.get(switchIdPorPorta.get(portaSwitch.id))
      : null
    if (!frente || !portaSwitch || !patchPanel || !switchEquipamento) continue
    frente.vinculo = {
      equipamentoId: switchEquipamento.id,
      portaId: portaSwitch.id,
      lado: null,
    }
    portaSwitch.vinculo = {
      equipamentoId: patchPanel.id,
      portaId: frente.id,
      lado: 'frente',
    }
  }

  // Conexões entre slots SFP: um registro aparece nos dois lados.
  for (const linha of linhas(resultadoConexoes)) {
    const portaA = portaSwitchPorId.get(linha.porta_a_id)
    const portaB = portaSwitchPorId.get(linha.porta_b_id)
    const switchA = portaA ? switchPorId.get(switchIdPorPorta.get(portaA.id)) : null
    const switchB = portaB ? switchPorId.get(switchIdPorPorta.get(portaB.id)) : null
    if (!portaA || !portaB || !switchA || !switchB) continue
    portaA.conexaoSwitch = {
      id: linha.id,
      portaId: portaB.id,
      equipamentoId: switchB.id,
      nomeSwitch: switchB.nome,
      numeroSlot: portaB.numero,
    }
    portaB.conexaoSwitch = {
      id: linha.id,
      portaId: portaA.id,
      equipamentoId: switchA.id,
      nomeSwitch: switchA.nome,
      numeroSlot: portaA.numero,
    }
  }

  // Pontos: o vínculo com o verso e com a porta do switch é armazenado no
  // próprio ponto; as marcas `pontoRede` das portas são derivadas dele.
  for (const linha of linhas(resultadoPontos)) {
    const sala = salasPorId.get(linha.sala_id)
    if (!sala) continue
    // ponto_id é a fonte da verdade; os ponteiros antigos do ponto são
    // usados apenas quando o vínculo ainda não foi migrado.
    const verso = linha.patch_panel_porta_id
      ? portaPatchPanelPorId.get(linha.patch_panel_porta_id)
      : portaPatchPorPontoId.get(linha.id) || null
    const portaSwitch = linha.switch_porta_id
      ? portaSwitchPorId.get(linha.switch_porta_id)
      : portaSwitchPorPontoId.get(linha.id) || null
    const patchPanel = verso
      ? patchPanelPorId.get(patchPanelIdPorPorta.get(verso.id))
      : null
    const switchEquipamento = portaSwitch
      ? switchPorId.get(switchIdPorPorta.get(portaSwitch.id))
      : null
    const ponto = {
      id: linha.id,
      identificacao: linha.identificacao,
      local: linha.local || '',
      salaId: linha.sala_id,
      patchPanelId: patchPanel?.id ?? null,
      portaPatchPanelId: verso?.id ?? null,
      portaPatchPanel: verso?.numero ?? null,
      switchId: switchEquipamento?.id ?? null,
      portaSwitchId: portaSwitch?.id ?? null,
      portaSwitch: portaSwitch?.numero ?? null,
      categoriaCabo: linha.categoria_cabo,
      observacoes: linha.observacoes,
      criadoEm: paraISO(linha.criado_em),
    }
    sala.pontos.push(ponto)
    if (verso && !verso.pontoRede.pontoId) verso.pontoRede.pontoId = ponto.id
    if (portaSwitch && !portaSwitch.pontoRede.pontoId) {
      portaSwitch.pontoRede.pontoId = ponto.id
    }
    sala.pontosRede.push({
      id: ponto.id,
      identificacao: ponto.identificacao,
      patchPanelPorta: verso
        ? `${patchPanel?.nome || 'Patch panel'} / porta ${verso.numero}`
        : '',
      portaSwitch: portaSwitch
        ? `${switchEquipamento?.nome || 'Switch'} / porta ${portaSwitch.numero}`
        : '',
      categoriaCabo: ponto.categoriaCabo,
      observacao: ponto.observacoes,
    })
  }

  for (const linha of linhas(resultadoFalhas)) {
    const sala = salasPorId.get(linha.sala_id)
    if (!sala) continue
    sala.falhas.push({
      id: linha.id,
      alvo: linha.alvo,
      descricao: linha.descricao,
      dataIdentificacao: dataParaISO(linha.data_identificacao),
      gravidade: linha.gravidade,
      status: linha.status,
      historicoManutencao: jsonValor(linha.historico_manutencao, []),
      criadoEm: paraISO(linha.criado_em),
      atualizadoEm: paraISO(linha.atualizado_em),
    })
  }

  for (const linha of linhas(resultadoEquipamentos)) {
    const sala = salasPorId.get(linha.sala_id)
    if (!sala) continue
    sala.equipamentos.push({
      id: linha.id,
      tipo: linha.tipo,
      nome: linha.nome,
      fabricante: linha.fabricante,
      modelo: linha.modelo,
      numeroSerie: linha.numero_serie,
      ip: linha.ip,
      mac: linha.mac,
      vlan: linha.vlan,
      dataAquisicao: dataParaISO(linha.data_aquisicao),
      garantia: dataParaISO(linha.garantia),
      observacao: linha.observacao,
      atualizadoEm: paraISO(linha.atualizado_em),
    })
  }

  return salas
}

// ---------------------------------------------------------------------------
// Gravação — salas
// ---------------------------------------------------------------------------

function montarUpsert(tabela, colunas, atualizaveis) {
  const placeholders = colunas.map((_, indice) => `$${indice + 1}`)
  const sets = (
    atualizaveis || colunas.filter((coluna) => coluna !== 'id' && coluna !== 'criado_em')
  ).map((coluna) => `${coluna} = EXCLUDED.${coluna}`)
  return `INSERT INTO ${tabela} (${colunas.join(', ')})
    VALUES (${placeholders.join(', ')})
    ON CONFLICT (id) DO UPDATE SET ${sets.join(', ')}
    WHERE ${tabela}.usuario_id = EXCLUDED.usuario_id`
}

async function executarUpsert(cliente, sqlUpsert, valores) {
  const resultado = await cliente.query(sqlUpsert, valores)
  if (resultado.rowCount === 0) throw erroHttp(404, 'Registro não encontrado')
}

async function garantirSemColisao(cliente, tabela, ids, usuarioId) {
  if (ids.length === 0) return
  const resultado = await cliente.query(
    `SELECT 1 FROM ${tabela} WHERE id = ANY($1::uuid[]) AND usuario_id <> $2 LIMIT 1`,
    [ids, usuarioId]
  )
  if (resultado.rowCount > 0) throw erroHttp(404, 'Registro não encontrado')
}

async function excluirAusentes(cliente, tabela, ids, usuarioId) {
  await cliente.query(
    `DELETE FROM ${tabela} WHERE usuario_id = $1 AND NOT (id = ANY($2::uuid[]))`,
    [usuarioId, ids]
  )
}

const COLUNAS_SALA = [
  'id',
  'usuario_id',
  'nome',
  'identificacao',
  'tipo',
  'cor',
  'icone',
  'responsavel',
  'predio',
  'andar',
  'descricao_localizacao',
  'quantidade_maquinas',
  'tipos_maquinas',
  'observacoes',
  'criado_em',
]
const COLUNAS_FALHA = [
  'id',
  'usuario_id',
  'sala_id',
  'alvo',
  'descricao',
  'data_identificacao',
  'gravidade',
  'status',
  'historico_manutencao',
  'criado_em',
]
const COLUNAS_EQUIPAMENTO_SALA = [
  'id',
  'usuario_id',
  'sala_id',
  'tipo',
  'nome',
  'fabricante',
  'modelo',
  'numero_serie',
  'ip',
  'mac',
  'vlan',
  'data_aquisicao',
  'garantia',
  'observacao',
  'criado_em',
]
const COLUNAS_RACK = [
  'id',
  'usuario_id',
  'sala_id',
  'nome',
  'altura_u',
  'localizacao_na_sala',
  'observacoes',
  'criado_em',
]
const COLUNAS_SWITCH = [
  'id',
  'usuario_id',
  'rack_id',
  'nome',
  'marca',
  'modelo',
  'quantidade_portas',
  'quantidade_slots_sfp',
  'posicao_u',
  'endereco_ip',
  'observacoes',
  'fabricante',
  'numero_serie',
  'mac',
  'data_aquisicao',
  'garantia',
  'criado_em',
]
const COLUNAS_PATCH_PANEL = [
  'id',
  'usuario_id',
  'rack_id',
  'nome',
  'modelo',
  'quantidade_portas',
  'categoria_cabo',
  'posicao_u',
  'observacoes',
  'fabricante',
  'numero_serie',
  'mac',
  'data_aquisicao',
  'garantia',
  'criado_em',
]
const COLUNAS_SWITCH_PORTA = [
  'id',
  'usuario_id',
  'switch_id',
  'numero',
  'tipo',
  'nome',
  'estado',
  'dispositivo_tipo',
  'dispositivo_nome',
  'dispositivo_mac',
  'dispositivo_ip',
  'ponto_rede_identificacao',
  'ponto_rede_local',
  'ponto_id',
  'categoria_cabo',
  'comprimento_m',
  'velocidade',
  'poe',
  'vlan_nativa',
  'vlans_permitidas',
  'uplink_ativo',
  'uplink_destino',
  'ultimo_teste',
  'data_ultimo_teste',
  'falha_id',
  'observacao',
  'historico',
  'criado_em',
  'padrao_slot',
  'modulo_estado',
  'modulo_tipo',
  'modulo_velocidade',
  'modulo_conector',
  'modulo_alcance',
]
const COLUNAS_PATCH_PANEL_PORTA = [
  'id',
  'usuario_id',
  'patch_panel_id',
  'numero',
  'lado',
  'nome',
  'estado',
  'dispositivo_tipo',
  'dispositivo_nome',
  'dispositivo_mac',
  'dispositivo_ip',
  'ponto_rede_identificacao',
  'ponto_rede_local',
  'ponto_id',
  'switch_porta_id',
  'categoria_cabo',
  'comprimento_m',
  'velocidade',
  'poe',
  'vlan_nativa',
  'vlans_permitidas',
  'ultimo_teste',
  'data_ultimo_teste',
  'falha_id',
  'observacao',
  'historico',
  'criado_em',
]
const COLUNAS_PONTO = [
  'id',
  'usuario_id',
  'sala_id',
  'identificacao',
  'local',
  'observacoes',
  'categoria_cabo',
  'patch_panel_porta_id',
  'switch_porta_id',
  'criado_em',
]

const UPSERT_SALA = montarUpsert('salas', COLUNAS_SALA)
const UPSERT_FALHA = montarUpsert('falhas', COLUNAS_FALHA)
const UPSERT_EQUIPAMENTO_SALA = montarUpsert('equipamentos_sala', COLUNAS_EQUIPAMENTO_SALA)
const UPSERT_RACK = montarUpsert('racks', COLUNAS_RACK)
const UPSERT_SWITCH = montarUpsert('switches', COLUNAS_SWITCH)
const UPSERT_PATCH_PANEL = montarUpsert('patch_panels', COLUNAS_PATCH_PANEL)
const UPSERT_SWITCH_PORTA = montarUpsert('switch_portas', COLUNAS_SWITCH_PORTA)
const UPSERT_PATCH_PANEL_PORTA = montarUpsert(
  'patch_panel_portas',
  COLUNAS_PATCH_PANEL_PORTA
)
const UPSERT_PONTO = montarUpsert('pontos_rede', COLUNAS_PONTO)

function valoresPorta(
  porta,
  equipamentoId,
  usuarioId,
  falhaIds,
  tipoEquipamento = 'switch',
  slots = 0,
  pontoIdsSet = new Set()
) {
  const falhaId =
    porta.falhaId && falhaIds.has(porta.falhaId) ? porta.falhaId : null
  const sfp = Boolean(porta.sfp)
  if (sfp && tipoEquipamento !== 'switch') {
    throw erroHttp(400, 'Patch panel não aceita slots SFP.')
  }
  const numero = inteiro(porta.numero, 0)
  if (sfp && numero > slots) {
    throw erroHttp(400, 'Slot SFP acima da quantidade de slots do switch.')
  }
  const padraoBruto = texto(porta.padraoSlot || 'sfp')
  if (sfp && !PADROES_SLOT_SFP.includes(padraoBruto)) {
    throw erroHttp(400, 'Padrão de slot SFP inválido.')
  }
  const padraoSlot = sfp ? padraoBruto : 'sfp'
  const comModulo = sfp && booleano(porta.modulo?.presente)
  const modulo = {
    estado: comModulo ? 'com_modulo' : 'vazio',
    tipo: comModulo ? texto(porta.modulo?.tipo) : '',
    velocidade: comModulo ? texto(porta.modulo?.velocidade) : '',
    conector: comModulo ? texto(porta.modulo?.conector) : '',
    alcance: comModulo ? texto(porta.modulo?.alcance) : '',
  }
  if (!ESTADOS_MODULO_SFP.includes(modulo.estado)) {
    throw erroHttp(400, 'Estado do módulo SFP inválido.')
  }
  if (comModulo && !TIPOS_MODULO_SFP.includes(modulo.tipo)) {
    throw erroHttp(400, 'Tipo de módulo SFP inválido.')
  }
  if (comModulo && !VELOCIDADES_MODULO_SFP.includes(modulo.velocidade)) {
    throw erroHttp(400, 'Velocidade de módulo SFP inválida.')
  }
  if (comModulo && !CONECTORES_MODULO_SFP.includes(modulo.conector)) {
    throw erroHttp(400, 'Conector de módulo SFP inválido.')
  }
  validarModuloSlot(padraoSlot, modulo)
  return {
    id: uuid(porta.id, 'Porta com identificador inválido'),
    usuario_id: usuarioId,
    equipamento_id: equipamentoId,
    numero,
    tipo: sfp ? 'sfp' : 'normal',
    nome: texto(porta.nome),
    estado: umDe(porta.estado, ESTADOS_PORTA, 'ativa'),
    dispositivo_tipo: umDe(
      texto(porta.dispositivoConectado?.tipo),
      TIPOS_DISPOSITIVO,
      ''
    ),
    dispositivo_nome: texto(porta.dispositivoConectado?.nome),
    dispositivo_mac: texto(porta.dispositivoConectado?.mac),
    dispositivo_ip: texto(porta.dispositivoConectado?.ip),
    ponto_rede_identificacao: texto(porta.pontoRede?.identificacao),
    ponto_rede_local: texto(porta.pontoRede?.local),
    // Um ponto liga a uma porta só. A unicidade é garantida pelo índice
    // parcial do banco; aqui apenas ignoramos ids que não pertencem ao payload.
    ponto_id:
      !sfp && pontoIdsSet.has(texto(porta.pontoRede?.pontoId))
        ? texto(porta.pontoRede.pontoId)
        : null,
    categoria_cabo: texto(porta.categoriaCabo),
    comprimento_m: texto(porta.comprimentoM),
    velocidade: umDe(porta.velocidade, VELOCIDADES, 'auto'),
    poe: umDe(porta.poe, MODOS_POE, 'desligado'),
    vlan_nativa: texto(porta.vlanNativa),
    vlans_permitidas: texto(porta.vlansPermitidas),
    uplink_ativo: booleano(porta.uplink?.ativo),
    uplink_destino: texto(porta.uplink?.destino),
    ultimo_teste: umDe(porta.ultimoTeste, RESULTADOS_TESTE, 'SEM_TESTE'),
    data_ultimo_teste: instanteOuNull(porta.dataUltimoTeste),
    falha_id: falhaId,
    observacao: texto(porta.observacao),
    historico: JSON.stringify(lista(porta.historico)),
    criado_em: instanteOuNull(porta.criadoEm) || new Date(),
    padrao_slot: padraoSlot,
    modulo_estado: modulo.estado,
    modulo_tipo: modulo.tipo,
    modulo_velocidade: modulo.velocidade,
    modulo_conector: modulo.conector,
    modulo_alcance: modulo.alcance,
  }
}

// Validação das quantidades no servidor, dentro da transação. Valores legados
// de slots (1 ou 3) só são aceitos quando já estavam gravados para o usuário.
async function validarQuantidadesEquipamento(cliente, switches, patchPanels, usuarioId) {
  const quantidades = new Map()
  for (const { equipamento, equipamentoId } of switches) {
    const portas = quantidadeInteira(
      equipamento.quantidadePortas,
      'Quantidade de portas do switch',
      1,
      96
    )
    const slots = quantidadeInteira(
      equipamento.quantidadeSlotsSfp ?? equipamento.quantidadeUplink ?? 0,
      'Quantidade de slots SFP',
      0,
      8
    )
    if (!QTD_SLOTS_SFP.includes(slots)) {
      const atual = await cliente.query(
        'SELECT quantidade_slots_sfp FROM switches WHERE id = $1 AND usuario_id = $2',
        [equipamentoId, usuarioId]
      )
      const legado = Number(atual.rows[0]?.quantidade_slots_sfp)
      if (!atual.rowCount || legado !== slots) {
        throw erroHttp(400, 'Escolha 0, 2, 4, 6 ou 8 slots SFP.')
      }
    }
    quantidades.set(equipamentoId, { portas, slots })
  }
  for (const { equipamento, equipamentoId } of patchPanels) {
    quantidades.set(equipamentoId, {
      portas: quantidadeInteira(
        equipamento.quantidadePortas,
        'Quantidade de portas do patch panel',
        1,
        96
      ),
      slots: 0,
    })
  }
  return quantidades
}

export async function salvarSalas(usuarioId, salas) {
  const listaSalas = lista(salas)

  const salasIds = []
  const racks = []
  const switches = []
  const patchPanels = []
  const switchPortas = []
  const patchPanelPortas = []
  const pontos = []
  const falhas = []
  const equipamentos = []
  const chavesPortaSwitch = new Set()

  for (const sala of listaSalas) {
    const salaId = uuid(sala.id, 'Sala com identificador inválido')
    salasIds.push(salaId)

    for (const falha of lista(sala.falhas)) {
      falhas.push({ salaId, falha })
    }
    for (const equipamento of lista(sala.equipamentos)) {
      equipamentos.push({ salaId, equipamento })
    }
    for (const ponto of lista(sala.pontos)) {
      pontos.push({ salaId, ponto })
    }
    for (const rack of lista(sala.racks)) {
      const rackId = uuid(rack.id, 'Rack com identificador inválido')
      racks.push({ salaId, rack, rackId })
      for (const equipamento of lista(rack.equipamentos)) {
        const equipamentoId = uuid(
          equipamento.id,
          'Equipamento com identificador inválido'
        )
        if (equipamento.tipo === 'switch') {
          switches.push({ rackId, equipamento, equipamentoId })
          for (const porta of lista(equipamento.portas)) {
            const tipoPorta = porta.sfp ? 'sfp' : 'normal'
            const chave = `${equipamentoId}:${tipoPorta}:${inteiro(porta.numero, 0)}`
            if (chavesPortaSwitch.has(chave)) {
              throw erroHttp(400, 'Há portas duplicadas neste switch.')
            }
            chavesPortaSwitch.add(chave)
            switchPortas.push({ equipamentoId, porta })
          }
        } else {
          patchPanels.push({ rackId, equipamento, equipamentoId })
          for (const porta of lista(equipamento.portas)) {
            patchPanelPortas.push({ equipamentoId, porta })
          }
        }
      }
    }
  }

  const salaIdsSet = new Set(salasIds)
  const rackIdsSet = new Set(racks.map((item) => item.rackId))
  const switchIdsSet = new Set(switches.map((item) => item.equipamentoId))
  const patchPanelIdsSet = new Set(
    patchPanels.map((item) => item.equipamentoId)
  )
  const switchPortaIdsSet = new Set(
    switchPortas.map((item) => uuid(item.porta.id, 'Porta com identificador inválido'))
  )
  const patchPanelPortaIdsSet = new Set(
    patchPanelPortas.map((item) =>
      uuid(item.porta.id, 'Porta com identificador inválido')
    )
  )
  const falhaIdsSet = new Set(
    falhas.map((item) => uuid(item.falha.id, 'Falha com identificador inválido'))
  )
  const equipamentoSalaIdsSet = new Set(
    equipamentos.map((item) =>
      uuid(item.equipamento.id, 'Equipamento com identificador inválido')
    )
  )
  const pontoIdsSet = new Set(
    pontos.map((item) => uuid(item.ponto.id, 'Ponto com identificador inválido'))
  )

  // Integridade das referências dentro do próprio payload.
  for (const item of racks) {
    if (!salaIdsSet.has(item.salaId)) throw erroHttp(400, 'Rack sem sala válida')
  }
  for (const item of switches) {
    if (!rackIdsSet.has(item.rackId)) throw erroHttp(400, 'Switch sem rack válido')
  }
  for (const item of patchPanels) {
    if (!rackIdsSet.has(item.rackId)) {
      throw erroHttp(400, 'Patch panel sem rack válido')
    }
  }
  for (const item of falhas) {
    if (!salaIdsSet.has(item.salaId)) throw erroHttp(400, 'Falha sem sala válida')
  }
  for (const item of equipamentos) {
    if (!salaIdsSet.has(item.salaId)) {
      throw erroHttp(400, 'Equipamento sem sala válida')
    }
  }
  for (const item of pontos) {
    if (!salaIdsSet.has(item.salaId)) throw erroHttp(400, 'Ponto sem sala válida')
    if (
      item.ponto.patchPanelId &&
      !patchPanelIdsSet.has(item.ponto.patchPanelId)
    ) {
      throw erroHttp(400, 'Ponto com patch panel inválido')
    }
    if (item.ponto.switchId && !switchIdsSet.has(item.ponto.switchId)) {
      throw erroHttp(400, 'Ponto com switch inválido')
    }
    if (
      item.ponto.portaPatchPanelId &&
      !patchPanelPortaIdsSet.has(item.ponto.portaPatchPanelId)
    ) {
      throw erroHttp(400, 'Ponto com porta de patch panel inválida')
    }
    if (
      item.ponto.portaSwitchId &&
      !switchPortaIdsSet.has(item.ponto.portaSwitchId)
    ) {
      throw erroHttp(400, 'Ponto com porta de switch inválida')
    }
  }

  await comTransacao(async (cliente) => {
    await garantirSemColisao(cliente, 'salas', salasIds, usuarioId)
    await garantirSemColisao(
      cliente,
      'racks',
      [...rackIdsSet],
      usuarioId
    )
    await garantirSemColisao(
      cliente,
      'switches',
      [...switchIdsSet],
      usuarioId
    )
    await garantirSemColisao(
      cliente,
      'patch_panels',
      [...patchPanelIdsSet],
      usuarioId
    )
    await garantirSemColisao(
      cliente,
      'switch_portas',
      [...switchPortaIdsSet],
      usuarioId
    )
    await garantirSemColisao(
      cliente,
      'patch_panel_portas',
      [...patchPanelPortaIdsSet],
      usuarioId
    )
    await garantirSemColisao(
      cliente,
      'pontos_rede',
      [...pontoIdsSet],
      usuarioId
    )
    await garantirSemColisao(cliente, 'falhas', [...falhaIdsSet], usuarioId)
    await garantirSemColisao(
      cliente,
      'equipamentos_sala',
      [...equipamentoSalaIdsSet],
      usuarioId
    )

    const quantidades = await validarQuantidadesEquipamento(
      cliente,
      switches,
      patchPanels,
      usuarioId
    )

    // 1. Salas
    for (const sala of listaSalas) {
      const salaId = uuid(sala.id, 'Sala com identificador inválido')
      const criadoEm = instanteOuNull(sala.criadoEm) || new Date()
      await executarUpsert(cliente, UPSERT_SALA, [
        salaId,
        usuarioId,
        texto(sala.nome) || 'Sala sem nome',
        texto(sala.codigo) || texto(sala.nome) || 'SALA',
        umDe(sala.tipo, TIPOS_SALA, TIPOS_SALA[0]),
        umDe(sala.cor, CORES_SALA, CORES_SALA[0]),
        umDe(sala.icone, ICONES_SALA, ICONES_SALA[0]),
        texto(sala.responsavel),
        texto(sala.predio),
        texto(sala.andar),
        texto(sala.descricaoLocalizacao),
        Math.max(0, inteiro(sala.quantidadeMaquinas, 0)),
        texto(sala.tiposMaquinas),
        texto(sala.observacoes),
        criadoEm,
      ])
    }

    // 2. Falhas (as portas referenciam falha_id)
    for (const { salaId, falha } of falhas) {
      await executarUpsert(cliente, UPSERT_FALHA, [
        uuid(falha.id, 'Falha com identificador inválido'),
        usuarioId,
        salaId,
        texto(falha.alvo) || 'Sem alvo',
        texto(falha.descricao) || 'Sem descrição',
        dataOuNull(falha.dataIdentificacao) || hojeISO(),
        umDe(falha.gravidade, GRAVIDADES, 'baixa'),
        umDe(falha.status, STATUS_FALHA, 'aberta'),
        JSON.stringify(lista(falha.historicoManutencao)),
        instanteOuNull(falha.criadoEm) || new Date(),
      ])
    }

    // 3. Equipamentos associados à sala
    for (const { salaId, equipamento } of equipamentos) {
      await executarUpsert(cliente, UPSERT_EQUIPAMENTO_SALA, [
        uuid(equipamento.id, 'Equipamento com identificador inválido'),
        usuarioId,
        salaId,
        umDe(equipamento.tipo, TIPOS_EQUIPAMENTO_SALA, 'Outro'),
        texto(equipamento.nome) || 'Equipamento sem nome',
        texto(equipamento.fabricante),
        texto(equipamento.modelo),
        texto(equipamento.numeroSerie),
        texto(equipamento.ip),
        texto(equipamento.mac),
        texto(equipamento.vlan),
        dataOuNull(equipamento.dataAquisicao),
        dataOuNull(equipamento.garantia),
        texto(equipamento.observacao ?? equipamento.observacoes),
        instanteOuNull(equipamento.criadoEm) || new Date(),
      ])
    }

    // 4. Racks
    for (const { salaId, rack, rackId } of racks) {
      await executarUpsert(cliente, UPSERT_RACK, [
        rackId,
        usuarioId,
        salaId,
        texto(rack.nome) || 'Rack sem nome',
        Math.max(1, inteiro(rack.alturaU, 12)),
        texto(rack.localizacao),
        texto(rack.observacoes),
        instanteOuNull(rack.criadoEm) || new Date(),
      ])
    }

    // 5. Switches e suas portas (mesma transação: nunca um sem o outro)
    for (const { rackId, equipamento, equipamentoId } of switches) {
      const quantidade = quantidades.get(equipamentoId)
      await executarUpsert(cliente, UPSERT_SWITCH, [
        equipamentoId,
        usuarioId,
        rackId,
        texto(equipamento.nome) || 'Switch sem nome',
        texto(equipamento.fabricante),
        texto(equipamento.modelo),
        quantidade.portas,
        quantidade.slots,
        Math.max(1, inteiro(equipamento.posicaoU, 1)),
        texto(equipamento.ipGerencia),
        texto(equipamento.observacoes),
        texto(equipamento.fabricante),
        texto(equipamento.numeroSerie),
        texto(equipamento.mac),
        dataOuNull(equipamento.dataAquisicao),
        dataOuNull(equipamento.garantia),
        instanteOuNull(equipamento.criadoEm) || new Date(),
      ])
    }
    for (const { equipamentoId, porta } of switchPortas) {
      const valores = valoresPorta(
        porta,
        equipamentoId,
        usuarioId,
        falhaIdsSet,
        'switch',
        quantidades.get(equipamentoId).slots,
        pontoIdsSet
      )
      if (valores.numero <= 0) throw erroHttp(400, 'Porta com número inválido')
      await executarUpsert(cliente, UPSERT_SWITCH_PORTA, [
        valores.id,
        valores.usuario_id,
        valores.equipamento_id,
        valores.numero,
        valores.tipo,
        valores.nome,
        valores.estado,
        valores.dispositivo_tipo,
        valores.dispositivo_nome,
        valores.dispositivo_mac,
        valores.dispositivo_ip,
        valores.ponto_rede_identificacao,
        valores.ponto_rede_local,
        valores.ponto_id,
        valores.categoria_cabo,
        valores.comprimento_m,
        valores.velocidade,
        valores.poe,
        valores.vlan_nativa,
        valores.vlans_permitidas,
        valores.uplink_ativo,
        valores.uplink_destino,
        valores.ultimo_teste,
        valores.data_ultimo_teste,
        valores.falha_id,
        valores.observacao,
        valores.historico,
        valores.criado_em,
        valores.padrao_slot,
        valores.modulo_estado,
        valores.modulo_tipo,
        valores.modulo_velocidade,
        valores.modulo_conector,
        valores.modulo_alcance,
      ])
    }

    // 6. Patch panels e suas portas (todos os switch_portas já existem)
    for (const { rackId, equipamento, equipamentoId } of patchPanels) {
      await executarUpsert(cliente, UPSERT_PATCH_PANEL, [
        equipamentoId,
        usuarioId,
        rackId,
        texto(equipamento.nome) || 'Patch panel sem nome',
        texto(equipamento.modelo),
        quantidades.get(equipamentoId).portas,
        texto(equipamento.categoriaCaboPadrao),
        Math.max(1, inteiro(equipamento.posicaoU, 1)),
        texto(equipamento.observacoes),
        texto(equipamento.fabricante),
        texto(equipamento.numeroSerie),
        texto(equipamento.mac),
        dataOuNull(equipamento.dataAquisicao),
        dataOuNull(equipamento.garantia),
        instanteOuNull(equipamento.criadoEm) || new Date(),
      ])
    }
    for (const { equipamentoId, porta } of patchPanelPortas) {
      const valores = valoresPorta(
        porta,
        equipamentoId,
        usuarioId,
        falhaIdsSet,
        'patch_panel',
        0,
        pontoIdsSet
      )
      if (valores.numero <= 0) throw erroHttp(400, 'Porta com número inválido')
      const lado = porta.lado === 'verso' ? 'verso' : 'frente'
      let switchPortaId = null
      if (lado === 'frente' && porta.vinculo?.portaId) {
        const alvo = texto(porta.vinculo.portaId)
        if (switchPortaIdsSet.has(alvo)) switchPortaId = alvo
      }
      await executarUpsert(cliente, UPSERT_PATCH_PANEL_PORTA, [
        valores.id,
        valores.usuario_id,
        valores.equipamento_id,
        valores.numero,
        lado,
        valores.nome,
        valores.estado,
        valores.dispositivo_tipo,
        valores.dispositivo_nome,
        valores.dispositivo_mac,
        valores.dispositivo_ip,
        valores.ponto_rede_identificacao,
        valores.ponto_rede_local,
        valores.ponto_id,
        switchPortaId,
        valores.categoria_cabo,
        valores.comprimento_m,
        valores.velocidade,
        valores.poe,
        valores.vlan_nativa,
        valores.vlans_permitidas,
        valores.ultimo_teste,
        valores.data_ultimo_teste,
        valores.falha_id,
        valores.observacao,
        valores.historico,
        valores.criado_em,
      ])
    }

    // 7. Pontos de rede
    for (const { salaId, ponto } of pontos) {
      const patchPanelPortaId =
        ponto.portaPatchPanelId &&
        patchPanelPortaIdsSet.has(texto(ponto.portaPatchPanelId))
          ? texto(ponto.portaPatchPanelId)
          : null
      const switchPortaId =
        ponto.portaSwitchId && switchPortaIdsSet.has(texto(ponto.portaSwitchId))
          ? texto(ponto.portaSwitchId)
          : null
      await executarUpsert(cliente, UPSERT_PONTO, [
        uuid(ponto.id, 'Ponto com identificador inválido'),
        usuarioId,
        salaId,
        texto(ponto.identificacao) || 'Ponto sem identificação',
        texto(ponto.local),
        texto(ponto.observacoes),
        texto(ponto.categoriaCabo),
        patchPanelPortaId,
        switchPortaId,
        instanteOuNull(ponto.criadoEm) || new Date(),
      ])
    }

    // 8. Slots SFP — um registro por slot, sempre na mesma transação do
    // equipamento. O identificador é estável por (porta_id, usuario_id).
    const UPSERT_SFP_SLOT = `INSERT INTO sfp_slots
      (id, usuario_id, porta_id, padrao, estado, modulo_tipo, velocidade, conector, alcance)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      ON CONFLICT (porta_id, usuario_id) DO UPDATE SET
        padrao = EXCLUDED.padrao,
        estado = EXCLUDED.estado,
        modulo_tipo = EXCLUDED.modulo_tipo,
        velocidade = EXCLUDED.velocidade,
        conector = EXCLUDED.conector,
        alcance = EXCLUDED.alcance,
        atualizado_em = now()`
    const idsSlots = []
    for (const { equipamentoId, porta } of switchPortas) {
      if (!porta.sfp) continue
      const valores = valoresPorta(
        porta,
        equipamentoId,
        usuarioId,
        falhaIdsSet,
        'switch',
        quantidades.get(equipamentoId).slots,
        pontoIdsSet
      )
      const idSlot = uuid(valores.id)
      idsSlots.push(valores.id)
      await cliente.query(UPSERT_SFP_SLOT, [
        idSlot,
        usuarioId,
        valores.id,
        valores.padrao_slot,
        valores.modulo_estado,
        nuloSeVazio(valores.modulo_tipo),
        nuloSeVazio(valores.modulo_velocidade),
        nuloSeVazio(valores.modulo_conector),
        nuloSeVazio(valores.modulo_alcance),
      ])
    }
    await cliente.query(
      `DELETE FROM sfp_slots WHERE usuario_id = $1
       AND NOT (porta_id = ANY($2::uuid[]))`,
      [usuarioId, idsSlots]
    )

    // 9. Conexões SFP — um registro por par, orientado sempre da menor para a
    // maior porta (evita duplicidade quando os dois lados são percorridos).
    const conexoesPorChave = new Map()
    for (const { porta } of switchPortas) {
      const destino = porta.conexaoSwitch
      if (!porta.sfp || !destino?.portaId) continue
      const origemId = texto(porta.id).toLowerCase()
      const alvoId = texto(destino.portaId).toLowerCase()
      if (!switchPortaIdsSet.has(alvoId) || origemId === alvoId) continue
      const [portaA, portaB] = [origemId, alvoId].sort()
      conexoesPorChave.set(`${portaA}|${portaB}`, { portaA, portaB })
    }
    const conexoes = [...conexoesPorChave.values()]
    await excluirAusentes(cliente, 'conexoes_switch', [], usuarioId)
    const UPSERT_CONEXAO = `INSERT INTO conexoes_switch (id, usuario_id, porta_a_id, porta_b_id)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (porta_a_id) DO UPDATE SET
        porta_b_id = EXCLUDED.porta_b_id,
        criado_em = now()`
    for (const conexao of conexoes) {
      await cliente.query(UPSERT_CONEXAO, [
        uuid(randomUUID()),
        usuarioId,
        conexao.portaA,
        conexao.portaB,
      ])
    }

    // 10. Vínculos do patch panel (frente → porta RJ45 do switch).
    const idsVinculos = []
    const UPSERT_VINCULO_PATCH = `INSERT INTO vinculos_patch
      (id, usuario_id, porta_patch_id, porta_switch_id)
      VALUES ($1, $2, $3, $4)
      ON CONFLICT (porta_patch_id, usuario_id) DO UPDATE SET
        porta_switch_id = EXCLUDED.porta_switch_id,
        criado_em = now()`
    for (const { porta } of patchPanelPortas) {
      if (porta.lado !== 'frente' || !porta.vinculo?.portaId) continue
      const portaPatchId = texto(porta.id).toLowerCase()
      const portaSwitchId = texto(porta.vinculo.portaId).toLowerCase()
      if (!switchPortaIdsSet.has(portaSwitchId)) continue
      idsVinculos.push(portaPatchId)
      await cliente.query(UPSERT_VINCULO_PATCH, [
        uuid(randomUUID()),
        usuarioId,
        portaPatchId,
        portaSwitchId,
      ])
    }
    await cliente.query(
      `DELETE FROM vinculos_patch WHERE usuario_id = $1
       AND NOT (porta_patch_id = ANY($2::uuid[]))`,
      [usuarioId, idsVinculos]
    )

    // 11. Exclusões (primeiro filhos, depois pais)
    await excluirAusentes(cliente, 'pontos_rede', [...pontoIdsSet], usuarioId)
    await excluirAusentes(
      cliente,
      'patch_panel_portas',
      [...patchPanelPortaIdsSet],
      usuarioId
    )
    await excluirAusentes(
      cliente,
      'switch_portas',
      [...switchPortaIdsSet],
      usuarioId
    )
    await excluirAusentes(
      cliente,
      'patch_panels',
      [...patchPanelIdsSet],
      usuarioId
    )
    await excluirAusentes(cliente, 'switches', [...switchIdsSet], usuarioId)
    await excluirAusentes(cliente, 'racks', [...rackIdsSet], usuarioId)
    await excluirAusentes(cliente, 'falhas', [...falhaIdsSet], usuarioId)
    await excluirAusentes(
      cliente,
      'equipamentos_sala',
      [...equipamentoSalaIdsSet],
      usuarioId
    )
    await excluirAusentes(cliente, 'salas', [...salaIdsSet], usuarioId)
  })

  return { ok: true, gravados: listaSalas.length, excluidos: 0 }
}

export async function limparSalas(usuarioId) {
  const resultado = await sql('DELETE FROM salas WHERE usuario_id = $1', [usuarioId])
  return { ok: true, excluidos: resultado.rowCount ?? 0 }
}

// ---------------------------------------------------------------------------
// Testes de certificação
// ---------------------------------------------------------------------------

const COLUNAS_TESTE = [
  'id',
  'usuario_id',
  'ponto_rede_id',
  'sala_id',
  'ponto_identificacao',
  'sala_nome',
  'categoria_cabo',
  'resultado',
  'testado_em',
  'tecnico',
  'norma',
  'comprimento_m',
  'mapa_fios',
  'atenuacao',
  '"next"',
  'perda_retorno',
  'motivo_falha',
  'observacoes',
  'criado_em',
]
const UPSERT_TESTE = montarUpsert('testes_certificacao', COLUNAS_TESTE)

export async function carregarTestes(usuarioId, username) {
  const resultado = await sql(
    'SELECT * FROM testes_certificacao WHERE usuario_id = $1 ORDER BY testado_em DESC, id',
    [usuarioId]
  )
  return linhas(resultado).map((linha) => ({
    id: linha.id,
    pontoId: linha.ponto_rede_id,
    usuario: username,
    dataHora: paraISO(linha.testado_em),
    tecnico: linha.tecnico,
    norma: linha.norma,
    resultado: linha.resultado,
    medicoes: {
      comprimentoM: linha.comprimento_m,
      mapaFios: linha.mapa_fios,
      atenuacao: linha.atenuacao,
      next: linha.next,
      perdaRetorno: linha.perda_retorno,
    },
    motivoFalha: linha.motivo_falha,
    observacoes: linha.observacoes,
    snapshot: {
      pontoIdentificacao: linha.ponto_identificacao,
      salaId: linha.sala_id,
      salaNome: linha.sala_nome,
      categoriaCabo: linha.categoria_cabo,
    },
  }))
}

export async function salvarTestes(usuarioId, testes) {
  const listaTestes = lista(testes)
  const ids = listaTestes.map((teste) =>
    uuid(teste.id, 'Teste com identificador inválido')
  )
  const idsSet = new Set(ids)

  await comTransacao(async (cliente) => {
    await garantirSemColisao(
      cliente,
      'testes_certificacao',
      [...idsSet],
      usuarioId
    )

    const pontos = new Set(
      linhas(
        await cliente.query('SELECT id FROM pontos_rede WHERE usuario_id = $1', [
          usuarioId,
        ])
      ).map((linha) => linha.id)
    )
    const salas = new Set(
      linhas(
        await cliente.query('SELECT id FROM salas WHERE usuario_id = $1', [
          usuarioId,
        ])
      ).map((linha) => linha.id)
    )

    for (const teste of listaTestes) {
      const pontoId =
        teste.pontoId && pontos.has(texto(teste.pontoId))
          ? texto(teste.pontoId)
          : null
      const salaId =
        teste.snapshot?.salaId && salas.has(texto(teste.snapshot.salaId))
          ? texto(teste.snapshot.salaId)
          : null
      await executarUpsert(cliente, UPSERT_TESTE, [
        uuid(teste.id, 'Teste com identificador inválido'),
        usuarioId,
        pontoId,
        salaId,
        texto(teste.snapshot?.pontoIdentificacao) || 'Ponto removido',
        texto(teste.snapshot?.salaNome),
        texto(teste.snapshot?.categoriaCabo),
        teste.resultado === 'FAIL' ? 'FAIL' : 'PASS',
        instanteOuNull(teste.dataHora) || new Date(),
        texto(teste.tecnico),
        texto(teste.norma),
        texto(teste.medicoes?.comprimentoM),
        umDe(teste.medicoes?.mapaFios, MAPAS_FIOS, ''),
        texto(teste.medicoes?.atenuacao),
        texto(teste.medicoes?.next),
        texto(teste.medicoes?.perdaRetorno),
        texto(teste.motivoFalha),
        texto(teste.observacoes),
        instanteOuNull(teste.criadoEm) || new Date(),
      ])
    }

    await excluirAusentes(cliente, 'testes_certificacao', [...idsSet], usuarioId)
  })

  return { ok: true, gravados: listaTestes.length, excluidos: 0 }
}

export async function limparTestes(usuarioId) {
  const resultado = await sql(
    'DELETE FROM testes_certificacao WHERE usuario_id = $1',
    [usuarioId]
  )
  return { ok: true, excluidos: resultado.rowCount ?? 0 }
}

// ---------------------------------------------------------------------------
// Modelos de etiqueta
// ---------------------------------------------------------------------------

const COLUNAS_MODELO = [
  'id',
  'usuario_id',
  'nome',
  'largura_mm',
  'altura_mm',
  'configuracao',
  'criado_em',
]
const UPSERT_MODELO = montarUpsert('modelos_etiqueta', COLUNAS_MODELO)

export async function carregarModelos(usuarioId, username) {
  const resultado = await sql(
    'SELECT * FROM modelos_etiqueta WHERE usuario_id = $1 ORDER BY nome, id',
    [usuarioId]
  )
  return linhas(resultado).map((linha) => ({
    id: linha.id,
    usuario: username,
    nome: linha.nome,
    largura: Number(linha.largura_mm),
    altura: Number(linha.altura_mm),
    configuracao: jsonValor(linha.configuracao, {}),
  }))
}

export async function salvarModelos(usuarioId, modelos) {
  const listaModelos = lista(modelos)
  const ids = listaModelos.map((modelo) =>
    uuid(modelo.id, 'Modelo com identificador inválido')
  )
  const idsSet = new Set(ids)

  await comTransacao(async (cliente) => {
    await garantirSemColisao(cliente, 'modelos_etiqueta', [...idsSet], usuarioId)
    for (const modelo of listaModelos) {
      const largura = Number(modelo.largura)
      const altura = Number(modelo.altura)
      await executarUpsert(cliente, UPSERT_MODELO, [
        uuid(modelo.id, 'Modelo com identificador inválido'),
        usuarioId,
        texto(modelo.nome) || 'Modelo sem nome',
        Number.isFinite(largura) && largura > 0 ? largura : 25,
        Number.isFinite(altura) && altura > 0 ? altura : 9,
        JSON.stringify(objeto(modelo.configuracao)),
        instanteOuNull(modelo.criadoEm) || new Date(),
      ])
    }
    await excluirAusentes(cliente, 'modelos_etiqueta', [...idsSet], usuarioId)
  })

  return { ok: true, gravados: listaModelos.length, excluidos: 0 }
}

export async function limparModelos(usuarioId) {
  const resultado = await sql(
    'DELETE FROM modelos_etiqueta WHERE usuario_id = $1',
    [usuarioId]
  )
  return { ok: true, excluidos: resultado.rowCount ?? 0 }
}

// ---------------------------------------------------------------------------
// Configurações
// ---------------------------------------------------------------------------

export async function carregarConfig(usuarioId, username) {
  const linha = primeiraLinha(
    await sql('SELECT * FROM configuracoes WHERE usuario_id = $1', [usuarioId])
  )
  const preferencias = objeto(jsonValor(linha?.preferencias, {}))
  return {
    ...preferencias,
    prefixoPadrao: linha?.prefixo_etiqueta || 'CO-P',
    usuario: username,
  }
}

export async function salvarConfig(usuarioId, config) {
  const { prefixoPadrao, usuario, ...preferencias } = objeto(config)
  await sql(
    `INSERT INTO configuracoes (usuario_id, prefixo_etiqueta, preferencias)
     VALUES ($1, $2, $3::jsonb)
     ON CONFLICT (usuario_id) DO UPDATE
       SET prefixo_etiqueta = EXCLUDED.prefixo_etiqueta,
           preferencias = EXCLUDED.preferencias`,
    [
      usuarioId,
      texto(prefixoPadrao) || 'CO-P',
      JSON.stringify(preferencias),
    ]
  )
  return { ok: true, gravados: 1, excluidos: 0 }
}

export async function resetarConfig(usuarioId) {
  await sql(
    `INSERT INTO configuracoes (usuario_id, prefixo_etiqueta, preferencias)
     VALUES ($1, 'CO-P', '{}'::jsonb)
     ON CONFLICT (usuario_id) DO UPDATE
       SET prefixo_etiqueta = 'CO-P', preferencias = '{}'::jsonb`,
    [usuarioId]
  )
  return { ok: true, excluidos: 0 }
}

// ---------------------------------------------------------------------------
// Pontos de rede e vínculos — endpoints granulares
// ---------------------------------------------------------------------------

function conflito(mensagem) {
  const erro = erroHttp(409, mensagem)
  erro.status = 409
  return erro
}

function portaEmUso(linha, tipoPorta) {
  if (tipoPorta === 'switch' && linha.porta_switch_id) {
    return {
      tipoPorta: 'switch',
      portaId: linha.porta_switch_id,
      equipamentoId: linha.switch_id,
      equipamentoNome: linha.nome_switch || 'Switch',
      numero: linha.numero_switch,
      descricao: `Em uso em ${linha.nome_switch || 'Switch'} · Porta ${linha.numero_switch}`,
    }
  }
  if (tipoPorta === 'patch' && linha.porta_patch_id) {
    return {
      tipoPorta: 'patch',
      portaId: linha.porta_patch_id,
      equipamentoId: linha.patch_panel_id,
      equipamentoNome: linha.nome_patch || 'Patch panel',
      numero: linha.numero_patch,
      lado: linha.lado_patch,
      descricao: `Em uso em ${linha.nome_patch || 'Patch panel'} · Porta ${linha.numero_patch}${linha.lado_patch ? ` (${linha.lado_patch})` : ''}`,
    }
  }
  return null
}

function rotuloUso(linha) {
  return portaEmUso(linha, 'switch') || portaEmUso(linha, 'patch')
}

// Lista os pontos do usuário com o estado de uso lido do banco (JOIN), sem
// depender do cache do navegador. O mesmo ponto pode ocupar uma porta de
// switch E uma porta de patch panel (os dois lados da cadeia); por isso o
// retorno separa `portasVinculadas.switch` e `portasVinculadas.patch`.
export async function listarPontos(usuarioId) {
  const resultado = await sql(
    `SELECT pr.id, pr.identificacao, pr.local, pr.sala_id, pr.categoria_cabo,
            pr.observacoes, pr.criado_em, s.nome AS sala_nome,
            sp.id AS porta_switch_id, sp.numero AS numero_switch,
            sw.id AS switch_id, sw.nome AS nome_switch,
            pp.id AS porta_patch_id, pp.numero AS numero_patch, pp.lado AS lado_patch,
            pt.id AS patch_panel_id, pt.nome AS nome_patch
     FROM pontos_rede pr
     LEFT JOIN salas s
       ON s.id = pr.sala_id AND s.usuario_id = pr.usuario_id
     LEFT JOIN switch_portas sp
       ON sp.ponto_id = pr.id AND sp.usuario_id = pr.usuario_id
     LEFT JOIN switches sw
       ON sw.id = sp.switch_id AND sw.usuario_id = pr.usuario_id
     LEFT JOIN patch_panel_portas pp
       ON pp.ponto_id = pr.id AND pp.usuario_id = pr.usuario_id
     LEFT JOIN patch_panels pt
       ON pt.id = pp.patch_panel_id AND pt.usuario_id = pr.usuario_id
     WHERE pr.usuario_id = $1
     ORDER BY lower(pr.identificacao), pr.id`,
    [usuarioId]
  )
  return linhas(resultado).map((linha) => {
    const portasVinculadas = {
      switch: portaEmUso(linha, 'switch'),
      patch: portaEmUso(linha, 'patch'),
    }
    return {
      id: linha.id,
      identificacao: linha.identificacao,
      local: linha.local || '',
      salaId: linha.sala_id,
      salaNome: linha.sala_nome || '',
      categoriaCabo: linha.categoria_cabo || '',
      observacoes: linha.observacoes || '',
      criadoEm: paraISO(linha.criado_em),
      portaSwitch: linha.numero_switch ?? null,
      portaPatch: linha.numero_patch ?? null,
      portasVinculadas,
      emUso: Boolean(portasVinculadas.switch || portasVinculadas.patch),
      portaVinculada: portasVinculadas.switch || portasVinculadas.patch,
    }
  })
}

// Vincula, troca ou remove o ponto de uma porta RJ45. Tudo em uma transação:
// a uniqueness entre tabelas é garantida pelo gatilho da migração 014.
export async function definirPontoNaPorta(usuarioId, portaId, pontoId, tipoPorta) {
  const idPorta = uuid(portaId, 'Porta com identificador inválido')
  const tipo = umDe(tipoPorta, ['switch', 'patch'], 'switch')

  return comTransacao(async (cliente) => {
    let portaAtual
    if (tipo === 'switch') {
      portaAtual = primeiraLinha(
        await cliente.query(
          `SELECT id, tipo, ponto_id FROM switch_portas
           WHERE id = $1 AND usuario_id = $2 FOR UPDATE`,
          [idPorta, usuarioId]
        )
      )
      if (!portaAtual) throw erroHttp(404, 'Porta do switch não encontrada')
      if (portaAtual.tipo === 'sfp' || portaAtual.tipo === 'uplink') {
        throw erroHttp(400, 'Slots SFP não aceitam ponto de rede')
      }
    } else {
      portaAtual = primeiraLinha(
        await cliente.query(
          `SELECT id, ponto_id FROM patch_panel_portas
           WHERE id = $1 AND usuario_id = $2 FOR UPDATE`,
          [idPorta, usuarioId]
        )
      )
      if (!portaAtual) throw erroHttp(404, 'Porta do patch panel não encontrada')
    }

    const tabela = tipo === 'switch' ? 'switch_portas' : 'patch_panel_portas'
    if (pontoId === null || pontoId === undefined || pontoId === '') {
      await cliente.query(
        `UPDATE ${tabela} SET ponto_id = NULL WHERE id = $1 AND usuario_id = $2`,
        [idPorta, usuarioId]
      )
      return { ok: true, portaId: idPorta, pontoId: null }
    }

    const idPonto = uuid(pontoId, 'Ponto com identificador inválido')
    const ponto = primeiraLinha(
      await cliente.query(
        `SELECT id, identificacao, local FROM pontos_rede
         WHERE id = $1 AND usuario_id = $2 FOR UPDATE`,
        [idPonto, usuarioId]
      )
    )
    if (!ponto) throw erroHttp(404, 'Ponto de rede não encontrado')

    // A cadeia do ponto usa UMA porta de cada lado (patch panel + switch).
    // O conflito, portanto, só existe se o ponto já ocupa outra porta da
    // MESMA tabela/lado; estar no verso do patch não impede o switch.
    const ocupante = primeiraLinha(
      await cliente.query(
        `SELECT id FROM ${tabela}
         WHERE ponto_id = $1 AND id <> $2 AND usuario_id = $3
         LIMIT 1`,
        [idPonto, idPorta, usuarioId]
      )
    )
    if (ocupante) throw conflito('Ponto já vinculado a outra porta')

    try {
      await cliente.query(
        `UPDATE ${tabela} SET ponto_id = $1 WHERE id = $2 AND usuario_id = $3`,
        [idPonto, idPorta, usuarioId]
      )
    } catch (erro) {
      if (erro?.code === '23505') {
        throw conflito('Este ponto acabou de ser ocupado')
      }
      throw erro
    }
    return {
      ok: true,
      portaId: idPorta,
      pontoId: idPonto,
      identificacao: ponto.identificacao,
      local: ponto.local || '',
    }
  })
}

// Exclui um ponto do usuário. As FKs com ON DELETE SET NULL soltam as portas;
// o histórico de testes preserva o snapshot (ponto_rede_id fica nulo).
export async function excluirPonto(usuarioId, pontoId) {
  const idPonto = uuid(pontoId, 'Ponto com identificador inválido')
  return comTransacao(async (cliente) => {
    const resultado = await cliente.query(
      'DELETE FROM pontos_rede WHERE id = $1 AND usuario_id = $2',
      [idPonto, usuarioId]
    )
    if (!resultado.rowCount) throw erroHttp(404, 'Ponto de rede não encontrado')
    return { ok: true, excluidos: resultado.rowCount }
  })
}

// Frente do patch panel ↔ porta RJ45 de switch. A validação de lado/tipo é
// feita também por trigger no banco (migrações 011 e 012).
export async function vincularPatchSwitch(usuarioId, portaPatchId, portaSwitchId) {
  const idPatch = uuid(portaPatchId, 'Porta do patch panel inválida')
  const idSwitch = uuid(portaSwitchId, 'Porta do switch inválida')

  return comTransacao(async (cliente) => {
    const frente = primeiraLinha(
      await cliente.query(
        `SELECT p.id, p.lado FROM patch_panel_portas p
         WHERE p.id = $1 AND p.usuario_id = $2 FOR UPDATE OF p`,
        [idPatch, usuarioId]
      )
    )
    if (!frente) throw erroHttp(404, 'Porta do patch panel não encontrada')
    if (frente.lado !== 'frente') {
      throw erroHttp(400, 'Só a frente do patch panel liga a um switch')
    }

    const destino = primeiraLinha(
      await cliente.query(
        `SELECT id, tipo FROM switch_portas
         WHERE id = $1 AND usuario_id = $2 FOR UPDATE`,
        [idSwitch, usuarioId]
      )
    )
    if (!destino) throw erroHttp(400, 'Porta do switch não encontrada para este usuário')
    if (destino.tipo !== 'normal') {
      throw erroHttp(400, 'O vínculo do patch panel usa portas RJ45, não slots SFP')
    }

    const ocupante = primeiraLinha(
      await cliente.query(
        `SELECT id FROM vinculos_patch
         WHERE porta_switch_id = $1 AND usuario_id = $2 AND porta_patch_id <> $3
         LIMIT 1`,
        [idSwitch, usuarioId, idPatch]
      )
    )
    if (ocupante) throw conflito('Este destino acabou de ser ocupado')

    await cliente.query(
      'DELETE FROM vinculos_patch WHERE porta_patch_id = $1 AND usuario_id = $2',
      [idPatch, usuarioId]
    )
    try {
      await cliente.query(
        `INSERT INTO vinculos_patch (id, usuario_id, porta_patch_id, porta_switch_id)
         VALUES ($1, $2, $3, $4)`,
        [randomUUID(), usuarioId, idPatch, idSwitch]
      )
    } catch (erro) {
      if (erro?.code === '23505') {
        throw conflito('Este destino acabou de ser ocupado')
      }
      if (erro?.code === '23514' || erro?.code === '23503') {
        throw erroHttp(400, 'Vínculo inválido: use apenas portas RJ45 na frente do patch panel')
      }
      throw erro
    }
    return { ok: true, portaPatchId: idPatch, portaSwitchId: idSwitch }
  })
}

export async function desvincularPatchSwitch(usuarioId, portaPatchId) {
  const idPatch = uuid(portaPatchId, 'Porta do patch panel inválida')
  const resultado = await sql(
    'DELETE FROM vinculos_patch WHERE porta_patch_id = $1 AND usuario_id = $2',
    [idPatch, usuarioId]
  )
  return { ok: true, excluidos: resultado.rowCount }
}
