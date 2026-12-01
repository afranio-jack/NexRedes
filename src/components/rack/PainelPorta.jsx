// Painel lateral da porta (drawer) — componente único usado pelas páginas
// de switch e de patch panel:
// - aba "Resumo" (abre primeiro, somente leitura): localização, conexão,
//   cadeia do cabo, cabo, rede, certificação (teste rápido), falhas,
//   histórico e observações;
// - aba "Editar": formulário com todos os campos da porta;
// - lote: apenas os campos comuns (campos vazios mantêm os valores atuais).
// Setas ‹ › navegam entre as portas; alterações não aplicadas pedem
// confirmação antes de fechar ou trocar de porta.

import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import {
  XIcon,
  AlertTriangleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ArrowRightIcon,
  PlugIcon,
  NetworkIcon,
  SwitchIcon,
  PatchPanelIcon,
  BoxIcon,
  PencilIcon,
  CheckCircleIcon,
  SfpIcon,
} from '../icons'
import { CampoInput, CampoSelect, CampoTextarea } from '../sala/Campo'
import ConfirmDialog from '../sala/ConfirmDialog'
import SeletorVinculo from './SeletorVinculo'
import SeletorPontoRede from './SeletorPontoRede'
import {
  ESTADOS_CAMPO,
  TIPOS_DISPOSITIVO,
  CATEGORIAS_CABO,
  VELOCIDADES,
  MODOS_POE,
  ULTIMOS_TESTES,
  ROTULO_LADO,
  estadoPortaInfo,
  dispositivoInfo,
  rotuloDispositivo,
  rotuloVelocidade,
  rotuloPoe,
  rotuloTeste,
  rotuloPortaCurto,
  PADROES_SLOT_SFP,
  VELOCIDADES_MODULO_SFP,
  TIPOS_MODULO_SFP,
  CONECTORES_MODULO_SFP,
  padraoSlotSfpInfo,
  tipoModuloSfpInfo,
  velocidadeModuloSfpInfo,
} from './opcoes'
import { GRAVIDADES, STATUS_FALHA } from '../sala/opcoes'
import {
  calcularEstadoPorta,
  falhaAtivaDaPorta,
  buscarPortaVinculada,
  portaEmUso,
} from '../../utils/racks'
import { validarModuloSfp } from '../../utils/sfp'
import { pontoDoPainel } from '../../utils/pontos'
import { ultimoTesteDe } from '../../utils/testes'
import { api } from '../../utils/api'
import { formatarDataRelativa, formatarDataHora } from '../../utils/datas'
import '../sala/SalaModal.css'
import './rack.css'

const OPCOES_ESTADO = ESTADOS_CAMPO.map((item) => ({
  valor: item.id,
  label: item.label,
}))

const OPCOES_DISPOSITIVO = [{ valor: '', label: 'Nenhum' }].concat(
  TIPOS_DISPOSITIVO.map((item) => ({ valor: item.id, label: item.label }))
)

function opcoesTeste() {
  return ULTIMOS_TESTES.map((item) => ({ valor: item.id, label: item.label }))
}

const OPCOES_PADRAO_SFP = PADROES_SLOT_SFP.map((item) => ({
  valor: item.id,
  label: item.label,
}))
const OPCOES_VELOCIDADE_SFP = VELOCIDADES_MODULO_SFP.map((item) => ({
  valor: item.id,
  label: item.label,
}))
const OPCOES_TIPO_SFP = TIPOS_MODULO_SFP.map((item) => ({
  valor: item.id,
  label: item.label,
}))
const OPCOES_CONECTOR_SFP = CONECTORES_MODULO_SFP.map((valor) => ({
  valor,
  label: valor,
}))

function moduloEhFibra(tipo) {
  return Boolean(tipoModuloSfpInfo(tipo)?.fibra)
}

function rotuloGravidade(id) {
  return GRAVIDADES.find((item) => item.id === id)?.label || id || 'Baixa'
}

function rotuloStatusFalha(id) {
  return STATUS_FALHA.find((item) => item.id === id)?.label || id || 'Aberta'
}

function Secao({ titulo, id, children }) {
  return (
    <section className="painel-secao" id={id}>
      <h4>{titulo}</h4>
      {children}
    </section>
  )
}

// ---------- Cadeia do cabo (Resumo) ----------

function itemPontoRede(pontoRede) {
  const identificacao = (pontoRede?.identificacao || '').trim()
  return {
    titulo: 'Ponto de rede',
    icone: NetworkIcon,
    rotulo: identificacao
      ? `${identificacao}${pontoRede.local ? ` — ${pontoRede.local}` : ''}`
      : '',
  }
}

function itemPortaVinculada(achado, titulo) {
  if (achado?.porta) {
    const lado = achado.porta.lado ? ` (${ROTULO_LADO[achado.porta.lado]})` : ''
    return {
      titulo,
      icone:
        achado.equipamento.tipo === 'switch' ? SwitchIcon : PatchPanelIcon,
      rotulo: `${achado.equipamento.nome} / ${rotuloPortaCurto(achado.porta)}${lado}`,
      clicavel: {
        equipamentoId: achado.equipamento.id,
        portaId: achado.porta.id,
      },
    }
  }
  return {
    titulo,
    icone: titulo === 'Porta do switch' ? SwitchIcon : PatchPanelIcon,
    rotulo: '',
  }
}

// Ponto de rede → Patch panel/porta → Porta do switch → Categoria do cabo
function itensDaCadeia(sala, equipamento, porta) {
  const vinculado = porta.vinculo ? buscarPortaVinculada(sala, porta) : null
  const irmao = (lado) =>
    (equipamento.portas || []).find(
      (p) => p.numero === porta.numero && p.lado === lado
    ) || null
  const itemCategoria = {
    titulo: 'Categoria do cabo',
    icone: PlugIcon,
    rotulo: porta.categoriaCabo || '',
  }

  if (equipamento.tipo === 'switch') {
    const versoDoPP = vinculado?.porta
      ? (vinculado.equipamento.portas || []).find(
          (p) => p.numero === vinculado.porta.numero && p.lado === 'verso'
        )
      : null
    return [
      itemPontoRede(versoDoPP?.pontoRede),
      itemPortaVinculada(vinculado, 'Patch panel'),
      {
        titulo: 'Porta do switch',
        icone: SwitchIcon,
        rotulo: `${equipamento.nome} / ${rotuloPortaCurto(porta)}`,
      },
      itemCategoria,
    ]
  }
  if (porta.lado === 'verso') {
    const frente = irmao('frente')
    return [
      itemPontoRede(porta.pontoRede),
      {
        titulo: 'Patch panel',
        icone: PatchPanelIcon,
        rotulo: `${equipamento.nome} / porta ${porta.numero} (verso)`,
      },
      itemPortaVinculada(
        frente?.vinculo ? buscarPortaVinculada(sala, frente) : null,
        'Porta do switch'
      ),
      itemCategoria,
    ]
  }
  return [
    itemPontoRede(irmao('verso')?.pontoRede),
    {
      titulo: 'Patch panel',
      icone: PatchPanelIcon,
      rotulo: `${equipamento.nome} / porta ${porta.numero} (frente)`,
    },
    itemPortaVinculada(vinculado, 'Porta do switch'),
    itemCategoria,
  ]
}

// ---------- Aba Resumo (somente leitura) ----------

function ResumoPorta({
  sala,
  rack,
  equipamento,
  porta,
  falhas,
  pontoLigado,
  testeDoPonto,
  hidden,
  onEditar,
  onConectar,
  onPedirLiberar,
  onRegistrarFalha,
  onRegistrarTeste,
  onAbrirEquipamento,
  onVoltarSala,
  onVoltarRack,
  onVerPonto,
  onFechar,
  ...rest
}) {
  const [mostrarFalha, setMostrarFalha] = useState(false)
  const [gravidade, setGravidade] = useState('baixa')
  const [descricaoFalha, setDescricaoFalha] = useState('')
  const [erroFalha, setErroFalha] = useState('')
  const [mostrarTeste, setMostrarTeste] = useState(false)

  const falhaAtiva = falhaAtivaDaPorta(porta, falhas)
  const disp = porta.dispositivoConectado
  const temDispositivo = Boolean(
    disp?.tipo || (disp?.nome || '').trim()
  )
  const vinculado = porta.vinculo ? buscarPortaVinculada(sala, porta) : null
  const cadeia = itensDaCadeia(sala, equipamento, porta)
  const teste = porta.ultimoTeste || 'SEM_TESTE'

  function aoRegistrarFalha() {
    if (!descricaoFalha.trim()) {
      setErroFalha('Descreva a falha.')
      return
    }
    onRegistrarFalha(porta, { gravidade, descricao: descricaoFalha })
    setMostrarFalha(false)
    setDescricaoFalha('')
    setErroFalha('')
  }

  const rotuloPorta = `${porta.sfp ? `Slot SFP ${porta.numero}` : `Porta ${porta.numero}`}${
    porta.lado ? ` (${ROTULO_LADO[porta.lado]})` : ''
  }`

  return (
    <div className="painel-resumo" hidden={hidden} {...rest}>
      <div className="painel-acoes">
        <button
          type="button"
          className="btn-modal primario painel-acao-editar"
          onClick={onEditar}
        >
          <PencilIcon size={15} />
          Editar
        </button>
        <button
          type="button"
          className="btn-registrar-falha"
          onClick={() => {
            setMostrarFalha(true)
            document
              .getElementById(`p-${porta.id}-secao-falhas`)
              ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
          }}
        >
          <AlertTriangleIcon size={15} />
          Registrar falha
        </button>
        {portaEmUso(porta) && (
          <button
            type="button"
            className="btn-liberar-porta"
            onClick={onPedirLiberar}
          >
            <PlugIcon size={15} />
            {porta.sfp ? 'Liberar slot' : 'Liberar porta'}
          </button>
        )}
      </div>

      <Secao titulo="Localização">
        <nav className="painel-localizacao" aria-label="Localização da porta">
          <button type="button" onClick={onVoltarSala}>
            {sala.nome}
          </button>
          <ChevronRightIcon size={12} />
          <button type="button" onClick={onVoltarRack}>
            {rack?.nome}
          </button>
          <ChevronRightIcon size={12} />
          <button type="button" onClick={onVoltarRack}>
            {equipamento.nome}
          </button>
          <ChevronRightIcon size={12} />
          <button type="button" onClick={onFechar}>
            {rotuloPorta}
          </button>
        </nav>
      </Secao>

      {porta.sfp && (
        <Secao titulo="Slot SFP">
          <dl className="painel-lista-dados">
            <div>
              <dt>Padrão do slot</dt>
              <dd>{padraoSlotSfpInfo(porta.padraoSlot).label}</dd>
            </div>
            <div>
              <dt>Estado</dt>
              <dd>{porta.modulo?.presente ? 'Com módulo' : 'Vazio'}</dd>
            </div>
            {porta.modulo?.presente && (
              <>
                <div>
                  <dt>Tipo do módulo</dt>
                  <dd>{tipoModuloSfpInfo(porta.modulo.tipo)?.label || '—'}</dd>
                </div>
                <div>
                  <dt>Velocidade</dt>
                  <dd>
                    {velocidadeModuloSfpInfo(porta.modulo.velocidade)?.label ||
                      '—'}
                  </dd>
                </div>
                {moduloEhFibra(porta.modulo.tipo) && (
                  <div>
                    <dt>Conector</dt>
                    <dd>{porta.modulo.conector || '—'}</dd>
                  </div>
                )}
                <div>
                  <dt>Alcance (opcional)</dt>
                  <dd>{porta.modulo.alcance || '—'}</dd>
                </div>
              </>
            )}
          </dl>
        </Secao>
      )}

      <Secao titulo="Conexão">
        {temDispositivo ? (
          <div className="conexao-card">
            <span className="conexao-icone" aria-hidden="true">
              {(() => {
                const Icone = dispositivoInfo(disp.tipo)?.Icone || BoxIcon
                return <Icone size={20} />
              })()}
            </span>
            <div>
              <strong className="conexao-nome">
                {disp.nome || rotuloDispositivo(disp.tipo)}
              </strong>
              <p className="conexao-detalhe">
                {rotuloDispositivo(disp.tipo)}
                {disp.mac ? ` · MAC ${disp.mac}` : ''}
                {disp.ip ? ` · IP ${disp.ip}` : ''}
              </p>
            </div>
          </div>
        ) : vinculado?.porta ? (
          <div className="conexao-card">
            <span className="conexao-icone" aria-hidden="true">
              {vinculado.equipamento.tipo === 'switch' ? (
                <SwitchIcon size={20} />
              ) : (
                <PatchPanelIcon size={20} />
              )}
            </span>
            <div>
              <strong className="conexao-nome">
                {vinculado.equipamento.nome} · porta {vinculado.porta.numero}
              </strong>
              <p className="conexao-detalhe">Ligada por patch cord</p>
            </div>
          </div>
        ) : !porta.sfp && porta.uplink?.ativo ? (
          <div className="conexao-card">
            <span className="conexao-icone" aria-hidden="true">
              <NetworkIcon size={20} />
            </span>
            <div>
              <strong className="conexao-nome">Uplink</strong>
              <p className="conexao-detalhe">
                {porta.uplink.destino || 'Destino não informado'}
              </p>
            </div>
          </div>
        ) : (
          <div className="conexao-vazia">
            <span className="conexao-vazia-icone" aria-hidden="true">
              <PlugIcon size={22} />
            </span>
            <p>
              {porta.sfp
                ? 'Slot vazio — sem módulo instalado'
                : 'Nada conectado nesta porta'}
            </p>
            <button
              type="button"
              className="btn-modal primario"
              onClick={onConectar}
            >
              Conectar dispositivo
            </button>
          </div>
        )}
      </Secao>

      <Secao titulo="Cadeia do cabo">
        <div className="cadeia">
          {cadeia.map((item, index) => (
            <Fragment key={item.titulo}>
              {index > 0 && (
                <span className="cadeia-seta" aria-hidden="true">
                  <ArrowRightIcon size={14} />
                </span>
              )}
              {item.clicavel ? (
                <button
                  type="button"
                  className="cadeia-item clicavel"
                  title={`Abrir ${item.rotulo}`}
                  onClick={() =>
                    onAbrirEquipamento(
                      item.clicavel.equipamentoId,
                      item.clicavel.portaId
                    )
                  }
                >
                  <span className="cadeia-tipo">
                    <item.icone size={12} /> {item.titulo}
                  </span>
                  <span className="cadeia-rotulo">{item.rotulo}</span>
                </button>
              ) : (
                <div className={`cadeia-item${item.rotulo ? '' : ' vazio'}`}>
                  <span className="cadeia-tipo">
                    <item.icone size={12} /> {item.titulo}
                  </span>
                  <span className="cadeia-rotulo">
                    {item.rotulo || 'não definido'}
                  </span>
                </div>
              )}
            </Fragment>
          ))}
        </div>
      </Secao>

      <Secao titulo="Cabo">
        <dl className="painel-fatos">
          <div className="fato">
            <dt>Categoria</dt>
            <dd>{porta.categoriaCabo || '—'}</dd>
          </div>
          <div className="fato">
            <dt>Comprimento aprox.</dt>
            <dd>{porta.comprimentoM ? `~${porta.comprimentoM} m` : '—'}</dd>
          </div>
        </dl>
      </Secao>

      <Secao titulo="Rede">
        <dl className="painel-fatos">
          <div className="fato">
            <dt>Velocidade</dt>
            <dd>{rotuloVelocidade(porta.velocidade)}</dd>
          </div>
          <div className="fato">
            <dt>PoE</dt>
            <dd>{rotuloPoe(porta.poe)}</dd>
          </div>
          <div className="fato">
            <dt>VLAN nativa</dt>
            <dd>{porta.vlanNativa || '—'}</dd>
          </div>
          <div className="fato">
            <dt>VLANs permitidas</dt>
            <dd>{porta.vlansPermitidas || '—'}</dd>
          </div>
        </dl>
      </Secao>

      <Secao titulo="Certificação">
        {pontoLigado && (
          <div className="ponto-ligado">
            <div className="ponto-ligado-info">
              <NetworkIcon size={14} />
              <strong>{pontoLigado.identificacao}</strong>
              <span
                className={`selo-teste ${(
                  testeDoPonto?.resultado || 'SEM_TESTE'
                ).toLowerCase()}`}
              >
                {testeDoPonto ? testeDoPonto.resultado : 'Sem teste'}
              </span>
              {testeDoPonto && (
                <span className="ponto-ligado-data">
                  {formatarDataHora(testeDoPonto.dataHora)}
                </span>
              )}
            </div>
            {onVerPonto && (
              <button
                type="button"
                className="btn-ver-ponto"
                onClick={() => onVerPonto(pontoLigado.id)}
              >
                Ver ponto
                <ArrowRightIcon size={14} />
              </button>
            )}
          </div>
        )}
        <div className="certificacao-linha">
          <span className={`selo-teste ${String(teste).toLowerCase()}`}>
            {rotuloTeste(teste)}
          </span>
          {porta.dataUltimoTeste && (
            <span className="certificacao-data">
              Testado em {formatarDataHora(porta.dataUltimoTeste)}
            </span>
          )}
        </div>
        {Array.isArray(porta.medicoesTeste) && porta.medicoesTeste.length > 0 && (
          <ul className="medicoes">
            {porta.medicoesTeste.map((medicao, index) => (
              <li key={index}>
                {medicao.nome}:{' '}
                <strong>{medicao.valor}</strong>
                {medicao.dentro !== undefined && (
                  <span
                    className={
                      medicao.dentro ? 'medicao-ok' : 'medicao-fora'
                    }
                  >
                    {medicao.dentro ? 'dentro do limite' : 'fora do limite'}
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        {mostrarTeste ? (
          <div className="teste-form">
            <p className="painel-nota">
              Registrar resultado do teste de certificação (data e hora
              automáticas):
            </p>
            <div className="teste-botoes">
              <button
                type="button"
                className="btn-teste pass"
                onClick={() => {
                  onRegistrarTeste(porta, 'PASS')
                  setMostrarTeste(false)
                }}
              >
                Teste PASS
              </button>
              <button
                type="button"
                className="btn-teste fail"
                onClick={() => {
                  onRegistrarTeste(porta, 'FAIL')
                  setMostrarTeste(false)
                }}
              >
                Teste FAIL
              </button>
              <button
                type="button"
                className="btn-modal secundario"
                onClick={() => setMostrarTeste(false)}
              >
                Cancelar
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="btn-registrar-teste"
            onClick={() => setMostrarTeste(true)}
          >
            <CheckCircleIcon size={15} />
            Registrar teste
          </button>
        )}
      </Secao>

      <Secao
        titulo="Falhas e manutenção"
        id={`p-${porta.id}-secao-falhas`}
      >
        {falhaAtiva ? (
          <div
            className={`falha-item${
              falhaAtiva.gravidade === 'critica' ? ' critica' : ''
            }`}
          >
            <div className="falha-item-topo">
              <strong>{falhaAtiva.descricao || 'Falha em andamento'}</strong>
              <span className="falha-badge">
                {rotuloGravidade(falhaAtiva.gravidade)}
              </span>
            </div>
            <p>
              {falhaAtiva.alvo} ·{' '}
              {formatarDataRelativa(falhaAtiva.dataIdentificacao)} ·{' '}
              {rotuloStatusFalha(falhaAtiva.status)}
            </p>
          </div>
        ) : (
          !mostrarFalha && <p className="painel-nota">Nenhuma falha registrada.</p>
        )}
        {mostrarFalha && (
          <div className="painel-falha-form">
            <CampoSelect
              chave={`p-${porta.id}-grav`}
              label="Gravidade"
              valor={gravidade}
              opcoes={GRAVIDADES.map((g) => ({ valor: g.id, label: g.label }))}
              aoAlterar={setGravidade}
            />
            <CampoTextarea
              chave={`p-${porta.id}-descfalha`}
              label="Descrição da falha"
              obrigatorio
              linhas={2}
              placeholder="ex.: Sem link na porta, cabo rompido..."
              erro={erroFalha}
              valor={descricaoFalha}
              aoAlterar={(valor) => {
                setDescricaoFalha(valor)
                setErroFalha('')
              }}
            />
            <div className="painel-falha-botoes">
              <button
                type="button"
                className="btn-modal secundario"
                onClick={() => {
                  setMostrarFalha(false)
                  setErroFalha('')
                }}
              >
                Cancelar
              </button>
              <button
                type="button"
                className="btn-falha"
                onClick={aoRegistrarFalha}
              >
                <AlertTriangleIcon size={15} />
                Registrar falha
              </button>
            </div>
          </div>
        )}
      </Secao>

      <Secao titulo="Histórico">
        {(porta.historico || []).length > 0 ? (
          <ul className="historico">
            {porta.historico.map((registro) => (
              <li key={registro.id} className="historico-item">
                <span className="historico-data">
                  {formatarDataHora(registro.data)}
                </span>
                <span className="historico-texto">{registro.texto}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="painel-nota">Sem registros feitos no app ainda.</p>
        )}
      </Secao>

      <Secao titulo="Observações">
        {porta.observacao ? (
          <p className="painel-observacao">{porta.observacao}</p>
        ) : (
          <p className="painel-nota">Sem observações.</p>
        )}
      </Secao>
    </div>
  )
}

// ---------- Formulário individual (aba Editar) ----------

function FormIndividual({
  sala,
  equipamento,
  porta,
  hidden,
  focoSecao,
  onFocoConsumido,
  onDirty,
  onRascunho,
  onAplicar,
  onCancelar,
  onCriarPonto,
  onVerPonto,
  versaoPontos = 0,
  ...rest
}) {
  const eSwitch = equipamento.tipo === 'switch'
  const eVerso = porta.lado === 'verso'

  const [form, setForm] = useState(() => ({
    nome: porta.nome || '',
    estado: porta.estado || 'ativa',
    tipoDispositivo: porta.dispositivoConectado?.tipo || '',
    nomeDispositivo: porta.dispositivoConectado?.nome || '',
    macDispositivo: porta.dispositivoConectado?.mac || '',
    ipDispositivo: porta.dispositivoConectado?.ip || '',
    pontoId: porta.pontoRede?.pontoId || null,
    pontoIdentificacao: porta.pontoRede?.identificacao || '',
    pontoLocal: porta.pontoRede?.local || '',
    vinculo: porta.vinculo
      ? {
          equipamentoId: porta.vinculo.equipamentoId,
          portaId: porta.vinculo.portaId,
        }
      : null,
    categoriaCabo: porta.categoriaCabo || '',
    comprimentoM: porta.comprimentoM ?? '',
    velocidade: porta.velocidade || 'auto',
    poe: porta.poe || 'desligado',
    vlanNativa: porta.vlanNativa || '',
    vlansPermitidas: porta.vlansPermitidas || '',
    uplinkAtivo: porta.uplink?.ativo ? 'sim' : 'nao',
    uplinkDestino: porta.uplink?.destino || '',
    padraoSlot: porta.padraoSlot || 'sfp',
    moduloPresente: porta.modulo?.presente ? 'sim' : 'nao',
    moduloTipo: porta.modulo?.tipo || '',
    moduloVelocidade: porta.modulo?.velocidade || '',
    moduloConector: porta.modulo?.conector || 'LC',
    moduloAlcance: porta.modulo?.alcance || '',
    ultimoTeste: porta.ultimoTeste || 'SEM_TESTE',
    observacao: porta.observacao || '',
  }))
  const [erroSfp, setErroSfp] = useState('')

  useEffect(() => {
    onDirty?.(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // "Conectar dispositivo" (Resumo) salta para a seção do dispositivo
  useEffect(() => {
    if (!focoSecao) return
    const secao = document.getElementById(`p-${porta.id}-secao-${focoSecao}`)
    if (secao) {
      secao.scrollIntoView({ behavior: 'smooth', block: 'center' })
      secao.querySelector('select, input, textarea')?.focus()
    }
    onFocoConsumido?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focoSecao])

  function atualizar(chave, valor) {
    setForm((atual) => ({ ...atual, [chave]: valor }))
    setErroSfp('')
    onDirty?.(true)
  }

  function aoAlterarPonto(selecionado) {
    // O seletor manda o ponto completo (pode ser de outra sala); o id também
    // é aceito para chamadas antigas.
    const ponto =
      selecionado && typeof selecionado === 'object' ? selecionado : null
    const pontoId = ponto ? ponto.id : selecionado || null
    const cadastrado =
      ponto ||
      (sala.pontos || []).find((item) => item.id === pontoId) ||
      null
    setForm((atual) => ({
      ...atual,
      pontoId,
      pontoIdentificacao: cadastrado?.identificacao || '',
      pontoLocal: cadastrado?.local || '',
    }))
    setErroSfp('')
    onDirty?.(true)
  }

  // Payload usado tanto ao aplicar quanto no rascunho do "Salvar e ir".
  function montarDados() {
    const modulo = {
      presente: form.moduloPresente === 'sim',
      tipo: form.moduloPresente === 'sim' ? form.moduloTipo : '',
      velocidade: form.moduloPresente === 'sim' ? form.moduloVelocidade : '',
      conector:
        form.moduloPresente === 'sim' && moduloEhFibra(form.moduloTipo)
          ? form.moduloConector
          : '',
      alcance: form.moduloPresente === 'sim' ? form.moduloAlcance : '',
    }
    return {
      nome: form.nome,
      estado: form.estado,
      dispositivoConectado: {
        tipo: form.tipoDispositivo,
        nome: form.nomeDispositivo,
        mac: form.macDispositivo,
        ip: form.ipDispositivo,
      },
      pontoRede: {
        pontoId: form.pontoId,
        identificacao: form.pontoIdentificacao,
        local: form.pontoLocal,
      },
      vinculo: form.vinculo,
      categoriaCabo: form.categoriaCabo,
      comprimentoM: form.comprimentoM,
      velocidade: form.velocidade,
      poe: form.poe,
      vlanNativa: form.vlanNativa,
      vlansPermitidas: form.vlansPermitidas,
      uplink: {
        ativo: form.uplinkAtivo === 'sim',
        destino: form.uplinkDestino,
      },
      padraoSlot: form.padraoSlot,
      modulo,
      ultimoTeste: form.ultimoTeste,
      observacao: form.observacao,
    }
  }

  useEffect(() => {
    onRascunho?.(montarDados())
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form])

  function aoAplicar(event) {
    event.preventDefault()
    const dados = montarDados()
    if (porta.sfp) {
      const erro = validarModuloSfp({
        sfp: true,
        padraoSlot: dados.padraoSlot,
        modulo: dados.modulo,
      })
      if (erro) {
        setErroSfp(erro)
        return
      }
    }
    onAplicar(dados)
  }

  return (
    <form className="painel-form" hidden={hidden} onSubmit={aoAplicar}>
      <Secao titulo="Identificação">
        <CampoInput
          chave={`p-${porta.id}-nome`}
          label="Nome / identificação da porta"
          placeholder="ex.: Impressora da secretaria"
          valor={form.nome}
          aoAlterar={(valor) => atualizar('nome', valor)}
        />
        <CampoSelect
          chave={`p-${porta.id}-estado`}
          label="Estado da porta"
          valor={form.estado}
          opcoes={OPCOES_ESTADO}
          aoAlterar={(valor) => atualizar('estado', valor)}
        />
      </Secao>

      <Secao
        titulo="Dispositivo conectado"
        id={`p-${porta.id}-secao-dispositivo`}
      >
        <CampoSelect
          chave={`p-${porta.id}-tipo`}
          label="Tipo de dispositivo"
          valor={form.tipoDispositivo}
          opcoes={OPCOES_DISPOSITIVO}
          aoAlterar={(valor) => atualizar('tipoDispositivo', valor)}
        />
        <CampoInput
          chave={`p-${porta.id}-dispn`}
          label="Nome do dispositivo"
          placeholder="ex.: SEC-IMP-01"
          valor={form.nomeDispositivo}
          aoAlterar={(valor) => atualizar('nomeDispositivo', valor)}
        />
        <div className="painel-grid-2">
          <CampoInput
            chave={`p-${porta.id}-mac`}
            label="MAC (opcional)"
            placeholder="ex.: AA:BB:CC:11:22:33"
            valor={form.macDispositivo}
            aoAlterar={(valor) => atualizar('macDispositivo', valor)}
          />
          <CampoInput
            chave={`p-${porta.id}-ip`}
            label="IP (opcional)"
            placeholder="ex.: 10.0.5.21"
            valor={form.ipDispositivo}
            aoAlterar={(valor) => atualizar('ipDispositivo', valor)}
          />
        </div>
      </Secao>

      {(eSwitch || eVerso) && (
      <Secao titulo="Ponto de rede vinculado">
        <SeletorPontoRede
          sala={sala}
          porta={porta}
          valor={form.pontoId}
          aoAlterar={aoAlterarPonto}
          onCriarPonto={onCriarPonto}
          onVerPonto={onVerPonto}
          versao={versaoPontos}
          tipoEquipamento={equipamento.tipo}
        />
      </Secao>
      )}

      <Secao titulo="Vínculos">
        {(eSwitch || (!eVerso && equipamento.tipo === 'patch_panel')) && (
          <SeletorVinculo
            sala={sala}
            equipamento={equipamento}
            porta={porta}
            valor={form.vinculo}
            aoAlterar={(novo) => atualizar('vinculo', novo)}
          />
        )}
        {eVerso && (
          <p className="painel-nota">
            O verso do patch panel conecta ao ponto de rede na parede — use os
            campos “Ponto de rede vinculado” acima.
          </p>
        )}
      </Secao>

      <Secao titulo="Cablagem">
        <CampoSelect
          chave={`p-${porta.id}-cab`}
          label="Categoria do cabo"
          valor={form.categoriaCabo}
          opcoes={[{ valor: '', label: '—' }].concat(
            CATEGORIAS_CABO.map((c) => ({ valor: c, label: c }))
          )}
          aoAlterar={(valor) => atualizar('categoriaCabo', valor)}
        />
        <CampoInput
          chave={`p-${porta.id}-comp`}
          label="Comprimento aproximado do cabo (m)"
          tipo="number"
          min="0"
          step="0.5"
          placeholder="ex.: 15"
          valor={form.comprimentoM}
          aoAlterar={(valor) => atualizar('comprimentoM', valor)}
        />
      </Secao>

      <Secao titulo="Rede">
        <div className="painel-grid-2">
          <CampoSelect
            chave={`p-${porta.id}-vel`}
            label="Velocidade"
            valor={form.velocidade}
            opcoes={VELOCIDADES.map((v) => ({ valor: v.id, label: v.label }))}
            aoAlterar={(valor) => atualizar('velocidade', valor)}
          />
          <CampoSelect
            chave={`p-${porta.id}-poe`}
            label="PoE"
            valor={form.poe}
            opcoes={MODOS_POE.map((m) => ({ valor: m.id, label: m.label }))}
            aoAlterar={(valor) => atualizar('poe', valor)}
          />
        </div>
        <div className="painel-grid-2">
          <CampoInput
            chave={`p-${porta.id}-vlan`}
            label="VLAN nativa"
            tipo="number"
            min="1"
            max="4094"
            placeholder="ex.: 10"
            valor={form.vlanNativa}
            aoAlterar={(valor) => atualizar('vlanNativa', valor)}
          />
          <CampoInput
            chave={`p-${porta.id}-vlans`}
            label="VLANs permitidas (opcional)"
            placeholder="ex.: 10, 20, 30"
            valor={form.vlansPermitidas}
            aoAlterar={(valor) => atualizar('vlansPermitidas', valor)}
          />
        </div>
      </Secao>

      {porta.sfp && (
        <Secao titulo="Slot SFP">
          <div className="painel-grid-2">
            <CampoSelect
              chave={`p-${porta.id}-padrao`}
              label="Padrão do slot"
              valor={form.padraoSlot}
              opcoes={OPCOES_PADRAO_SFP}
              aoAlterar={(valor) => atualizar('padraoSlot', valor)}
            />
            <CampoSelect
              chave={`p-${porta.id}-modulo`}
              label="Estado do módulo"
              valor={form.moduloPresente}
              opcoes={[
                { valor: 'nao', label: 'Vazio (sem módulo)' },
                { valor: 'sim', label: 'Com módulo' },
              ]}
              aoAlterar={(valor) => atualizar('moduloPresente', valor)}
            />
          </div>
          {form.moduloPresente === 'sim' && (
            <div className="painel-grid-2">
              <CampoSelect
                chave={`p-${porta.id}-tipo-modulo`}
                label="Tipo do módulo"
                valor={form.moduloTipo}
                opcoes={[{ valor: '', label: '—' }].concat(OPCOES_TIPO_SFP)}
                aoAlterar={(valor) => atualizar('moduloTipo', valor)}
              />
              <CampoSelect
                chave={`p-${porta.id}-vel-modulo`}
                label="Velocidade do módulo"
                valor={form.moduloVelocidade}
                opcoes={[{ valor: '', label: '—' }].concat(OPCOES_VELOCIDADE_SFP)}
                aoAlterar={(valor) => atualizar('moduloVelocidade', valor)}
              />
              {moduloEhFibra(form.moduloTipo) && (
                <CampoSelect
                  chave={`p-${porta.id}-conector-modulo`}
                  label="Conector"
                  valor={form.moduloConector}
                  opcoes={OPCOES_CONECTOR_SFP}
                  aoAlterar={(valor) => atualizar('moduloConector', valor)}
                />
              )}
              <CampoInput
                chave={`p-${porta.id}-alcance-modulo`}
                label="Alcance (opcional)"
                placeholder="ex.: 10 km"
                valor={form.moduloAlcance}
                aoAlterar={(valor) => atualizar('moduloAlcance', valor)}
              />
            </div>
          )}
          <p className="painel-nota">
            A velocidade do módulo não pode passar do padrão do slot: SFP aceita
            até 1 Gbps, SFP+ até 10 Gbps e SFP28 até 25 Gbps.
          </p>
          {erroSfp && (
            <p className="campo-erro" role="alert">
              {erroSfp}
            </p>
          )}
        </Secao>
      )}

      {!porta.sfp && (
        <Secao titulo="Uplink">
          <div className="painel-grid-2">
            <CampoSelect
              chave={`p-${porta.id}-uplink`}
              label="Uplink / tronco"
              valor={form.uplinkAtivo}
              opcoes={[
                { valor: 'nao', label: 'Não' },
                { valor: 'sim', label: 'Sim' },
              ]}
              aoAlterar={(valor) => atualizar('uplinkAtivo', valor)}
            />
            <CampoInput
              chave={`p-${porta.id}-dest`}
              label="Para onde"
              placeholder="ex.: SW-Core-02 / porta 48"
              valor={form.uplinkDestino}
              aoAlterar={(valor) => atualizar('uplinkDestino', valor)}
            />
          </div>
        </Secao>
      )}

      <Secao titulo="Certificação">
        <CampoSelect
          chave={`p-${porta.id}-teste`}
          label="Resultado do último teste"
          valor={form.ultimoTeste}
          opcoes={opcoesTeste()}
          aoAlterar={(valor) => atualizar('ultimoTeste', valor)}
        />
        <p className="painel-nota">
          Para registrar um teste com data e hora, use o botão “Registrar
          teste” na aba Resumo.
        </p>
      </Secao>

      <Secao titulo="Observação">
        <CampoTextarea
          chave={`p-${porta.id}-obs`}
          label="Observação"
          linhas={2}
          placeholder="Informações extras sobre a porta"
          valor={form.observacao}
          aoAlterar={(valor) => atualizar('observacao', valor)}
        />
      </Secao>

      <footer className="painel-rodape">
        <button
          type="button"
          className="btn-modal secundario"
          onClick={onCancelar}
        >
          Cancelar
        </button>
        <button type="submit" className="btn-modal primario">
          Salvar
        </button>
      </footer>
    </form>
  )
}

// ---------- Formulário em lote (várias portas) ----------

function FormLote({ quantidade, onDirty, onAplicar, onCancelar }) {
  const [campos, setCampos] = useState({
    estado: '',
    categoriaCabo: '',
    velocidade: '',
    poe: '',
    vlanNativa: '',
    ultimoTeste: '',
    observacao: '',
  })

  useEffect(() => {
    onDirty?.(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function atualizar(chave, valor) {
    setCampos((atual) => ({ ...atual, [chave]: valor }))
    onDirty?.(true)
  }

  function aoAplicar(event) {
    event.preventDefault()
    const aplicar = {}
    Object.entries(campos).forEach(([chave, valor]) => {
      if (valor !== '') aplicar[chave] = valor
    })
    onAplicar(aplicar)
  }

  return (
    <form className="painel-form" onSubmit={aoAplicar}>
      <p className="painel-nota painel-nota-lote">
        {quantidade} porta(s) selecionada(s). Campos vazios mantêm os valores
        atuais de cada porta.
      </p>

      <Secao titulo="Estado">
        <CampoSelect
          chave="lote-estado"
          label="Estado"
          valor={campos.estado}
          opcoes={[
            { valor: '', label: 'Manter atual' },
            ...ESTADOS_CAMPO.map((e) => ({ valor: e.id, label: e.label })),
          ]}
          aoAlterar={(valor) => atualizar('estado', valor)}
        />
      </Secao>

      <Secao titulo="Cablagem">
        <CampoSelect
          chave="lote-cabo"
          label="Categoria do cabo"
          valor={campos.categoriaCabo}
          opcoes={[
            { valor: '', label: 'Manter atual' },
            ...CATEGORIAS_CABO.map((c) => ({ valor: c, label: c })),
          ]}
          aoAlterar={(valor) => atualizar('categoriaCabo', valor)}
        />
      </Secao>

      <Secao titulo="Rede">
        <div className="painel-grid-2">
          <CampoSelect
            chave="lote-vel"
            label="Velocidade"
            valor={campos.velocidade}
            opcoes={[
              { valor: '', label: 'Manter atual' },
              ...VELOCIDADES.map((v) => ({ valor: v.id, label: v.label })),
            ]}
            aoAlterar={(valor) => atualizar('velocidade', valor)}
          />
          <CampoSelect
            chave="lote-poe"
            label="PoE"
            valor={campos.poe}
            opcoes={[
              { valor: '', label: 'Manter atual' },
              ...MODOS_POE.map((m) => ({ valor: m.id, label: m.label })),
            ]}
            aoAlterar={(valor) => atualizar('poe', valor)}
          />
        </div>
        <CampoInput
          chave="lote-vlan"
          label="VLAN nativa (vazio mantém)"
          tipo="number"
          min="1"
          max="4094"
          placeholder="ex.: 10"
          valor={campos.vlanNativa}
          aoAlterar={(valor) => atualizar('vlanNativa', valor)}
        />
      </Secao>

      <Secao titulo="Certificação">
        <CampoSelect
          chave="lote-teste"
          label="Último teste"
          valor={campos.ultimoTeste}
          opcoes={[
            { valor: '', label: 'Manter atual' },
            ...ULTIMOS_TESTES.map((t) => ({ valor: t.id, label: t.label })),
          ]}
          aoAlterar={(valor) => atualizar('ultimoTeste', valor)}
        />
      </Secao>

      <Secao titulo="Observação">
        <CampoTextarea
          chave="lote-obs"
          label="Observação (vazio mantém)"
          linhas={2}
          placeholder="Substitui a observação de todas as selecionadas"
          valor={campos.observacao}
          aoAlterar={(valor) => atualizar('observacao', valor)}
        />
      </Secao>

      <footer className="painel-rodape">
        <button
          type="button"
          className="btn-modal secundario"
          onClick={onCancelar}
        >
          Cancelar
        </button>
        <button type="submit" className="btn-modal primario">
          Aplicar a {quantidade} porta(s)
        </button>
      </footer>
    </form>
  )
}

// ---------- Painel (drawer) ----------

export default function PainelPorta({
  sala,
  rack,
  equipamento,
  portas,
  passos,
  lote = false,
  ladoInicial = null,
  onFechar,
  onTrocarPasso,
  onPortaAtivaChange,
  onSalvarIndividual,
  onSalvarLote,
  onRegistrarFalha,
  onRegistrarTeste,
  onLiberar,
  onAbrirEquipamento,
  onVoltarSala,
  onVoltarRack,
  onVerPonto,
  onCriarPonto,
}) {
  const painelRef = useRef(null)
  const rascunhoRef = useRef(null)
  const [exibindo, setExibindo] = useState(portas)
  const [sujo, setSujo] = useState(false)
  const [confirmar, setConfirmar] = useState(null) // { tipo: 'fechar' | 'passo' | 'liberar' | 'navegar', portas?, destinoId? }
  const [aba, setAba] = useState('resumo')
  const [focoSecao, setFocoSecao] = useState(null)
  const [versaoForm, setVersaoForm] = useState(0)
  const [ladoAtivo, setLadoAtivo] = useState(ladoInicial || null)
  const [versaoPontos, setVersaoPontos] = useState(0)
  const [erroPonto, setErroPonto] = useState('')

  const falhas = sala.falhas || []
  const portasFrente = exibindo.filter((p) => p.lado === 'frente')
  const portasVerso = exibindo.filter((p) => p.lado === 'verso')
  // Ponto estruturado ligado a alguma porta do painel (e seu último teste)
  const pontoLigado = useMemo(
    () => pontoDoPainel(sala, exibindo),
    [sala, exibindo]
  )
  const testeDoPonto = useMemo(
    () => (pontoLigado ? ultimoTesteDe(pontoLigado.id) : null),
    [pontoLigado]
  )
  const temDoisLados =
    !lote &&
    equipamento.tipo === 'patch_panel' &&
    portasFrente.length > 0 &&
    portasVerso.length > 0
  const ladoValido = exibindo.some((p) => p.lado === ladoAtivo)
  const ladoEfetivo = temDoisLados
    ? ladoValido
      ? ladoAtivo
      : portasFrente.length > 0
        ? 'frente'
        : 'verso'
    : null
  const portaAtiva = temDoisLados
    ? exibindo.find((p) => p.lado === ladoEfetivo) || exibindo[0]
    : exibindo[0]

  const indicePasso = useMemo(() => {
    if (lote || !Array.isArray(passos)) return -1
    return passos.findIndex((passo) =>
      passo.some((id) => exibindo.some((p) => p.id === id))
    )
  }, [passos, exibindo, lote])

  // Sincroniza a seleção vinda da página (clique no desenho/tabela ou setas):
  // mesmas portas = apenas atualiza dados; portas diferentes com alterações
  // pendentes = pede confirmação antes de trocar.
  useEffect(() => {
    const idsProp = portas.map((p) => p.id).sort().join('|')
    const idsExib = exibindo.map((p) => p.id).sort().join('|')
    if (idsProp === idsExib) {
      if (portas.some((p, i) => p !== exibindo[i])) setExibindo(portas)
      setConfirmar((atual) => (atual?.tipo === 'passo' ? null : atual))
      return
    }
    if (sujo) {
      setConfirmar({ tipo: 'passo', portas })
    } else {
      setExibindo(portas)
    }
    // sujo/confirmar lidos na hora da mudança, de propósito
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portas])

  // Mantém o lado (frente/verso) que o usuário estava vendo ao navegar
  useEffect(() => {
    if (ladoInicial && exibindo.some((p) => p.lado === ladoInicial)) {
      setLadoAtivo(ladoInicial)
    }
  }, [ladoInicial, exibindo])

  // Avisa a página qual porta está ativa no painel (destaque no painel
  // visual acompanha a aba Frente/Verso e a navegação ‹ ›)
  useEffect(() => {
    if (!lote && portaAtiva) onPortaAtivaChange?.(portaAtiva.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portaAtiva?.id, lote])

  // Foco no painel ao abrir; fundo não rola
  useEffect(() => {
    const scrollAnterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    painelRef.current?.focus()
    return () => {
      document.body.style.overflow = scrollAnterior
    }
  }, [])

  function pedirParaFechar() {
    if (sujo) setConfirmar({ tipo: 'fechar' })
    else onFechar()
  }

  // Esc fecha (com confirmação se houver alterações); Tab fica preso dentro
  useEffect(() => {
    function aoTeclar(event) {
      if (confirmar) return
      if (event.key === 'Escape') {
        event.preventDefault()
        pedirParaFechar()
        return
      }
      if (event.key === 'Tab' && painelRef.current) {
        const focos = Array.from(
          painelRef.current.querySelectorAll(
            'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled])'
          )
        ).filter((elemento) => elemento.offsetParent !== null)
        if (focos.length === 0) return
        const primeiro = focos[0]
        const ultimo = focos[focos.length - 1]
        if (event.shiftKey && document.activeElement === primeiro) {
          event.preventDefault()
          ultimo.focus()
        } else if (!event.shiftKey && document.activeElement === ultimo) {
          event.preventDefault()
          primeiro.focus()
        }
      }
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [confirmar, sujo])

  // Navegação para Redes > Pontos (criar ou ver): alterações pendentes
  // precisam ser salvas ou descartadas antes de sair da porta.
  function navegarParaPontos(destinoId) {
    if (destinoId) onVerPonto?.(destinoId)
    else onCriarPonto?.()
  }

  function pedirNavegacaoParaPontos(destinoId) {
    if (!sujo) {
      navegarParaPontos(destinoId)
      return
    }
    setConfirmar({ tipo: 'navegar', destinoId })
  }

  // O vínculo do ponto é gravado pelo endpoint granular antes do restante da
  // porta. Assim a uniqueness do banco é validada de verdade e uma disputa
  // entre abas devolve uma mensagem clara, com recarga da lista de pontos.
  async function salvarComPontoNaApi(porta, dados) {
    const usaPonto =
      !porta.sfp && (equipamento.tipo === 'switch' || porta.lado === 'verso')
    try {
      if (usaPonto) {
        await api(`/portas/${porta.id}/ponto`, {
          metodo: 'PUT',
          corpo: {
            pontoId: dados.pontoRede?.pontoId || null,
            tipoPorta: equipamento.tipo === 'switch' ? 'switch' : 'patch',
          },
        })
      }
      if (equipamento.tipo === 'patch_panel' && porta.lado === 'frente') {
        if (dados.vinculo?.portaId) {
          await api('/vinculos-patch', {
            metodo: 'POST',
            corpo: {
              portaPatchId: porta.id,
              portaSwitchId: dados.vinculo.portaId,
            },
          })
        } else {
          await api('/vinculos-patch', {
            metodo: 'DELETE',
            corpo: { portaPatchId: porta.id },
          })
        }
      }
      setErroPonto('')
      onSalvarIndividual(porta, dados)
    } catch (erro) {
      const mensagem = String(erro?.message ?? 'Erro ao vincular o ponto')
      if (/ponto acabou de ser ocupado|ponto já vinculado/i.test(mensagem)) {
        setErroPonto('Este ponto acabou de ser ocupado. A lista foi recarregada.')
        setVersaoPontos((atual) => atual + 1)
      } else if (/destino acabou de ser ocupado/i.test(mensagem)) {
        setErroPonto('Este destino acabou de ser ocupado. Escolha outra porta.')
      } else {
        setErroPonto(mensagem)
      }
    }
  }

  function irParaPasso(direcao) {
    if (indicePasso < 0 || !Array.isArray(passos) || passos.length < 2) return
    const novo = (indicePasso + direcao + passos.length) % passos.length
    const lado = temDoisLados
      ? ladoEfetivo
      : exibindo[0]?.lado || null
    onTrocarPasso(novo, lado)
  }

  if (!portaAtiva) return null

  const infoStatus = estadoPortaInfo(calcularEstadoPorta(portaAtiva, falhas))
  const podeNavegar = !lote && Array.isArray(passos) && passos.length > 1

  return (
    <div
      className="painel-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) pedirParaFechar()
      }}
    >
      <aside
        ref={painelRef}
        className="porta-painel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="porta-painel-titulo"
        tabIndex={-1}
      >
        <header className="porta-painel-cabecalho">
          {lote ? (
            <div>
              <h3 id="porta-painel-titulo">
                Editar {exibindo.length}{' '}
                {exibindo.length === 1 ? 'porta' : 'portas'}
              </h3>
              <p>
                {equipamento.tipo === 'switch' ? 'Switch' : 'Patch panel'} ·{' '}
                {equipamento.nome}
              </p>
            </div>
          ) : (
            <div className="painel-cabecalho-porta">
              <div className="painel-cabecalho-linha">
                <div>
                  <h3 id="porta-painel-titulo">
                    {portaAtiva.sfp && <SfpIcon size={16} />}
                    {portaAtiva.sfp
                      ? `Slot SFP ${portaAtiva.numero}`
                      : `Porta ${portaAtiva.numero}`}
                    {portaAtiva.lado ? ` (${ROTULO_LADO[portaAtiva.lado]})` : ''}
                  </h3>
                  <p>
                    {equipamento.tipo === 'switch' ? 'Switch' : 'Patch panel'} -{' '}
                    {equipamento.nome}
                  </p>
                </div>
                {podeNavegar && (
                  <div className="painel-nav">
                    <button
                      type="button"
                      className="painel-nav-seta"
                      onClick={() => irParaPasso(-1)}
                      aria-label={portaAtiva.sfp ? 'Slot anterior' : 'Porta anterior'}
                      title={portaAtiva.sfp ? 'Slot anterior' : 'Porta anterior'}
                    >
                      <ChevronLeftIcon size={16} />
                    </button>
                    <button
                      type="button"
                      className="painel-nav-seta"
                      onClick={() => irParaPasso(1)}
                      aria-label={portaAtiva.sfp ? 'Próximo slot' : 'Próxima porta'}
                      title={portaAtiva.sfp ? 'Próximo slot' : 'Próxima porta'}
                    >
                      <ChevronRightIcon size={16} />
                    </button>
                  </div>
                )}
              </div>
              <div className="painel-cabecalho-linha">
                <span
                  className="painel-status"
                  style={{
                    background: infoStatus.cor,
                    borderColor: infoStatus.borda,
                    color: infoStatus.texto,
                  }}
                >
                  <infoStatus.Icone size={12} />
                  {infoStatus.selo}
                </span>
                <span className="painel-nome-porta">
                  {portaAtiva.nome || equipamento.nome}
                </span>
              </div>
            </div>
          )}
          <button
            type="button"
            className="btn-fechar"
            onClick={pedirParaFechar}
            aria-label="Fechar painel"
          >
            <XIcon size={20} />
          </button>
        </header>

        {erroPonto && <p className="seletor-ponto-erro painel-erro-ponto">{erroPonto}</p>}

        {temDoisLados && (
          <div className="painel-lados" role="tablist" aria-label="Lado do patch panel">
            {['frente', 'verso'].map((lado) => (
              <button
                key={lado}
                type="button"
                role="tab"
                className={`painel-lado-btn${ladoEfetivo === lado ? ' ativo' : ''}`}
                aria-selected={ladoEfetivo === lado}
                onClick={() => setLadoAtivo(lado)}
              >
                {ROTULO_LADO[lado]}
              </button>
            ))}
          </div>
        )}

        {!lote && (
          <div
            className="painel-abas"
            role="tablist"
            aria-label="Modo de exibição da porta"
          >
            <button
              type="button"
              role="tab"
              id="painel-aba-resumo"
              aria-selected={aba === 'resumo'}
              aria-controls="painel-conteudo-resumo"
              className={`painel-aba-btn${aba === 'resumo' ? ' ativo' : ''}`}
              onClick={() => setAba('resumo')}
            >
              Resumo
            </button>
            <button
              type="button"
              role="tab"
              id="painel-aba-editar"
              aria-selected={aba === 'editar'}
              aria-controls="painel-conteudo-editar"
              className={`painel-aba-btn${aba === 'editar' ? ' ativo' : ''}`}
              onClick={() => setAba('editar')}
            >
              Editar
            </button>
          </div>
        )}

        {!lote && portaAtiva && (
          <ResumoPorta
            key={portaAtiva.id}
            id="painel-conteudo-resumo"
            role="tabpanel"
            aria-labelledby="painel-aba-resumo"
            sala={sala}
            rack={rack}
            equipamento={equipamento}
            porta={portaAtiva}
            falhas={falhas}
            pontoLigado={pontoLigado}
            testeDoPonto={testeDoPonto}
            hidden={aba !== 'resumo'}
            onEditar={() => setAba('editar')}
            onConectar={() => {
              setAba('editar')
              setFocoSecao('dispositivo')
            }}
            onPedirLiberar={() => setConfirmar({ tipo: 'liberar' })}
            onRegistrarFalha={(porta, dadosFalha) => {
              onRegistrarFalha?.(porta, dadosFalha)
              setVersaoForm((v) => v + 1)
            }}
            onRegistrarTeste={(porta, resultado) => {
              onRegistrarTeste?.(porta, resultado)
              setVersaoForm((v) => v + 1)
            }}
            onAbrirEquipamento={onAbrirEquipamento}
            onVoltarSala={onVoltarSala}
            onVoltarRack={onVoltarRack}
            onVerPonto={(pontoId) => pedirNavegacaoParaPontos(pontoId)}
            onFechar={pedirParaFechar}
          />
        )}

        {lote ? (
          <FormLote
            quantidade={exibindo.length}
            onDirty={setSujo}
            onAplicar={(campos) =>
              onSalvarLote(exibindo.map((p) => p.id), campos)
            }
            onCancelar={pedirParaFechar}
          />
        ) : (
          <FormIndividual
            key={`${portaAtiva.id}-${versaoForm}`}
            id="painel-conteudo-editar"
            role="tabpanel"
            aria-labelledby="painel-aba-editar"
            sala={sala}
            equipamento={equipamento}
            porta={portaAtiva}
            hidden={aba !== 'editar'}
            focoSecao={focoSecao}
            onFocoConsumido={() => setFocoSecao(null)}
            onDirty={setSujo}
            onRascunho={(dados) => {
              rascunhoRef.current = dados
            }}
            onAplicar={(dados) => salvarComPontoNaApi(portaAtiva, dados)}
            onCancelar={pedirParaFechar}
            onCriarPonto={() => pedirNavegacaoParaPontos(null)}
            onVerPonto={(pontoId) => pedirNavegacaoParaPontos(pontoId)}
            versaoPontos={versaoPontos}
          />
        )}
      </aside>

      {confirmar?.tipo === 'fechar' && (
        <ConfirmDialog
          titulo="Descartar alterações?"
          texto="Há alterações não aplicadas nesta porta. Fechar o painel vai perdê-las."
          confirmarLabel="Descartar e fechar"
          cancelarLabel="Continuar editando"
          onConfirmar={() => {
            setConfirmar(null)
            setSujo(false)
            onFechar()
          }}
          onCancelar={() => setConfirmar(null)}
        />
      )}

      {confirmar?.tipo === 'navegar' && (
        <ConfirmDialog
          titulo="Ir para Pontos com alterações?"
          texto="Há alterações não aplicadas nesta porta. Salve antes de sair ou descarte-as."
          confirmarLabel="Salvar e ir"
          cancelarLabel="Cancelar"
          extraLabel="Descartar e ir"
          onExtra={() => {
            const { destinoId } = confirmar
            setConfirmar(null)
            setSujo(false)
            navegarParaPontos(destinoId)
          }}
          onConfirmar={() => {
            const { destinoId } = confirmar
            if (rascunhoRef.current) {
              salvarComPontoNaApi(portaAtiva, rascunhoRef.current)
            }
            setConfirmar(null)
            setSujo(false)
            navegarParaPontos(destinoId)
          }}
          onCancelar={() => setConfirmar(null)}
        />
      )}

      {confirmar?.tipo === 'passo' && (
        <ConfirmDialog
          titulo="Trocar de porta?"
          texto="Há alterações não aplicadas nesta porta. Ao trocar de porta, elas serão perdidas."
          confirmarLabel="Descartar e trocar"
          cancelarLabel="Ficar nesta porta"
          onConfirmar={() => {
            setExibindo(confirmar.portas)
            setSujo(false)
            setConfirmar(null)
          }}
          onCancelar={() => {
            const alvo = indicePasso
            setConfirmar(null)
            if (alvo >= 0) {
              onTrocarPasso(
                alvo,
                temDoisLados ? ladoEfetivo : exibindo[0]?.lado || null
              )
            }
          }}
        />
      )}

      {confirmar?.tipo === 'liberar' && (
        <ConfirmDialog
          titulo="Liberar porta?"
          texto={
            portaAtiva.sfp
              ? 'Isso desfaz o vínculo do slot e remove o módulo instalado. Padrão do slot, teste e observação são mantidos.'
              : 'Isso desfaz a conexão e os vínculos desta porta (dispositivo, ponto de rede, vínculo e uplink). Nome, estado, categoria do cabo, teste e observação são mantidos.'
          }
          confirmarLabel="Liberar porta"
          cancelarLabel="Cancelar"
          perigo
          onConfirmar={() => {
            setConfirmar(null)
            setSujo(false)
            onLiberar?.(portaAtiva)
            setVersaoForm((v) => v + 1)
            setAba('resumo')
          }}
          onCancelar={() => setConfirmar(null)}
        />
      )}
    </div>
  )
}
