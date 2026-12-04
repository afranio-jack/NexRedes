// Seletor de vínculo em duas etapas — substitui o antigo <select> gigante
// da seção "Vínculos" do painel da porta:
// - Etapa 1: escolher o TIPO do destino (patch panel ou switch) e o
//   equipamento alvo, com campo de busca quando há mais de um candidato;
// - Etapa 2: escolher a porta numa GRADE VISUAL numerada (como a faixa da
//   página): livres clicáveis, ocupadas desabilitadas com tooltip mostrando
//   a que estão vinculadas e a selecionada em destaque forte.
// Atalhos: "Usar próxima porta livre" e digitação rápida por número.
// Regras: porta de switch pode ligar a um patch panel (sempre pela FRENTE,
// por patch cord) ou diretamente a outra porta de switch (cabo direto); a
// frente do patch panel liga apenas a uma porta de switch. O próprio switch
// em edição nunca aparece como destino.
// GradePortasVinculo é exportada à parte para o PontoModal reutilizar.

import { useMemo, useRef, useState } from 'react'
import {
  SearchIcon,
  SwitchIcon,
  PatchPanelIcon,
  ZapIcon,
} from '../icons'
import {
  listarPatchPanels,
  listarSwitches,
  portasComuns,
  buscarPortaVinculada,
  criarVinculo,
  descricaoVinculo,
  normalizarVinculo,
  vinculoApontaPara,
} from '../../utils/racks'
import { ROTULO_LADO, rotuloPortaCurto } from './opcoes'

// ---------- Grade visual de portas (reutilizável) ----------

export function GradePortasVinculo({
  titulo,
  rotulo,
  portas,
  selecaoId,
  estaLivre,
  rotuloOcupada,
  aoSelecionar,
}) {
  const refs = useRef({})
  const [focoId, setFocoId] = useState(null)
  const [numero, setNumero] = useState('')
  const [erro, setErro] = useState('')

  const livres = useMemo(
    () => portas.filter((porta) => estaLivre(porta)),
    [portas, estaLivre]
  )

  function rotuloDaPorta(porta) {
    return `${rotuloPortaCurto(porta)}${
      porta.lado ? ` (${ROTULO_LADO[porta.lado]})` : ''
    }`
  }

  function focarBotao(porta) {
    const botao = refs.current[porta.id]
    if (!botao) return
    botao.focus()
    botao.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  // Setas navegam entre as portas livres (roving tabindex); Enter/Espaço
  // selecionam (comportamento nativo do botão)
  function aoTeclar(event, porta) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    if (livres.length === 0) return
    let alvo = null
    if (event.key === 'Home') alvo = livres[0]
    else if (event.key === 'End') alvo = livres[livres.length - 1]
    else {
      const indice = livres.findIndex((p) => p.id === porta.id)
      const novo =
        event.key === 'ArrowRight' ? indice + 1 : indice - 1
      alvo = livres[(novo + livres.length) % livres.length]
    }
    if (alvo) focarBotao(alvo)
  }

  // Digitação rápida: número + Enter seleciona a porta quando livre
  function irParaPortaDigitada(event) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    const n = Number(numero)
    if (!n) {
      setErro('Digite o número de uma porta.')
      return
    }
    const alvo = portas.find((porta) => porta.numero === n)
    if (!alvo) {
      setErro(`Não existe porta ${n} neste equipamento.`)
      return
    }
    if (!estaLivre(alvo)) {
      setErro(`Porta ${n} está ocupada — ${rotuloOcupada(alvo)}.`)
      return
    }
    setErro('')
    aoSelecionar(alvo)
    focarBotao(alvo)
  }

  // Primeira porta livre diferente da atual (avança a cada clique)
  function usarProximaLivre() {
    const alvo = livres.find((p) => p.id !== selecaoId) || livres[0]
    if (!alvo) return
    setErro('')
    aoSelecionar(alvo)
    focarBotao(alvo)
  }

  const idTabInicial =
    selecaoId && portas.some((p) => p.id === selecaoId && estaLivre(p))
      ? selecaoId
      : livres[0]?.id || null
  const idTab = focoId || idTabInicial

  return (
    <div className="vinculo-grade">
      {rotulo && <p className="vinculo-rotulo">{rotulo}</p>}
      <div className="vinculo-atalhos">
        <input
          type="number"
          className="campo-input vinculo-input-numero"
          aria-label={`Número da porta — digite e pressione Enter (${titulo})`}
          placeholder="Nº + Enter"
          min="1"
          value={numero}
          onChange={(event) => {
            setNumero(event.target.value)
            setErro('')
          }}
          onKeyDown={irParaPortaDigitada}
        />
        <button
          type="button"
          className="vinculo-btn"
          onClick={usarProximaLivre}
          disabled={livres.length === 0}
        >
          <ZapIcon size={14} />
          Usar próxima porta livre
        </button>
      </div>
      {livres.length === 0 && (
        <p className="painel-nota">Nenhuma porta livre neste equipamento.</p>
      )}
      <div className="vinculo-portas" role="group" aria-label={titulo}>
        {portas.map((porta) => {
          const livre = estaLivre(porta)
          const selecionada = porta.id === selecaoId
          const rotulo = rotuloDaPorta(porta)
          const motivo = livre ? '' : rotuloOcupada(porta)
          return (
            <button
              key={porta.id}
              type="button"
              ref={(el) => {
                if (el) refs.current[porta.id] = el
                else delete refs.current[porta.id]
              }}
              className={`vinculo-porta${selecionada ? ' selecionada' : ''}${
                livre ? '' : ' ocupada'
              }`}
              disabled={!livre}
              title={
                livre
                  ? undefined
                  : `${rotulo} — ${motivo}`
              }
              aria-label={
                selecionada
                  ? `${rotulo} (selecionada)`
                  : livre
                    ? rotulo
                    : `${rotulo} — ${motivo}`
              }
              aria-pressed={selecionada}
              tabIndex={porta.id === idTab ? 0 : -1}
              onClick={() => {
                setErro('')
                aoSelecionar(porta)
              }}
              onFocus={() => setFocoId(porta.id)}
              onKeyDown={(event) => aoTeclar(event, porta)}
            >
              {porta.numero}
            </button>
          )
        })}
      </div>
      {erro && (
        <p className="vinculo-erro" role="alert">
          {erro}
        </p>
      )}
    </div>
  )
}

// ---------- Seletor em duas etapas (tipo → equipamento → porta) ----------

// A frente do patch panel liga apenas a portas comuns do switch.
function portasAlvoDoEquipamento(equipamento) {
  return equipamento.tipo === 'patch_panel'
    ? portasComuns(equipamento)
    : equipamento.portas || []
}

function contarLivres(equipamento, estaLivre) {
  return portasAlvoDoEquipamento(equipamento).filter((porta) =>
    estaLivre(porta)
  ).length
}

function totalPortas(equipamento) {
  return portasAlvoDoEquipamento(equipamento).length
}

function nomeDoTipo(tipo) {
  return tipo === 'patch_panel' ? 'patch panel' : 'switch'
}

export default function SeletorVinculo({
  sala,
  equipamento,
  porta,
  valor,
  aoAlterar,
  onCriarEquipamento,
}) {
  const aceitaSwitch = equipamento.tipo === 'switch'
  const vinculoAtual = normalizarVinculo(sala, valor)
  const [tipoAlvo, setTipoAlvo] = useState(
    () => (aceitaSwitch ? vinculoAtual?.tipoDestino : 'switch') || 'patch_panel'
  )
  const [trocando, setTrocando] = useState(false)
  const [equipamentoId, setEquipamentoId] = useState(
    () => vinculoAtual?.idDestino || ''
  )
  const [busca, setBusca] = useState('')

  // Livre = sem vínculo, exceto o espelho da própria porta em edição
  // (regra "uma mesma porta/lado não pode ter dois vínculos")
  function estaLivre(candidata) {
    return (
      !candidata.vinculo ||
      vinculoApontaPara(candidata.vinculo, equipamento.id, porta.id)
    )
  }

  function motivoOcupada(candidata) {
    const vinculo = descricaoVinculo(sala, candidata)
    return vinculo ? `ligada a ${vinculo}` : 'em uso'
  }

  const candidatos = useMemo(() => {
    const lista =
      tipoAlvo === 'patch_panel'
        ? listarPatchPanels(sala)
        : listarSwitches(sala)
    return lista.filter((item) => item.id !== equipamento.id)
  }, [sala, tipoAlvo, equipamento.id])

  const unico = candidatos.length === 1
  const equipamentoAlvo = unico
    ? candidatos[0]
    : candidatos.find((item) => item.id === equipamentoId) || null

  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    if (!termo) return candidatos
    return candidatos.filter((item) =>
      `${item.nome} ${item.modelo || ''}`
        .toLowerCase()
        .includes(termo)
    )
  }, [candidatos, busca])

  const portasAlvo = useMemo(() => {
    if (!equipamentoAlvo) return []
    return portasAlvoDoEquipamento(equipamentoAlvo).sort(
      (a, b) => a.numero - b.numero
    )
  }, [equipamentoAlvo])

  const achado = vinculoAtual
    ? buscarPortaVinculada(sala, { vinculo: vinculoAtual })
    : null
  const mostraResumo = Boolean(vinculoAtual) && !trocando
  const selecaoId =
    equipamentoAlvo && vinculoAtual?.idDestino === equipamentoAlvo.id
      ? vinculoAtual.portaDestino
      : null

  function trocarTipo(tipo) {
    if (tipo === tipoAlvo) return
    setTipoAlvo(tipo)
    setEquipamentoId('')
    setBusca('')
  }

  function selecionarPortaAlvo(portaEscolhida) {
    setTrocando(false)
    aoAlterar(criarVinculo(equipamentoAlvo, portaEscolhida))
  }

  if (mostraResumo) {
    const Icone = achado?.equipamento?.tipo === 'switch' ? SwitchIcon : PatchPanelIcon
    return (
      <div className="vinculo-resumo">
        <span className="vinculo-resumo-icone" aria-hidden="true">
          <Icone size={16} />
        </span>
        <div className="vinculo-resumo-texto">
          {achado?.porta ? (
            <>
              <strong>{achado.equipamento.nome}</strong>
              <span>
                Porta {achado.porta.numero}
                {achado.vinculo.lado
                  ? ` (${ROTULO_LADO[achado.vinculo.lado]})`
                  : ''}
              </span>
            </>
          ) : (
            <>
              <strong>Vínculo indisponível</strong>
              <span>O equipamento ou a porta vinculada não existe mais.</span>
            </>
          )}
        </div>
        <div className="vinculo-resumo-acoes">
          <button
            type="button"
            className="vinculo-btn"
            onClick={() => setTrocando(true)}
          >
            Trocar
          </button>
          <button
            type="button"
            className="vinculo-btn perigo"
            onClick={() => {
              setTrocando(false)
              aoAlterar(null)
            }}
          >
            Remover vínculo
          </button>
        </div>
      </div>
    )
  }

  if (candidatos.length === 0) {
    const tipo = nomeDoTipo(tipoAlvo)
    return (
      <div className="vinculo-vazio">
        <p className="painel-nota">Não existe nada conectado.</p>
        <p className="painel-nota">
          {tipoAlvo === 'switch' && aceitaSwitch
            ? 'Nenhum outro switch nesta sala para ligar diretamente.'
            : `Nenhum ${tipo} disponível nesta sala.`}
        </p>
        {onCriarEquipamento && (
          <button
            type="button"
            className="vinculo-btn"
            onClick={onCriarEquipamento}
          >
            Cadastrar {tipo}
          </button>
        )}
      </div>
    )
  }

  const notaLado =
    tipoAlvo === 'patch_panel'
      ? 'A porta do switch conecta pela FRENTE do patch panel (lado do switch), por patch cord.'
      : equipamento.tipo === 'switch'
        ? 'As duas portas de switch são ligadas por um cabo direto, sem patch panel no meio.'
        : 'A frente do patch panel conecta a uma porta do switch por patch cord.'

  return (
    <div className="vinculo-seletor">
      {aceitaSwitch && (
        <div className="vinculo-tipos" role="group" aria-label="Tipo de destino">
          <button
            type="button"
            className={`vinculo-tipo${tipoAlvo === 'patch_panel' ? ' ativo' : ''}`}
            aria-pressed={tipoAlvo === 'patch_panel'}
            onClick={() => trocarTipo('patch_panel')}
          >
            <PatchPanelIcon size={14} />
            Patch Panel
          </button>
          <button
            type="button"
            className={`vinculo-tipo${tipoAlvo === 'switch' ? ' ativo' : ''}`}
            aria-pressed={tipoAlvo === 'switch'}
            onClick={() => trocarTipo('switch')}
          >
            <SwitchIcon size={14} />
            Switch
          </button>
        </div>
      )}

      <p className="painel-nota">{notaLado}</p>

      {candidatos.length > 1 && !equipamentoAlvo && (
        <div className="vinculo-equip">
          <div className="vinculo-equip-busca">
            <SearchIcon size={14} />
            <input
              type="text"
              className="campo-input"
              aria-label="Buscar equipamento por nome ou modelo"
              placeholder="Buscar por nome ou modelo"
              value={busca}
              onChange={(event) => setBusca(event.target.value)}
            />
          </div>
          {filtrados.length === 0 && (
            <p className="painel-nota">Nenhum equipamento encontrado.</p>
          )}
          <ul className="vinculo-equip-lista">
            {filtrados.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  className="vinculo-equip-card"
                  onClick={() => setEquipamentoId(item.id)}
                >
                  <span className="vinculo-equip-icone" aria-hidden="true">
                    {item.tipo === 'patch_panel' ? (
                      <PatchPanelIcon size={15} />
                    ) : (
                      <SwitchIcon size={15} />
                    )}
                  </span>
                  <span className="vinculo-equip-info">
                    <strong>{item.nome}</strong>
                    <span>
                      {contarLivres(item, estaLivre)} de {totalPortas(item)}{' '}
                      portas livres
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {equipamentoAlvo && (
        <>
          <div className="vinculo-cabecalho">
            <strong>
              <span className="vinculo-cabecalho-icone" aria-hidden="true">
                {equipamentoAlvo.tipo === 'patch_panel' ? (
                  <PatchPanelIcon size={15} />
                ) : (
                  <SwitchIcon size={15} />
                )}
              </span>
              {equipamentoAlvo.nome}
            </strong>
            <span className="vinculo-cabecalho-acoes">
              {candidatos.length > 1 && (
                <button
                  type="button"
                  className="vinculo-btn"
                  onClick={() => setEquipamentoId('')}
                >
                  Trocar equipamento
                </button>
              )}
              {valor && (
                <button
                  type="button"
                  className="vinculo-btn"
                  onClick={() => setTrocando(false)}
                >
                  Cancelar
                </button>
              )}
            </span>
          </div>
          <GradePortasVinculo
            titulo={`Portas de ${equipamentoAlvo.nome}`}
            rotulo={
              equipamentoAlvo.tipo === 'patch_panel'
                ? 'Escolha a porta da frente do patch panel'
                : 'Escolha a porta do switch'
            }
            portas={portasAlvo}
            selecaoId={selecaoId}
            estaLivre={estaLivre}
            rotuloOcupada={motivoOcupada}
            aoSelecionar={selecionarPortaAlvo}
          />
        </>
      )}
    </div>
  )
}
