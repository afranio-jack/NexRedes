// Camada de dados dos racks, equipamentos e portas.
// Persistência real no Neon, dentro do objeto de cada sala — ponto único de
// acesso para trocar por outro backend depois.
//
// Consultas são funções puras sobre o objeto `sala` (que o Dashboard já tem);
// mutações recarregam do cache por id, aplicam e salvam de uma vez.

import { carregarSalas, salvarSalas } from './salas'
import { hojeISO, agoraISO } from './datas'
import { IPV4_REGEX } from './validation'
import { novoId } from './ids'
import {
  criarPortaBase,
  gerarPortas as gerarPortasDoFormulario,
} from './geracaoPortas'
import { conflitoDePosicao, posicoesOcupadasNoRack } from './ocupacaoU'

export { criarPortaBase, gerarPortas as gerarPortasDoFormulario }
export { alturaDoEquipamento, intervaloDoEquipamento } from './ocupacaoU'
export { conflitoDePosicao, posicoesOcupadasNoRack }


function criarIdItem() {
  return novoId()
}

// ---------- Helpers internos de navegação (sala → rack → equipamento → porta) ----------

function encontrarSala(salas, salaId) {
  return salas.find((sala) => sala.id === salaId) || null
}

function encontrarRack(sala, rackId) {
  return (sala.racks || []).find((rack) => rack.id === rackId) || null
}

function encontrarEquipamentoEmRack(rack, equipamentoId) {
  return (rack.equipamentos || []).find((eq) => eq.id === equipamentoId) || null
}

function encontrarEquipamentoNaSala(sala, equipamentoId) {
  for (const rack of sala.racks || []) {
    const equipamento = encontrarEquipamentoEmRack(rack, equipamentoId)
    if (equipamento) return equipamento
  }
  return null
}

function encontrarPorta(equipamento, portaId) {
  return (equipamento.portas || []).find((porta) => porta.id === portaId) || null
}

// Acha um equipamento em qualquer sala do acervo, não só na sala atual.
// Devolve também a sala onde achou: é ela que permite aos textos indicar
// " (Nome da sala)" quando o destino do vínculo mora em outra sala.
function encontrarEquipamentoGlobal(salas, equipamentoId) {
  for (const outraSala of salas) {
    const equipamento = encontrarEquipamentoNaSala(outraSala, equipamentoId)
    if (equipamento) return { sala: outraSala, equipamento }
  }
  return null
}

// Resolve a porta do outro lado de um vínculo. Primeiro procura o destino na
// sala atual (caso comum, sem varredura); não achando, procura no acervo
// inteiro — vínculos entre salas. `salas` é o array já carregado
// (carregarSalas()): as mutações o reutilizam para editar e salvar o mesmo
// objeto, e as consultas só precisam dele quando o destino não está na sala.
function resolverOutraPorta(salas, sala, vinculo) {
  const normalizado = normalizarVinculo(sala, vinculo)
  if (!normalizado) return null
  let achado = {
    sala,
    equipamento: encontrarEquipamentoNaSala(sala, normalizado.idDestino),
  }
  if (!achado.equipamento) {
    achado = encontrarEquipamentoGlobal(salas, normalizado.idDestino)
  }
  if (!achado?.equipamento) return null
  const porta = encontrarPorta(achado.equipamento, normalizado.portaDestino)
  if (!porta) return null
  return {
    sala: achado.sala,
    equipamento: achado.equipamento,
    porta,
    vinculo: normalizado,
  }
}

function texto(valor) {
  return (valor || '').trim()
}

// Rótulo simples da porta nos textos de vínculo/falha/histórico.
function rotuloPortaSimples(porta) {
  return `porta ${porta.numero}`
}

// ---------- Vínculos entre portas ----------
// Formato atual: { tipoDestino, idDestino, portaDestino, lado }
// (tipoDestino: 'patch_panel' | 'switch'; lado só existe no patch panel).
// Registros antigos ({ equipamentoId, portaId, lado }) continuam sendo aceitos
// e são normalizados na leitura; a migração do navegador converte os dados
// que já estiverem no cache/servidor.
// Um vínculo é sempre bidirecional e as duas portas guardam o espelho.

function tipoDoEquipamento(equipamento) {
  return equipamento?.tipo === 'switch' ? 'switch' : 'patch_panel'
}

export function normalizarVinculo(sala, vinculo) {
  if (!vinculo) return null
  const idDestino =
    vinculo.idDestino || vinculo.id_destino || vinculo.equipamentoId || null
  const portaDestino =
    vinculo.portaDestino || vinculo.porta_destino || vinculo.portaId || null
  if (!idDestino || !portaDestino) return null
  const equipamento = encontrarEquipamentoNaSala(sala, idDestino)
  const tipoInformado = vinculo.tipoDestino || vinculo.tipo_destino
  const tipoDestino =
    tipoInformado === 'switch' || tipoInformado === 'patch_panel'
      ? tipoInformado
      : tipoDoEquipamento(equipamento)
  return {
    tipoDestino,
    idDestino,
    portaDestino,
    lado: tipoDestino === 'patch_panel' ? vinculo.lado || 'frente' : null,
  }
}

export function criarVinculo(equipamentoDestino, portaDestino) {
  const tipoDestino = tipoDoEquipamento(equipamentoDestino)
  return {
    tipoDestino,
    idDestino: equipamentoDestino.id,
    portaDestino: portaDestino.id,
    lado: tipoDestino === 'patch_panel' ? portaDestino.lado || 'frente' : null,
  }
}

export function vinculoApontaPara(vinculo, equipamentoId, portaId) {
  if (!vinculo) return false
  const idDestino =
    vinculo.idDestino || vinculo.id_destino || vinculo.equipamentoId
  const portaDestino =
    vinculo.portaDestino || vinculo.porta_destino || vinculo.portaId
  return idDestino === equipamentoId && portaDestino === portaId
}

export function vinculoApontaParaEquipamento(vinculo, equipamentoId) {
  if (!vinculo) return false
  return (
    (vinculo.idDestino || vinculo.id_destino || vinculo.equipamentoId) ===
    equipamentoId
  )
}

function destinoDoVinculo(vinculo) {
  if (!vinculo) return null
  return (
    vinculo.portaDestino || vinculo.porta_destino || vinculo.portaId || null
  )
}

function rotuloLadoVinculo(lado) {
  if (lado === 'frente') return 'Frente'
  if (lado === 'verso') return 'Verso'
  return ''
}

function descreverDestino(equipamento, porta, lado, nomeOutraSala = '') {
  // Entre salas, o nome da sala entra logo após o equipamento para ficar
  // claro que o destino não pertence à sala exibida na tela.
  const sufixoSala = nomeOutraSala ? ` (${nomeOutraSala})` : ''
  const sufixoLado = lado ? ` › ${rotuloLadoVinculo(lado)}` : ''
  return `${equipamento.nome}${sufixoSala}${sufixoLado} › ${rotuloPortaSimples(porta)}`
}

// ---------- Geração e normalização de portas ----------

// Histórico de eventos da porta (registros feitos no app, com data e hora)
const LIMITE_HISTORICO = 20

const ROTULO_ESTADO_CAMPO = {
  ativa: 'Ativa',
  desativada: 'Desativada',
  reservada: 'Reservada',
}

// Acrescenta um registro no topo do histórico da porta (mais recente primeiro)
// (também usada pela camada de pontos — utils/pontos.js)
export function registrarHistorico(porta, textoRegistro) {
  const entrada = {
    id: criarIdItem('hist'),
    data: agoraISO(),
    texto: textoRegistro,
  }
  porta.historico = [entrada, ...(porta.historico || [])].slice(
    0,
    LIMITE_HISTORICO
  )
}

// Descrição "EQUIP › porta N" de um vínculo salvo (com " (Sala Y)" quando o
// destino está em outra sala)
function descricaoVinculoPorId(sala, vinculo) {
  const achado = resolverOutraPorta(carregarSalas(), sala, vinculo)
  if (!achado) return ''
  const outraSala = achado.sala.id !== sala.id ? achado.sala.nome : ''
  return descreverDestino(
    achado.equipamento,
    achado.porta,
    achado.vinculo.lado,
    outraSala
  )
}

function vinculosIguais(a, b) {
  if (!a && !b) return true
  if (!a || !b) return false
  const idA = a.idDestino || a.id_destino || a.equipamentoId
  const idB = b.idDestino || b.id_destino || b.equipamentoId
  return idA === idB && destinoDoVinculo(a) === destinoDoVinculo(b)
}

// `criarPortaBase` e `gerarPortasDoFormulario` vêm de geracaoPortas.js
// (módulo puro, testável no Node). Reexportados no topo.
export function gerarPortas(equipamento) {
  return gerarPortasDoFormulario(equipamento)
}

// ---------- Consultas puras (recebem o objeto sala) ----------

export function listarRacks(sala) {
  return sala?.racks || []
}

export function obterRack(sala, rackId) {
  return encontrarRack(sala, rackId)
}

export function listarEquipamentos(sala) {
  const equipamentos = []
  for (const rack of sala?.racks || []) {
    for (const equipamento of rack.equipamentos || []) {
      equipamentos.push(equipamento)
    }
  }
  return equipamentos
}

export function obterEquipamento(sala, equipamentoId) {
  return encontrarEquipamentoNaSala(sala, equipamentoId)
}

export function listarSwitches(sala) {
  return listarEquipamentos(sala).filter((eq) => eq.tipo === 'switch')
}

export function listarPatchPanels(sala) {
  return listarEquipamentos(sala).filter((eq) => eq.tipo === 'patch_panel')
}

export function portasComuns(equipamento) {
  if (equipamento.tipo === 'switch') {
    return equipamento.portas || []
  }
  return (equipamento.portas || []).filter((porta) => porta.lado === 'frente')
}

export function portasVerso(equipamento) {
  return (equipamento.portas || []).filter((porta) => porta.lado === 'verso')
}

// Busca a porta do outro lado de um vínculo — na sala atual ou, quando o
// destino mora em outra sala do usuário, nela. O retorno traz `sala` (sala
// onde o destino foi achado, sempre presente quando o retorno não é null):
// `achado.sala.id !== sala.id` indica vínculo entre salas; chamadores antigos
// simplesmente ignoram o campo novo.
export function buscarPortaVinculada(sala, porta) {
  const vinculo = normalizarVinculo(sala, porta?.vinculo)
  if (!vinculo) return null
  // Caso comum primeiro (destino na própria sala): evita varrer o acervo
  // inteiro a cada linha de tabela.
  const equipamento = encontrarEquipamentoNaSala(sala, vinculo.idDestino)
  if (equipamento) {
    const outraPorta = encontrarPorta(equipamento, vinculo.portaDestino)
    if (outraPorta) return { equipamento, porta: outraPorta, vinculo, sala }
  }
  const achado = resolverOutraPorta(carregarSalas(), sala, vinculo)
  if (!achado) return null
  return {
    equipamento: achado.equipamento,
    porta: achado.porta,
    vinculo: achado.vinculo,
    sala: achado.sala,
  }
}

// Texto "EQUIP [(Sala Y)] › [lado ›] porta N" do outro lado do vínculo
// (para tabelas)
export function descricaoVinculo(sala, porta) {
  const achado = buscarPortaVinculada(sala, porta)
  if (!achado) return ''
  const outraSala = achado.sala.id !== sala.id ? achado.sala.nome : ''
  return descreverDestino(
    achado.equipamento,
    achado.porta,
    achado.vinculo.lado,
    outraSala
  )
}

// Resumo de ocupação do rack (falhas não contam como ocupação)
export function resumoRack(rack) {
  let total = 0
  let emUso = 0
  let switches = 0
  let patchPanels = 0
  for (const equipamento of rack.equipamentos || []) {
    if (equipamento.tipo === 'switch') switches++
    else patchPanels++
    for (const porta of equipamento.portas || []) {
      total++
      if (portaEmUso(porta)) emUso++
    }
  }
  return {
    total,
    emUso,
    livres: total - emUso,
    ocupacao: total > 0 ? Math.round((emUso / total) * 100) : 0,
    switches,
    patchPanels,
  }
}

// ---------- Regras de estado das portas (sempre derivadas, nunca salvas) ----------

// Porta "em uso" = tem alguma conexão ou vínculo físico
export function portaEmUso(porta) {
  return Boolean(
    porta?.vinculo ||
      texto(porta?.dispositivoConectado?.nome) ||
      porta?.dispositivoConectado?.tipo ||
      texto(porta?.pontoRede?.identificacao) ||
      texto(porta?.pontoRede?.local)
  )
}

// Porta com qualquer dado preenchido além do padrão (bloqueia redução de portas)
export function portaTemDados(porta, categoriaPadrao = '') {
  return Boolean(
    texto(porta.nome) ||
      porta.vinculo ||
      texto(porta.dispositivoConectado?.nome) ||
      porta.dispositivoConectado?.tipo ||
      texto(porta.dispositivoConectado?.mac) ||
      texto(porta.dispositivoConectado?.ip) ||
      texto(porta.pontoRede?.identificacao) ||
      texto(porta.pontoRede?.local) ||
      porta.falhaId ||
      (porta.ultimoTeste && porta.ultimoTeste !== 'SEM_TESTE') ||
      (porta.estado && porta.estado !== 'ativa') ||
      texto(porta.observacao) ||
      (porta.categoriaCabo && porta.categoriaCabo !== categoriaPadrao) ||
      texto(porta.comprimentoM) ||
      (porta.velocidade && porta.velocidade !== 'auto') ||
      (porta.poe && porta.poe !== 'desligado') ||
      texto(porta.vlanNativa) ||
      texto(porta.vlansPermitidas)
  )
}

// Estado visual da porta pela regra de prioridade:
// Bloqueada > Crítica > Atenção > Livre > Certificada > Aguardando
export function calcularEstadoPorta(porta, falhas = []) {
  if (porta.estado === 'desativada' || porta.estado === 'reservada') {
    return 'bloqueada'
  }
  const falha = porta.falhaId
    ? falhas.find((f) => f.id === porta.falhaId && f.status !== 'resolvida')
    : null
  if (porta.ultimoTeste === 'FAIL' || (falha && falha.gravidade === 'critica')) {
    return 'critica'
  }
  if (falha) return 'atencao'
  if (!portaEmUso(porta)) return 'livre'
  return porta.ultimoTeste === 'PASS' ? 'certificada' : 'aguardando'
}

export function falhaAtivaDaPorta(porta, falhas = []) {
  if (!porta?.falhaId) return null
  return (
    falhas.find((f) => f.id === porta.falhaId && f.status !== 'resolvida') ||
    null
  )
}

// Contagem de portas por estado visual (para legenda, resumo e filtros)
export function contarEstados(portas, falhas = []) {
  const contagens = {}
  for (const porta of portas) {
    const estado = calcularEstadoPorta(porta, falhas)
    contagens[estado] = (contagens[estado] || 0) + 1
  }
  return contagens
}

// Resumo de portas de um equipamento (topo das páginas de switch/patch panel)
export function resumoPortas(equipamento, falhas = []) {
  const portas = equipamento?.portas || []
  let emUso = 0
  let comFalha = 0
  for (const porta of portas) {
    if (portaEmUso(porta)) emUso++
    const estado = calcularEstadoPorta(porta, falhas)
    if (estado === 'critica' || estado === 'atencao') comFalha++
  }
  const livres = portas.filter((p) => calcularEstadoPorta(p, falhas) === 'livre').length
  return {
    total: portas.length,
    emUso,
    livres,
    comFalha,
    ocupacao: portas.length > 0 ? Math.round((emUso / portas.length) * 100) : 0,
  }
}

// Pior estado de um conjunto de portas — para a vista do rack
// (só interessa critica/atencao na borda do equipamento)
export function piorEstado(portas, falhas = []) {
  let temCritica = false
  let temAtencao = false
  for (const porta of portas) {
    const estado = calcularEstadoPorta(porta, falhas)
    if (estado === 'critica') temCritica = true
    else if (estado === 'atencao') temAtencao = true
  }
  if (temCritica) return 'critica'
  if (temAtencao) return 'atencao'
  return 'ok'
}

// Ordem de severidade para agregar os dois lados de uma porta de patch panel
const ORDEM_SEVERIDADE = [
  'critica',
  'atencao',
  'bloqueada',
  'aguardando',
  'certificada',
  'livre',
]

export function piorEstadoEntre(estadoA, estadoB) {
  return ORDEM_SEVERIDADE.indexOf(estadoA) <= ORDEM_SEVERIDADE.indexOf(estadoB)
    ? estadoA
    : estadoB
}

// Pior teste entre os dois lados: FAIL > Sem teste > PASS
const ORDEM_TESTE = ['FAIL', 'SEM_TESTE', 'PASS']

export function piorTesteEntre(testeA, testeB) {
  return ORDEM_TESTE.indexOf(testeA) <= ORDEM_TESTE.indexOf(testeB)
    ? testeA
    : testeB
}

// Resumo por NÚMERO de porta (patch panel: frente + verso juntos)
export function resumoPortasLinha(equipamento, falhas = []) {
  const quantidade = Number(equipamento.quantidadePortas) || 0
  const portas = equipamento.portas || []
  let emUso = 0
  let comFalha = 0
  let livres = 0
  for (let numero = 1; numero <= quantidade; numero++) {
    const frente = portas.find((p) => p.lado === 'frente' && p.numero === numero)
    const verso = portas.find((p) => p.lado === 'verso' && p.numero === numero)
    const estadoF = frente ? calcularEstadoPorta(frente, falhas) : 'livre'
    const estadoV = verso ? calcularEstadoPorta(verso, falhas) : 'livre'
    if (portaEmUso(frente) || portaEmUso(verso)) emUso++
    if (estadoF === 'livre' && estadoV === 'livre') livres++
    if (
      ['critica', 'atencao'].includes(estadoF) ||
      ['critica', 'atencao'].includes(estadoV)
    ) {
      comFalha++
    }
  }
  return {
    total: quantidade,
    emUso,
    livres,
    comFalha,
    ocupacao: quantidade > 0 ? Math.round((emUso / quantidade) * 100) : 0,
  }
}

// Filtro rápido / por estado visual (usado pelos chips e pela legenda clicável)
export function portaCombinaFiltro(porta, estadoVisual, filtroId) {
  switch (filtroId) {
    case 'em_uso':
      return portaEmUso(porta)
    case 'livres':
      return estadoVisual === 'livre'
    case 'com_falha':
      return estadoVisual === 'critica' || estadoVisual === 'atencao'
    case 'reservadas':
      return estadoVisual === 'bloqueada'
    case 'est-livre':
      return estadoVisual === 'livre'
    case 'est-certificada':
      return estadoVisual === 'certificada'
    case 'est-aguardando':
      return estadoVisual === 'aguardando'
    case 'est-atencao':
      return estadoVisual === 'atencao'
    case 'est-critica':
      return estadoVisual === 'critica'
    case 'est-bloqueada':
      return estadoVisual === 'bloqueada'
    default:
      return true
  }
}

// Busca livre por nome, ponto de rede, dispositivo, VLAN ou observação
export function portaCombinaBusca(porta, termo) {
  const alvo = (termo || '').trim().toLowerCase()
  if (!alvo) return true
  return (
    texto(porta.nome).toLowerCase().includes(alvo) ||
    texto(porta.pontoRede?.identificacao).toLowerCase().includes(alvo) ||
    texto(porta.pontoRede?.local).toLowerCase().includes(alvo) ||
    texto(porta.dispositivoConectado?.nome).toLowerCase().includes(alvo) ||
    texto(porta.dispositivoConectado?.ip).includes(alvo) ||
    texto(porta.vlanNativa).includes(alvo) ||
    texto(porta.vlansPermitidas).includes(alvo) ||
    texto(porta.observacao).toLowerCase().includes(alvo)
  )
}

// ---------- Validações (funções puras, devolvem mapa de erros por chave) ----------

export function validarRack(form, sala, rackIdAtual) {
  const erros = {}
  const nome = texto(form.nome)
  if (!nome) erros.nome = 'Informe o nome do rack.'
  else if (
    (sala.racks || []).some(
      (rack) =>
        rack.id !== rackIdAtual &&
        texto(rack.nome).toLowerCase() === nome.toLowerCase()
    )
  ) {
    erros.nome = 'Já existe um rack com esse nome nesta sala.'
  }

  const altura = Number(form.alturaU)
  if (!Number.isInteger(altura) || altura < 1 || altura > 48) {
    erros.alturaU = 'Escolha a altura do rack.'
  } else if (rackIdAtual) {
    const rack = encontrarRack(sala, rackIdAtual)
    const maiorOcupada = Math.max(
      0,
      ...(rack?.equipamentos || []).map((eq) => eq.posicaoU || 0)
    )
    if (altura < maiorOcupada) {
      erros.alturaU = `Há equipamento na posição U${maiorOcupada}. A altura não pode ser menor que isso.`
    }
  }
  return erros
}

//Primeira porta que bloquearia a redução da quantidade de portas
export function portaBloqueanteReducao(equipamento, novaQuantidade) {
  const quantidade = Number(novaQuantidade) || 0
  if (quantidade >= (Number(equipamento.quantidadePortas) || 0)) return null
  const grupos =
    equipamento.tipo === 'switch'
      ? [portasComuns(equipamento)]
      : [portasComuns(equipamento), portasVerso(equipamento)]
  for (const grupo of grupos) {
    for (const porta of grupo) {
      if (
        porta.numero > quantidade &&
        portaTemDados(porta, equipamento.categoriaCaboPadrao)
      ) {
        return porta
      }
    }
  }
  return null
}

// Portas que serão removidas ao aplicar a nova quantidade.
export function portasRemovidasAoRedimensionar(equipamento, form) {
  const novaQuantidade = Number(form.quantidadePortas) || 0
  const grupos =
    equipamento.tipo === 'switch'
      ? [{ portas: portasComuns(equipamento), limite: novaQuantidade, tipo: 'porta' }]
      : [
          { portas: portasComuns(equipamento), limite: novaQuantidade, tipo: 'porta' },
          { portas: portasVerso(equipamento), limite: novaQuantidade, tipo: 'porta' },
        ]
  const removidas = []
  for (const grupo of grupos) {
    const ordenadas = [...grupo.portas].sort((a, b) => a.numero - b.numero)
    for (const porta of ordenadas.slice(grupo.limite)) {
      removidas.push({ porta, tipo: grupo.tipo })
    }
  }
  return removidas
}

// O que será perdido, em linguagem simples, para o diálogo de confirmação.
export function resumoPerdasReducao(removidas, categoriaPadrao = '') {
  const perdas = removidas.filter(({ porta }) =>
    portaTemDados(porta, categoriaPadrao)
  )
  const resumo = {
    total: removidas.length,
    comDados: perdas.length,
    vinculos: perdas.filter(({ porta }) => porta.vinculo).length,
    pontos: perdas.filter(
      ({ porta }) =>
        porta.pontoRede?.pontoId || texto(porta.pontoRede?.identificacao)
    ).length,
    descricoes: perdas.slice(0, 5).map(({ porta }) =>
      `Porta ${porta.numero}${porta.lado ? ` (${porta.lado})` : ''}`
    ),
  }
  if (perdas.length > 5) {
    resumo.descricoes.push(`e mais ${perdas.length - 5} item(ns)`)
  }
  return resumo
}

export function validarEquipamento(form, rack, equipamentoIdAtual, opcoes = {}) {
  const erros = {}
  const tipo = form.tipo
  const nome = texto(form.nome)
  if (!nome) erros.nome = 'Informe o nome do equipamento.'

  const quantidade = Number(form.quantidadePortas)
  if (!Number.isInteger(quantidade) || quantidade < 1 || quantidade > 96) {
    erros.quantidadePortas = 'Informe uma quantidade de portas entre 1 e 96.'
  }

  if (tipo === 'switch') {
    const ip = texto(form.ipGerencia)
    if (ip && !IPV4_REGEX.test(ip)) {
      erros.ipGerencia = 'Informe um IPv4 válido (ex.: 192.168.10.24).'
    }
  }

  const posicao = Number(form.posicaoU)
  // O cadastro atual usa 1U por equipamento; se a altura vier no formulário,
  // a validação já considera o intervalo inteiro (início + altura - 1).
  const alturaEquipamento =
    Number.isInteger(Number(form.alturaU)) && Number(form.alturaU) > 0
      ? Number(form.alturaU)
      : 1
  if (!Number.isInteger(posicao) || posicao < 1 || posicao > rack.alturaU) {
    erros.posicaoU = `Escolha uma posição entre U1 e U${rack.alturaU}.`
  } else if (posicao + alturaEquipamento - 1 > rack.alturaU) {
    erros.posicaoU = `O equipamento ocuparia até a U${
      posicao + alturaEquipamento - 1
    }, mas o rack vai até U${rack.alturaU}.`
  } else {
    const conflito = conflitoDePosicao(
      rack,
      posicao,
      alturaEquipamento,
      equipamentoIdAtual
    )
    if (conflito) {
      erros.posicaoU = `A posição U${conflito.posicao} está ocupada por “${
        conflito.equipamento.nome || 'outro equipamento'
      }”.`
    }
  }

  // Reduzir quantidade é permitido: a tela mostra as perdas e pede
  // confirmação antes de gravar (portasRemovidasAoRedimensionar). Aqui não
  // há erro de validação — a confirmação é uma decisão do usuário.
  return erros
}

// ---------- Mutações (recarregam do storage, aplicam e salvam) ----------

// ----- Racks -----

export function criarRack(salaId, dados) {
  const salas = carregarSalas()
  const sala = encontrarSala(salas, salaId)
  if (!sala) return null
  const rack = {
    id: criarIdItem('rack'),
    salaId,
    nome: texto(dados.nome),
    alturaU: Number(dados.alturaU),
    localizacao: texto(dados.localizacao),
    observacoes: texto(dados.observacoes),
    equipamentos: [],
  }
  sala.racks = [...(sala.racks || []), rack]
  salvarSalas(salas)
  return rack
}

export function editarRack(salaId, rackId, dados) {
  const salas = carregarSalas()
  const sala = encontrarSala(salas, salaId)
  const rack = sala && encontrarRack(sala, rackId)
  if (!rack) return null
  Object.assign(rack, {
    nome: texto(dados.nome),
    alturaU: Number(dados.alturaU),
    localizacao: texto(dados.localizacao),
    observacoes: texto(dados.observacoes),
  })
  salvarSalas(salas)
  return rack
}

// Remove todos os vínculos que apontam para o equipamento, em TODAS as salas:
// com vínculos entre salas, a porta que guarda o espelho pode estar em outra
// sala que não a do equipamento excluído.
function limparVinculosDeEquipamento(salas, equipamentoId) {
  for (const sala of salas) {
    for (const rack of sala.racks || []) {
      for (const equipamento of rack.equipamentos || []) {
        for (const porta of equipamento.portas || []) {
          if (vinculoApontaParaEquipamento(porta.vinculo, equipamentoId)) {
            porta.vinculo = null
          }
        }
      }
    }
  }
}

// Remove do array de falhas da sala as falhas ATIVAS vinculadas às portas do
// equipamento. Falhas já resolvidas permanecem como histórico.
function removerFalhasDasPortas(sala, equipamento) {
  const falhaIds = new Set(
    (equipamento.portas || []).map((porta) => porta.falhaId).filter(Boolean)
  )
  if (falhaIds.size === 0) return
  sala.falhas = (sala.falhas || []).filter(
    (falha) => !falhaIds.has(falha.id) || falha.status === 'resolvida'
  )
}

// Quantidade de vínculos e falhas ATIVAS que serão perdidos ao excluir
export function impactosExclusaoEquipamento(sala, equipamento) {
  let vinculos = 0
  const falhaIds = new Set()
  for (const porta of equipamento.portas || []) {
    if (porta.vinculo) vinculos++
    if (porta.falhaId) falhaIds.add(porta.falhaId)
  }
  const falhas = (sala.falhas || []).filter(
    (falha) => falhaIds.has(falha.id) && falha.status !== 'resolvida'
  ).length
  return { vinculos, falhas }
}

export function excluirRack(salaId, rackId) {
  const salas = carregarSalas()
  const sala = encontrarSala(salas, salaId)
  const rack = sala && encontrarRack(sala, rackId)
  if (!rack) return null
  for (const equipamento of rack.equipamentos || []) {
    limparVinculosDeEquipamento(salas, equipamento.id)
    removerFalhasDasPortas(sala, equipamento)
  }
  sala.racks = (sala.racks || []).filter((item) => item.id !== rackId)
  salvarSalas(salas)
  return true
}

// ----- Equipamentos -----

// Ajusta um grupo de portas (comuns/frente/verso) para a nova quantidade.
// Devolve { lista, removidas } ou { erro } quando há dados acima do limite
// e a redução ainda não foi confirmada pela tela.
function ajustarGrupoPortas(
  lista,
  novaQuantidade,
  criar,
  categoriaPadrao,
  permitirPerda
) {
  const ordenadas = [...lista].sort((a, b) => a.numero - b.numero)
  if (novaQuantidade === ordenadas.length) return { lista: ordenadas, removidas: [] }
  if (novaQuantidade > ordenadas.length) {
    const novas = []
    for (let i = ordenadas.length + 1; i <= novaQuantidade; i++) {
      novas.push(criar(i))
    }
    return { lista: [...ordenadas, ...novas], removidas: [] }
  }
  const removidas = ordenadas.filter((porta) => porta.numero > novaQuantidade)
  if (
    !permitirPerda &&
    removidas.some((porta) => portaTemDados(porta, categoriaPadrao))
  ) {
    return { erro: true }
  }
  return {
    lista: ordenadas.filter((porta) => porta.numero <= novaQuantidade),
    removidas,
  }
}

// Desfaz, em qualquer sala, tudo que apontava para as portas removidas.
// Chamado apenas após a confirmação da redução, antes de salvar o equipamento.
// O outro lado do vínculo é resolvido globalmente (resolverOutraPorta): com
// vínculos entre salas, a porta espelho pode não estar na sala do equipamento.
function limparPortasRemovidas(salas, sala, equipamento, removidas) {
  if (removidas.length === 0) return
  for (const porta of removidas) {
    const achado = resolverOutraPorta(salas, sala, porta.vinculo)
    if (
      achado &&
      vinculoApontaPara(achado.porta.vinculo, equipamento.id, porta.id)
    ) {
      achado.porta.vinculo = null
    }
    const pontoId = porta.pontoRede?.pontoId
    if (pontoId) {
      for (const ponto of sala.pontos || []) {
        if (ponto.id !== pontoId) continue
        if (ponto.patchPanelId === equipamento.id && ponto.portaPatchPanelId === porta.id) {
          ponto.patchPanelId = null
          ponto.portaPatchPanelId = null
          ponto.portaPatchPanel = null
        }
        if (ponto.switchId === equipamento.id && ponto.portaSwitchId === porta.id) {
          ponto.switchId = null
          ponto.portaSwitchId = null
          ponto.portaSwitch = null
        }
      }
    }
  }
  // Falhas ATIVAS dessas portas saem da aba Falhas; resolvidas ficam no
  // histórico (o id da porta removida deixa de existir).
  removerFalhasDasPortas(sala, { portas: removidas })
}

function redimensionarPortas(salas, sala, equipamento, opcoes = {}) {
  const permitirPerda = Boolean(opcoes.confirmarReducao)
  const quantidade = Number(equipamento.quantidadePortas) || 0
  const padrao = equipamento.categoriaCaboPadrao || ''
  let removidas = []
  if (equipamento.tipo === 'switch') {
    const comuns = portasComuns(equipamento)
    const ajuste = ajustarGrupoPortas(
      comuns,
      quantidade,
      (i) => criarPortaBase(i),
      padrao,
      permitirPerda
    )
    if (ajuste.erro) return false
    removidas = ajuste.removidas
    equipamento.portas = ajuste.lista
  } else {
    const frentes = portasComuns(equipamento)
    const versos = portasVerso(equipamento)
    const ajusteFrente = ajustarGrupoPortas(
      frentes,
      quantidade,
      (i) => criarPortaBase(i, { lado: 'frente', categoriaCabo: padrao }),
      padrao,
      permitirPerda
    )
    const ajusteVerso = ajustarGrupoPortas(
      versos,
      quantidade,
      (i) => criarPortaBase(i, { lado: 'verso', categoriaCabo: padrao }),
      padrao,
      permitirPerda
    )
    if (ajusteFrente.erro || ajusteVerso.erro) return false
    removidas = [...ajusteFrente.removidas, ...ajusteVerso.removidas]
    equipamento.portas = [...ajusteFrente.lista, ...ajusteVerso.lista]
  }
  limparPortasRemovidas(salas, sala, equipamento, removidas)
  return true
}

export function criarEquipamento(salaId, rackId, dados) {
  const salas = carregarSalas()
  const sala = encontrarSala(salas, salaId)
  const rack = sala && encontrarRack(sala, rackId)
  if (!rack) return null
  // Criação idempotente: o id vem do formulário e é reutilizado em retentativas
  // (ex.: clique duplo ou nova tentativa após falha), sem duplicar o item.
  const id = texto(dados.id) || criarIdItem('equip')
  const existente = encontrarEquipamentoEmRack(rack, id)
  if (existente) {
    // Mesmo id de uma tentativa anterior: regrava o estado atual em vez de
    // duplicar. Assim uma retentativa após falha realmente persiste o item.
    salvarSalas(salas)
    return existente
  }
  const equipamento = {
    id,
    rackId,
    tipo: dados.tipo,
    nome: texto(dados.nome),
    modelo: texto(dados.modelo),
    quantidadePortas: Number(dados.quantidadePortas),
    posicaoU: Number(dados.posicaoU),
    ipGerencia: texto(dados.ipGerencia),
    categoriaCaboPadrao: dados.tipo === 'patch_panel' ? dados.categoriaCaboPadrao : '',
    observacoes: texto(dados.observacoes),
    portas: [],
  }
  equipamento.portas = gerarPortas(equipamento)
  rack.equipamentos = [...(rack.equipamentos || []), equipamento]
  salvarSalas(salas)
  return equipamento
}

export function editarEquipamento(salaId, rackId, equipamentoId, dados) {
  const salas = carregarSalas()
  const sala = encontrarSala(salas, salaId)
  const rack = sala && encontrarRack(sala, rackId)
  const equipamento = rack && encontrarEquipamentoEmRack(rack, equipamentoId)
  if (!equipamento) return null

  // Nunca alterar o cache se a redução não foi confirmada e há perdas.
  const removidas = portasRemovidasAoRedimensionar(equipamento, dados)
  if (!dados.confirmarReducao && removidas.length > 0) {
    const perdas = resumoPerdasReducao(
      removidas,
      equipamento.categoriaCaboPadrao || ''
    )
    if (perdas.comDados > 0) return null
  }

  Object.assign(equipamento, {
    nome: texto(dados.nome),
    modelo: texto(dados.modelo),
    quantidadePortas: Number(dados.quantidadePortas),
    posicaoU: Number(dados.posicaoU),
    ipGerencia: texto(dados.ipGerencia),
    categoriaCaboPadrao:
      equipamento.tipo === 'patch_panel' ? dados.categoriaCaboPadrao : '',
    observacoes: texto(dados.observacoes),
  })
  if (!redimensionarPortas(salas, sala, equipamento, dados)) return null
  salvarSalas(salas)
  return equipamento
}

export function excluirEquipamento(salaId, rackId, equipamentoId) {
  const salas = carregarSalas()
  const sala = encontrarSala(salas, salaId)
  const rack = sala && encontrarRack(sala, rackId)
  const equipamento = rack && encontrarEquipamentoEmRack(rack, equipamentoId)
  if (!equipamento) return null
  limparVinculosDeEquipamento(salas, equipamentoId)
  removerFalhasDasPortas(sala, equipamento)
  rack.equipamentos = (rack.equipamentos || []).filter(
    (eq) => eq.id !== equipamentoId
  )
  salvarSalas(salas)
  return true
}

// ----- Portas -----

// Aplica a edição de uma porta, tratando o vínculo bidirecional:
// desfaz o vínculo anterior dos dois lados (mesmo quando o destino está em
// outra sala), espelha o novo e por fim sincroniza a categoria do cabo entre
// os dois lados.
export function salvarPorta(salaId, equipamentoId, portaId, dados) {
  const salas = carregarSalas()
  const sala = encontrarSala(salas, salaId)
  const equipamento = sala && encontrarEquipamentoNaSala(sala, equipamentoId)
  const porta = equipamento && encontrarPorta(equipamento, portaId)
  if (!porta) return null

  // 0. Retrato dos valores atuais (para o histórico das mudanças)
  const antes = {
    nome: porta.nome,
    estado: porta.estado,
    vinculo: porta.vinculo,
    pontoRede: { ...porta.pontoRede },
    dispositivoConectado: { ...porta.dispositivoConectado },
    ultimoTeste: porta.ultimoTeste,
    categoriaCabo: porta.categoriaCabo,
    comprimentoM: porta.comprimentoM,
    velocidade: porta.velocidade,
    poe: porta.poe,
    vlanNativa: porta.vlanNativa,
    vlansPermitidas: porta.vlansPermitidas,
    observacao: porta.observacao,
  }

  // 1. Vínculo — antigo é desfeito dos dois lados (o destino pode estar em
  //    outra sala); novo é espelhado na porta de destino, onde ela estiver
  const vinculoAntigo = normalizarVinculo(sala, porta.vinculo)
  const vinculoNovo = normalizarVinculo(sala, dados.vinculo)
  if (vinculoAntigo) {
    const achadoAntigo = resolverOutraPorta(salas, sala, vinculoAntigo)
    if (
      vinculoApontaPara(
        achadoAntigo?.porta?.vinculo,
        equipamento.id,
        portaId
      )
    ) {
      achadoAntigo.porta.vinculo = null
    }
  }
  let portaAlvo = null
  if (vinculoNovo) {
    const achadoNovo = resolverOutraPorta(salas, sala, vinculoNovo)
    portaAlvo = achadoNovo?.porta || null
    const alvoEquip = achadoNovo?.equipamento || null
    const mesmoEquipamento = alvoEquip?.id === equipamento.id
    if (portaAlvo && !(mesmoEquipamento && portaAlvo.id === porta.id)) {
      // Defesa: se o alvo tinha outro vínculo, também desfaz — o terceiro
      // lado pode estar em qualquer sala
      if (
        portaAlvo.vinculo &&
        !vinculoApontaPara(portaAlvo.vinculo, equipamento.id, porta.id)
      ) {
        const achadoTerceiro = resolverOutraPorta(
          salas,
          sala,
          portaAlvo.vinculo
        )
        if (
          vinculoApontaPara(
            achadoTerceiro?.porta?.vinculo,
            alvoEquip.id,
            portaAlvo.id
          )
        ) {
          achadoTerceiro.porta.vinculo = null
        }
      }
      portaAlvo.vinculo = criarVinculo(equipamento, porta)
      porta.vinculo = criarVinculo(alvoEquip, portaAlvo)
    } else {
      porta.vinculo = null
    }
  } else {
    porta.vinculo = null
  }

  // 2. Demais campos
  Object.assign(porta, {
    nome: texto(dados.nome),
    estado: dados.estado || 'ativa',
    categoriaCabo: dados.categoriaCabo || '',
    comprimentoM: dados.comprimentoM || '',
    velocidade: dados.velocidade || 'auto',
    poe: dados.poe || 'desligado',
    vlanNativa: texto(dados.vlanNativa),
    vlansPermitidas: texto(dados.vlansPermitidas),
    ultimoTeste: dados.ultimoTeste || 'SEM_TESTE',
    observacao: texto(dados.observacao),
    dispositivoConectado: {
      tipo: dados.dispositivoConectado?.tipo || '',
      nome: texto(dados.dispositivoConectado?.nome),
      mac: texto(dados.dispositivoConectado?.mac),
      ip: texto(dados.dispositivoConectado?.ip),
    },
    pontoRede: (() => {
      // Preserva o vínculo com o ponto estruturado (pontoId) quando o campo
      // de identificação continua preenchido; limpa quando esvaziado.
      const pontoIdAnterior = porta.pontoRede?.pontoId || null
      const identificacao = texto(dados.pontoRede?.identificacao)
      return {
        pontoId: identificacao
          ? (dados.pontoRede?.pontoId ?? pontoIdAnterior)
          : null,
        identificacao,
        local: texto(dados.pontoRede?.local),
      }
    })(),
  })

  // 3. Sincroniza a categoria do cabo entre os dois lados do vínculo
  //    (após o assign, para não ser sobrescrita por um campo vazio)
  if (porta.vinculo && portaAlvo) {
    if (!porta.categoriaCabo && portaAlvo.categoriaCabo) {
      porta.categoriaCabo = portaAlvo.categoriaCabo
    } else if (!portaAlvo.categoriaCabo && porta.categoriaCabo) {
      portaAlvo.categoriaCabo = porta.categoriaCabo
    }
  }

  // 4. Histórico — registra o que mudou em relação ao retrato inicial
  const registros = []
  if (!vinculosIguais(antes.vinculo, porta.vinculo)) {
    if (porta.vinculo) {
      registros.push(`Vinculada a ${descricaoVinculoPorId(sala, porta.vinculo)}`)
    } else {
      registros.push(
        `Vínculo com ${descricaoVinculoPorId(sala, antes.vinculo)} removido`
      )
    }
  }
  if (antes.pontoRede.identificacao !== porta.pontoRede.identificacao) {
    if (porta.pontoRede.identificacao) {
      registros.push(`Porta vinculada ao ponto ${porta.pontoRede.identificacao}`)
    } else {
      registros.push('Vínculo com o ponto de rede removido')
    }
  }
  const tinhaDisp = Boolean(
    antes.dispositivoConectado.tipo || texto(antes.dispositivoConectado.nome)
  )
  const temDisp = Boolean(
    porta.dispositivoConectado.tipo || texto(porta.dispositivoConectado.nome)
  )
  if (tinhaDisp !== temDisp) {
    if (temDisp) {
      registros.push(
        `Dispositivo conectado: ${
          porta.dispositivoConectado.nome || 'dispositivo'
        }`
      )
    } else {
      registros.push('Dispositivo desconectado')
    }
  }
  if (antes.estado !== porta.estado) {
    registros.push(
      `Estado: ${ROTULO_ESTADO_CAMPO[antes.estado] || antes.estado || 'Ativa'} → ${
        ROTULO_ESTADO_CAMPO[porta.estado] || porta.estado
      }`
    )
  }
  if (antes.ultimoTeste !== porta.ultimoTeste) {
    if (porta.ultimoTeste === 'SEM_TESTE') {
      registros.push('Resultado de teste removido')
    } else {
      registros.push(`Teste ${porta.ultimoTeste} registrado`)
      porta.dataUltimoTeste = agoraISO()
    }
  }
  const mudouOutros =
    antes.nome !== porta.nome ||
    antes.categoriaCabo !== porta.categoriaCabo ||
    antes.comprimentoM !== porta.comprimentoM ||
    antes.velocidade !== porta.velocidade ||
    antes.poe !== porta.poe ||
    antes.vlanNativa !== porta.vlanNativa ||
    antes.vlansPermitidas !== porta.vlansPermitidas ||
    antes.observacao !== porta.observacao
  if (mudouOutros && registros.length === 0) {
    registros.push('Dados da porta atualizados')
  }
  registros.forEach((registro) => registrarHistorico(porta, registro))

  salvarSalas(salas)
  return porta
}

// Edição em lote: aplica apenas as chaves presentes em `campos`
// (campos vazios significam "manter o valor atual")
export function salvarPortasLote(salaId, equipamentoId, portaIds, campos) {
  const salas = carregarSalas()
  const sala = encontrarSala(salas, salaId)
  const equipamento = sala && encontrarEquipamentoNaSala(sala, equipamentoId)
  if (!equipamento) return null
  let alteradas = 0
  for (const portaId of portaIds) {
    const porta = encontrarPorta(equipamento, portaId)
    if (!porta) continue
    Object.assign(porta, campos)
    alteradas++
  }
  if (alteradas > 0) salvarSalas(salas)
  return { alteradas }
}

// ----- Falhas de porta -----

// Rótulo do alvo da falha no formato "EQUIP / porta N (lado)"
export function alvoFalhaPorta(equipamento, porta) {
  const sufixo = porta.lado ? ` (${porta.lado})` : ''
  return `${equipamento.nome} / ${rotuloPortaSimples(porta)}${sufixo}`
}

// Registra uma falha na seção "Falhas e manutenção" da sala e vincula à porta
export function registrarFalhaPorta(
  salaId,
  equipamentoId,
  portaId,
  { gravidade, descricao }
) {
  const salas = carregarSalas()
  const sala = encontrarSala(salas, salaId)
  const equipamento = sala && encontrarEquipamentoNaSala(sala, equipamentoId)
  const porta = equipamento && encontrarPorta(equipamento, portaId)
  if (!porta) return null

  const falha = {
    id: criarIdItem('falha'),
    alvo: alvoFalhaPorta(equipamento, porta),
    descricao: texto(descricao),
    dataIdentificacao: hojeISO(),
    gravidade: gravidade || 'baixa',
    status: 'aberta',
    historicoManutencao: [],
  }
  sala.falhas = [...(sala.falhas || []), falha]
  porta.falhaId = falha.id
  registrarHistorico(
    porta,
    `Falha aberta: ${texto(descricao) || 'sem descrição'}`
  )
  salvarSalas(salas)
  return falha
}

// Registra o resultado de um teste de certificação na porta
// (PASS/FAIL), com data e hora do registro no app.
export function registrarTestePorta(salaId, equipamentoId, portaId, resultado) {
  const salas = carregarSalas()
  const sala = encontrarSala(salas, salaId)
  const equipamento = sala && encontrarEquipamentoNaSala(sala, equipamentoId)
  const porta = equipamento && encontrarPorta(equipamento, portaId)
  if (!porta) return null
  const teste = resultado === 'PASS' ? 'PASS' : 'FAIL'
  porta.ultimoTeste = teste
  porta.dataUltimoTeste = agoraISO()
  registrarHistorico(porta, `Teste ${teste} registrado`)
  salvarSalas(salas)
  return porta
}

// Libera a porta: desfaz os vínculos (dispositivo, ponto de rede e vínculo
// bidirecional, mesmo quando o destino está em outra sala). Mantém nome,
// estado, categoria do cabo, resultado do teste e observação.
export function liberarPorta(salaId, equipamentoId, portaId) {
  const salas = carregarSalas()
  const sala = encontrarSala(salas, salaId)
  const equipamento = sala && encontrarEquipamentoNaSala(sala, equipamentoId)
  const porta = equipamento && encontrarPorta(equipamento, portaId)
  if (!porta) return null

  const vinculo = normalizarVinculo(sala, porta.vinculo)
  if (vinculo) {
    const achado = resolverOutraPorta(salas, sala, vinculo)
    if (vinculoApontaPara(achado?.porta?.vinculo, equipamento.id, portaId)) {
      achado.porta.vinculo = null
    }
  }
  porta.vinculo = null
  porta.dispositivoConectado = { tipo: '', nome: '', mac: '', ip: '' }
  porta.pontoRede = { pontoId: null, identificacao: '', local: '' }
  registrarHistorico(porta, 'Porta liberada')
  salvarSalas(salas)
  return porta
}
