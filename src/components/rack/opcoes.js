// Opções do módulo de racks: estados visuais das portas, tipos de dispositivo,
// velocidades, PoE, alturas e demais listas fixas usadas nas páginas.

import {
  MonitorIcon,
  PrinterIcon,
  AccessPointIcon,
  CameraIcon,
  PhoneIcon,
  BoxIcon,
  PlugIcon,
  CheckCircleIcon,
  ClockIcon,
  XCircleIcon,
  WrenchIcon,
  LinkArrowsIcon,
  LockIcon,
} from '../icons'
import { CATEGORIAS_CABO } from '../sala/opcoes'
import {
  QTD_SLOTS_SFP,
  PADROES_SLOT_SFP,
  VELOCIDADES_MODULO_SFP,
  TIPOS_MODULO_SFP,
  CONECTORES_MODULO_SFP,
  padraoSlotSfpInfo,
  velocidadeModuloSfpInfo,
  tipoModuloSfpInfo,
} from '../../utils/sfp'

export { CATEGORIAS_CABO }
export { opcoesQuantidadeSlotsSfp } from '../../utils/sfp'

// Estados visuais das portas — SEMPRE calculados a partir dos dados
// (utils/racks.js → calcularEstadoPorta), nunca salvos.
// A ordem define também a ordem da legenda.
export const ESTADOS_PORTA = [
  {
    id: 'livre',
    label: 'Livre',
    selo: 'Livre',
    cor: 'var(--surface)',
    borda: 'var(--border)',
    texto: 'var(--text-muted)',
    Icone: PlugIcon,
    iconeFundo: 'var(--text-subtle)',
    descricao: 'Livre: nada conectado',
  },
  {
    id: 'certificada',
    label: 'Em uso (certificada)',
    selo: 'Em uso e certificada',
    curto: 'Certificada',
    cor: 'var(--success-strong)',
    borda: 'var(--success-strong)',
    texto: 'var(--success-fg)',
    Icone: CheckCircleIcon,
    iconeFundo: 'var(--bg-ink)',
    descricao: 'Em uso e certificada: último teste PASS',
  },
  {
    id: 'aguardando',
    label: 'Em uso (aguardando teste)',
    selo: 'Em uso, aguardando teste',
    curto: 'Aguardando teste',
    cor: 'var(--link-bg)',
    borda: 'var(--link-bg)',
    texto: 'var(--link)',
    Icone: ClockIcon,
    iconeFundo: 'var(--on-primary)',
    descricao: 'Em uso, aguardando teste de certificação',
  },
  {
    id: 'uplink',
    label: 'Uplink',
    selo: 'Uplink ou tronco',
    curto: 'Uplink',
    cor: 'var(--cta)',
    borda: 'var(--cta)',
    texto: 'var(--purple-fg)',
    Icone: LinkArrowsIcon,
    iconeFundo: 'var(--on-primary)',
    descricao: 'Uplink ou tronco: liga a outro switch ou rack',
  },
  {
    id: 'atencao',
    label: 'Atenção',
    selo: 'Atenção ou manutenção',
    curto: 'Atenção',
    cor: 'var(--warning-strong)',
    borda: 'var(--warning-strong)',
    texto: 'var(--warning-fg)',
    Icone: WrenchIcon,
    iconeFundo: 'var(--bg-ink)',
    descricao: 'Atenção ou em manutenção: falha leve ou em andamento',
  },
  {
    id: 'critica',
    label: 'Falha crítica',
    selo: 'Falha crítica',
    curto: 'Crítica',
    cor: 'var(--danger-strong)',
    borda: 'var(--danger-strong)',
    texto: 'var(--danger-fg)',
    Icone: XCircleIcon,
    iconeFundo: 'var(--on-primary)',
    descricao: 'Teste FAIL ou falha crítica aberta',
  },
  {
    id: 'bloqueada',
    label: 'Desativada/Reservada',
    selo: 'Desativada ou reservada',
    curto: 'Reservada',
    cor: 'var(--surface-ink)',
    borda: 'var(--surface-ink)',
    texto: 'var(--text-muted)',
    Icone: LockIcon,
    iconeFundo: 'var(--on-primary)',
    descricao: 'Desativada ou reservada',
  },
]

export function estadoPortaInfo(id) {
  return ESTADOS_PORTA.find((estado) => estado.id === id) || ESTADOS_PORTA[0]
}

// Tipos de dispositivo que podem estar conectados a uma porta.
// "Outro switch" e "Patch panel" foram REMOVIDOS: ligações com switches e
// patch panels são feitas pelo campo "Vínculos" (SeletorVinculo), não pelo
// dispositivo conectado. Registros legados migram em utils/migracao.js.
export const TIPOS_DISPOSITIVO = [
  { id: 'computador', label: 'Computador', Icone: MonitorIcon },
  { id: 'impressora', label: 'Impressora', Icone: PrinterIcon },
  { id: 'access_point', label: 'Access point', Icone: AccessPointIcon },
  { id: 'camera', label: 'Câmera', Icone: CameraIcon },
  { id: 'telefone', label: 'Telefone', Icone: PhoneIcon },
  { id: 'outro', label: 'Outro', Icone: BoxIcon },
]

export function dispositivoInfo(id) {
  return TIPOS_DISPOSITIVO.find((tipo) => tipo.id === id) || null
}

export function rotuloDispositivo(id) {
  const info = dispositivoInfo(id)
  return info ? info.label : 'Outro'
}

// Estado do campo "estado" da porta (diferente do estado VISUAL calculado)
export const ESTADOS_CAMPO = [
  { id: 'ativa', label: 'Ativa' },
  { id: 'desativada', label: 'Desativada' },
  { id: 'reservada', label: 'Reservada' },
]

export const VELOCIDADES = [
  { id: 'auto', label: 'Auto' },
  { id: '10/100', label: '10/100' },
  { id: '1gbps', label: '1 Gbps' },
  { id: '2.5gbps', label: '2,5 Gbps' },
  { id: '10gbps', label: '10 Gbps' },
]

export function rotuloVelocidade(id) {
  const info = VELOCIDADES.find((vel) => vel.id === id)
  return info ? info.label : '—'
}

export const MODOS_POE = [
  { id: 'desligado', label: 'Desligado' },
  { id: 'poe', label: 'PoE' },
  { id: 'poe+', label: 'PoE+' },
  { id: 'poe++', label: 'PoE++' },
]

export function rotuloPoe(id) {
  const info = MODOS_POE.find((modo) => modo.id === id)
  return info ? info.label : '—'
}

export const ULTIMOS_TESTES = [
  { id: 'SEM_TESTE', label: 'Sem teste' },
  { id: 'PASS', label: 'PASS' },
  { id: 'FAIL', label: 'FAIL' },
]

export function rotuloTeste(id) {
  const info = ULTIMOS_TESTES.find((teste) => teste.id === id)
  return info ? info.label : 'Sem teste'
}

export const ALTURAS_RACK = [12, 16, 24, 42, 48]

// CampoSelect lê `valor` — usar `id` aqui fazia o select devolver o texto do
// label ("24 portas") e a quantidade virar NaN ao gerar as portas.
export const PORTAS_SWITCH = [
  { valor: '8', label: '8 portas' },
  { valor: '16', label: '16 portas' },
  { valor: '24', label: '24 portas' },
  { valor: '48', label: '48 portas' },
  { valor: 'custom', label: 'Personalizado' },
]

export const PORTAS_PATCH_PANEL = [
  { valor: '12', label: '12 portas' },
  { valor: '24', label: '24 portas' },
  { valor: '48', label: '48 portas' },
  { valor: 'custom', label: 'Personalizado' },
]

// Slots SFP são slots padronizados e removíveis, não "portas de uplink".
// As regras ficam em utils/sfp.js (camada de dados sem JSX); reexportamos
// para os componentes do módulo de racks.
export {
  QTD_SLOTS_SFP,
  PADROES_SLOT_SFP,
  VELOCIDADES_MODULO_SFP,
  TIPOS_MODULO_SFP,
  CONECTORES_MODULO_SFP,
  padraoSlotSfpInfo,
  velocidadeModuloSfpInfo,
  tipoModuloSfpInfo,
}

// Rótulo curto e inequívoco: as numerações RJ45 e SFP são independentes.
export function rotuloPortaCurto(porta) {
  return porta?.sfp ? `Slot SFP ${porta.numero}` : `Porta ${porta.numero}`
}

export const LADOS_PATCH_PANEL = [
  { id: 'frente', label: 'Frente (lado do switch)' },
  { id: 'verso', label: 'Verso (lado dos pontos de rede)' },
]

export const ROTULO_LADO = {
  frente: 'Frente',
  verso: 'Verso',
}

// Filtros rápidos acima da tabela de portas
export const FILTROS_RAPIDOS = [
  { id: 'todas', label: 'Todas' },
  { id: 'em_uso', label: 'Em uso' },
  { id: 'livres', label: 'Livres' },
  { id: 'com_falha', label: 'Com falha' },
  { id: 'reservadas', label: 'Reservadas' },
  { id: 'uplink', label: 'SFP conectado' },
]
