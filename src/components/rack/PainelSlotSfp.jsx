// Painel lateral exclusivo dos slots SFP. A barra segue a ordem pedida:
// cabeçalho, módulo instalado, CONEXÃO, função/observações, último teste e
// rodapé com Salvar/Cancelar. A conexão só aceita outro switch.

import { useEffect, useMemo, useRef, useState } from 'react'
import {
  XIcon,
  SfpIcon,
  PlugIcon,
  SwitchIcon,
  SearchIcon,
} from '../icons'
import { CampoInput, CampoSelect, CampoTextarea } from '../sala/Campo'
import ConfirmDialog from '../sala/ConfirmDialog'
import {
  PADROES_SLOT_SFP,
  TIPOS_MODULO_SFP,
  VELOCIDADES_MODULO_SFP,
  CONECTORES_MODULO_SFP,
  padraoSlotSfpInfo,
  tipoModuloSfpInfo,
  estadoPortaInfo,
} from './opcoes'
import { calcularEstadoPorta } from '../../utils/racks'
import { validarModuloSfp } from '../../utils/sfp'
import './rack.css'

const OPCOES_PADRAO = PADROES_SLOT_SFP.map((item) => ({
  valor: item.id,
  label: item.label,
}))
const OPCOES_TIPO = [{ valor: '', label: '—' }].concat(
  TIPOS_MODULO_SFP.map((item) => ({ valor: item.id, label: item.label }))
)
const OPCOES_VELOCIDADE = [{ valor: '', label: '—' }].concat(
  VELOCIDADES_MODULO_SFP.map((item) => ({ valor: item.id, label: item.label }))
)
const OPCOES_CONECTOR = CONECTORES_MODULO_SFP.map((valor) => ({
  valor,
  label: valor,
}))

function moduloEhFibra(tipo) {
  return Boolean(tipoModuloSfpInfo(tipo)?.fibra)
}

// Switch diferente, slot SFP livre (ou RJ45 livre quando o módulo é cobre).
function destinosDe(sala, equipamento, porta) {
  const destinos = []
  for (const rack of sala.racks || []) {
    for (const outro of rack.equipamentos || []) {
      if (outro.tipo !== 'switch' || outro.id === equipamento.id) continue
      const slots = (outro.portas || []).filter((p) => p.sfp)
      const rj45 = (outro.portas || []).filter((p) => !p.sfp)
      const podeRj45 = porta.modulo?.tipo === 'cobre_rj45'
      const opcoes = [
        ...slots.map((slot) => ({ porta: slot, tipo: 'slot' })),
        ...(podeRj45
          ? rj45.map((portaRj) => ({ porta: portaRj, tipo: 'rj45' }))
          : []),
      ]
      if (opcoes.length === 0) continue
      destinos.push({
        equipamento: outro,
        rack,
        posicaoU: outro.posicaoU,
        opcoes,
      })
    }
  }
  return destinos
}

function temSlotLivre(destino) {
  return destino.opcoes.some(({ porta }) => !porta.conexaoSwitch)
}

export default function PainelSlotSfp({
  sala,
  equipamento,
  porta,
  onFechar,
  onSalvar,
  onConectar,
  onDesconectar,
  onRegistrarTeste,
  onIrParaEquipamento,
  onAdicionarSwitch,
  onTrocarPasso,
  passos = [],
  indicePasso = -1,
}) {
  const [form, setForm] = useState(() => ({
    padraoSlot: porta.padraoSlot || 'sfp',
    moduloPresente: porta.modulo?.presente ? 'sim' : 'nao',
    moduloTipo: porta.modulo?.tipo || '',
    moduloVelocidade: porta.modulo?.velocidade || '',
    moduloConector: porta.modulo?.conector || 'LC',
    moduloAlcance: porta.modulo?.alcance || '',
    // A "função" do slot usa o campo de nome da porta (já persistido).
    funcao: porta.nome || '',
    observacao: porta.observacao || '',
    ultimoTeste: porta.ultimoTeste || 'SEM_TESTE',
  }))
  const [erro, setErro] = useState('')
  const [sujo, setSujo] = useState(false)
  const [etapa, setEtapa] = useState('detalhes')
  const [busca, setBusca] = useState('')
  const [expandido, setExpandido] = useState(null)
  const [destinoEscolhido, setDestinoEscolhido] = useState(null)
  const [confirmarDesconectar, setConfirmarDesconectar] = useState(false)
  const [confirmarFechar, setConfirmarFechar] = useState(false)
  const painelRef = useRef(null)

  useEffect(() => {
    painelRef.current?.focus()
  }, [])

  useEffect(() => {
    function aoTeclar(event) {
      if (event.key !== 'Escape') return
      event.stopPropagation()
      if (confirmarDesconectar) {
        setConfirmarDesconectar(false)
        return
      }
      if (etapa !== 'detalhes') {
        setEtapa('detalhes')
        setDestinoEscolhido(null)
        return
      }
      pedirFechar()
    }
    window.addEventListener('keydown', aoTeclar, true)
    return () => window.removeEventListener('keydown', aoTeclar, true)
  }, [sujo, etapa, confirmarDesconectar, onFechar])

  function pedirFechar() {
    if (sujo) {
      setConfirmarFechar(true)
      return
    }
    onFechar()
  }

  function atualizar(chave, valor) {
    setForm((atual) => ({ ...atual, [chave]: valor }))
    setErro('')
    setSujo(true)
  }

  const destinos = useMemo(
    () => destinosDe(sala, equipamento, { ...porta, modulo: { ...porta.modulo, presente: form.moduloPresente === 'sim', tipo: form.moduloTipo } }),
    [sala, equipamento, porta, form.moduloPresente, form.moduloTipo]
  )
  const buscaNormalizada = busca.trim().toLowerCase()
  const destinosFiltrados = destinos.filter((destino) => {
    if (!buscaNormalizada) return true
    return [destino.equipamento.nome, destino.equipamento.modelo, destino.rack?.nome]
      .filter(Boolean)
      .some((valor) => String(valor).toLowerCase().includes(buscaNormalizada))
  })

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
  const erroModulo = validarModuloSfp({
    sfp: true,
    padraoSlot: form.padraoSlot,
    modulo,
  })

  function aoSalvar(event) {
    event.preventDefault()
    if (erroModulo) {
      setErro(erroModulo)
      return
    }
    const mudouModulo = porta.modulo?.presente !== modulo.presente
    if (mudouModulo && porta.modulo?.presente && porta.conexaoSwitch) {
      if (!window.confirm('Remover o módulo também desfaz a conexão deste slot. Continuar?')) {
        return
      }
    }
    onSalvar({
      padraoSlot: form.padraoSlot,
      modulo,
      nome: form.funcao,
      observacao: form.observacao,
      ultimoTeste: form.ultimoTeste,
    })
    setSujo(false)
  }

  function aoConectar() {
    if (!destinoEscolhido) return
    onConectar(destinoEscolhido.equipamento.id, destinoEscolhido.porta.id)
    setEtapa('detalhes')
    setDestinoEscolhido(null)
    setSujo(false)
  }

  function irParaPasso(direcao) {
    if (indicePasso < 0 || passos.length < 2) return
    const alvo = passos[(indicePasso + direcao + passos.length) % passos.length]
    if (alvo?.[0]) onTrocarPasso?.((indicePasso + direcao + passos.length) % passos.length)
  }

  const info = estadoPortaInfo(calcularEstadoPorta(porta, sala.falhas || []))
  const status = porta.conexaoSwitch ? estadoPortaInfo('uplink') : info
  const padrao = padraoSlotSfpInfo(form.padraoSlot)
  const conexao = porta.conexaoSwitch

  return (
    <div
      className="painel-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) pedirFechar()
      }}
    >
      <aside
        ref={painelRef}
        className="porta-painel painel-sfp"
        role="dialog"
        aria-modal="true"
        aria-labelledby="slot-sfp-titulo"
        tabIndex={-1}
      >
        <header className="porta-painel-cabecalho painel-sfp-cabecalho">
          <div>
            <h3 id="slot-sfp-titulo">
              <SfpIcon size={16} /> Slot SFP {porta.numero}
            </h3>
            <p>Switch · {equipamento.nome}</p>
            <div className="painel-sfp-badges">
              <span className="painel-badge">{padrao.label}</span>
              <span
                className="painel-badge painel-badge-status"
                style={{ borderColor: status.borda, color: status.texto }}
              >
                {status.selo}
              </span>
            </div>
          </div>
          <div className="painel-sfp-acoes">
            {passos.length > 1 && (
              <>
                <button
                  type="button"
                  className="painel-nav-seta"
                  onClick={() => irParaPasso(-1)}
                  aria-label="Slot anterior"
                >
                  ‹
                </button>
                <button
                  type="button"
                  className="painel-nav-seta"
                  onClick={() => irParaPasso(1)}
                  aria-label="Próximo slot"
                >
                  ›
                </button>
              </>
            )}
            <button type="button" className="btn-fechar" onClick={pedirFechar} aria-label="Fechar painel">
              <XIcon size={20} />
            </button>
          </div>
        </header>

        <form className="painel-form painel-sfp-form" onSubmit={aoSalvar}>
          <section className="painel-secao">
            <h4>Módulo instalado</h4>
            <div className="campo">
              <label>Sem módulo / Com módulo</label>
              <div className="painel-toggle" role="group" aria-label="Módulo instalado">
                <button
                  type="button"
                  className={form.moduloPresente === 'nao' ? 'ativo' : ''}
                  onClick={() => atualizar('moduloPresente', 'nao')}
                >
                  Sem módulo
                </button>
                <button
                  type="button"
                  className={form.moduloPresente === 'sim' ? 'ativo' : ''}
                  onClick={() => atualizar('moduloPresente', 'sim')}
                >
                  Com módulo
                </button>
              </div>
            </div>
            <CampoSelect
              chave={`slot-${porta.id}-padrao`}
              label="Padrão do slot"
              valor={form.padraoSlot}
              opcoes={OPCOES_PADRAO}
              aoAlterar={(valor) => atualizar('padraoSlot', valor)}
            />
            {modulo.presente && (
              <div className="painel-grid-2">
                <CampoSelect
                  chave={`slot-${porta.id}-tipo`}
                  label="Tipo do módulo"
                  valor={form.moduloTipo}
                  opcoes={OPCOES_TIPO}
                  aoAlterar={(valor) => atualizar('moduloTipo', valor)}
                  erro={!form.moduloTipo ? erroModulo : ''}
                />
                <CampoSelect
                  chave={`slot-${porta.id}-vel`}
                  label="Velocidade do módulo"
                  valor={form.moduloVelocidade}
                  opcoes={OPCOES_VELOCIDADE}
                  aoAlterar={(valor) => atualizar('moduloVelocidade', valor)}
                  erro={
                    form.moduloVelocidade && erroModulo?.includes('velocidade')
                      ? erroModulo
                      : ''
                  }
                />
                {moduloEhFibra(form.moduloTipo) && (
                  <CampoSelect
                    chave={`slot-${porta.id}-con`}
                    label="Conector"
                    valor={form.moduloConector}
                    opcoes={OPCOES_CONECTOR}
                    aoAlterar={(valor) => atualizar('moduloConector', valor)}
                  />
                )}
                <CampoInput
                  chave={`slot-${porta.id}-alc`}
                  label="Alcance (opcional)"
                  placeholder="ex.: 10 km"
                  valor={form.moduloAlcance}
                  aoAlterar={(valor) => atualizar('moduloAlcance', valor)}
                />
              </div>
            )}
            {erroModulo && (
              <p className="campo-erro" role="alert">
                {erroModulo}
              </p>
            )}
          </section>

          <section className="painel-secao">
            <h4>Conexão</h4>
            {etapa === 'detalhes' && !conexao && (
              <div className="painel-conexao-vazio">
                <PlugIcon size={22} />
                <p>Nada conectado neste slot</p>
                <button
                  type="button"
                  className="btn-modal primario"
                  disabled={!modulo.presente || Boolean(erroModulo)}
                  title={
                    !modulo.presente ? 'Instale um módulo para poder conectar' : ''
                  }
                  onClick={() => {
                    setEtapa('lista')
                    setBusca('')
                  }}
                >
                  Conectar dispositivo
                </button>
                {!modulo.presente && (
                  <span className="painel-nota">
                    Instale um módulo para poder conectar
                  </span>
                )}
              </div>
            )}

            {etapa === 'detalhes' && conexao && (
              <div className="painel-conexao-card">
                <SwitchIcon size={22} />
                <div>
                  <strong>
                    Este slot ↔ {conexao.nomeSwitch} · Slot SFP {conexao.numeroSlot}
                  </strong>
                </div>
                <div className="painel-conexao-acoes">
                  <button
                    type="button"
                    className="btn-modal secundario"
                    onClick={() => onIrParaEquipamento?.(conexao.equipamentoId, conexao.portaId)}
                  >
                    Ir para o switch {conexao.nomeSwitch}
                  </button>
                  <button
                    type="button"
                    className="btn-modal secundario"
                    onClick={() => {
                      setEtapa('lista')
                      setDestinoEscolhido(null)
                    }}
                  >
                    Trocar destino
                  </button>
                  <button
                    type="button"
                    className="btn-modal secundario perigo"
                    onClick={() => setConfirmarDesconectar(true)}
                  >
                    Desconectar
                  </button>
                </div>
              </div>
            )}

            {etapa === 'lista' && (
              <div className="painel-lista-destinos">
                <div className="painel-busca">
                  <SearchIcon size={16} />
                  <input
                    type="search"
                    value={busca}
                    placeholder="Buscar switch por nome, modelo ou rack"
                    onChange={(event) => setBusca(event.target.value)}
                    aria-label="Buscar switch"
                  />
                </div>
                {destinosFiltrados.length === 0 ? (
                  <div className="painel-vazio-destinos">
                    <p>Nenhum outro switch cadastrado ainda.</p>
                    <button type="button" className="btn-modal primario" onClick={() => onAdicionarSwitch?.()}>
                      Adicionar switch
                    </button>
                  </div>
                ) : (
                  destinosFiltrados.map((destino) => (
                    <div className="painel-destino-grupo" key={destino.equipamento.id}>
                      <button
                        type="button"
                        className="painel-destino-cabecalho"
                        disabled={!temSlotLivre(destino)}
                        onClick={() =>
                          setExpandido(
                            expandido === destino.equipamento.id ? null : destino.equipamento.id
                          )
                        }
                      >
                        <SwitchIcon size={18} />
                        <span>
                          <strong>{destino.equipamento.nome}</strong>
                          <small>
                            {destino.rack?.nome || 'Sem rack'} · {destino.posicaoU}U ·{' '}
                            {destino.opcoes.filter(({ porta: p }) => !p.conexaoSwitch).length}{' '}
                            slot(s) livre(s)
                          </small>
                        </span>
                      </button>
                      {!temSlotLivre(destino) && (
                        <span className="painel-nota">Sem slots SFP livres</span>
                      )}
                      {expandido === destino.equipamento.id && (
                        <div className="painel-destino-opcoes">
                          {destino.opcoes.map(({ porta: alvo, tipo }) => (
                            <button
                              key={alvo.id}
                              type="button"
                              className="painel-destino-opcao"
                              disabled={Boolean(alvo.conexaoSwitch)}
                              onClick={() => {
                                setDestinoEscolhido({
                                  equipamento: destino.equipamento,
                                  porta: alvo,
                                  tipo,
                                })
                                setEtapa('confirmar')
                              }}
                            >
                              {tipo === 'slot' ? <SfpIcon size={16} /> : <PlugIcon size={16} />}
                              <span>
                                {tipo === 'slot'
                                  ? `Slot SFP ${alvo.numero}`
                                  : `Porta ${alvo.numero}`}
                                {alvo.conexaoSwitch
                                  ? ` · ocupado por ${alvo.conexaoSwitch.nomeSwitch} · slot ${alvo.conexaoSwitch.numeroSlot}`
                                  : ''}
                              </span>
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  ))
                )}
                <button
                  type="button"
                  className="btn-modal secundario"
                  onClick={() => {
                    setEtapa('detalhes')
                    setDestinoEscolhido(null)
                  }}
                >
                  Voltar
                </button>
              </div>
            )}

            {etapa === 'confirmar' && destinoEscolhido && (
              <div className="painel-confirmar">
                <p>
                  Conectar Slot SFP {porta.numero} de {equipamento.nome} ↔{' '}
                  {destinoEscolhido.tipo === 'slot'
                    ? `Slot SFP ${destinoEscolhido.porta.numero}`
                    : `Porta ${destinoEscolhido.porta.numero}`}{' '}
                  de {destinoEscolhido.equipamento.nome}
                </p>
                <div className="painel-confirmar-acoes">
                  <button type="button" className="btn-modal primario" onClick={aoConectar}>
                    Conectar
                  </button>
                  <button
                    type="button"
                    className="btn-modal secundario"
                    onClick={() => setEtapa('lista')}
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="painel-secao">
            <h4>Função e observações</h4>
            <CampoInput
              chave={`slot-${porta.id}-funcao`}
              label="Função do slot (opcional)"
              placeholder="ex.: Tronco para o rack 2"
              valor={form.funcao}
              aoAlterar={(valor) => atualizar('funcao', valor)}
            />
            <CampoTextarea
              chave={`slot-${porta.id}-obs`}
              label="Observações"
              linhas={2}
              valor={form.observacao}
              aoAlterar={(valor) => atualizar('observacao', valor)}
            />
          </section>

          <section className="painel-secao">
            <h4>Último teste</h4>
            <div className="painel-ultimo-teste">
              <span className={form.ultimoTeste === 'SEM_TESTE' ? 'teste-sem' : `teste-${form.ultimoTeste}`}>
                {form.ultimoTeste === 'SEM_TESTE'
                  ? 'Sem teste'
                  : form.ultimoTeste === 'PASS'
                    ? 'PASS'
                    : 'FAIL'}
              </span>
              <button
                type="button"
                className="btn-modal secundario"
                onClick={() => onRegistrarTeste?.(porta)}
              >
                Registrar teste
              </button>
            </div>
          </section>

          <footer className="painel-rodape">
            <button type="submit" className="btn-modal primario">
              Salvar
            </button>
            <button type="button" className="btn-modal secundario" onClick={pedirFechar}>
              Cancelar
            </button>
          </footer>
        </form>
      </aside>

      {confirmarFechar && (
        <ConfirmDialog
          titulo="Descartar alterações?"
          texto="Há alterações não salvas neste slot. Fechar o painel vai perdê-las."
          confirmarLabel="Descartar e fechar"
          cancelarLabel="Continuar editando"
          onConfirmar={() => {
            setConfirmarFechar(false)
            onFechar()
          }}
          onCancelar={() => setConfirmarFechar(false)}
        />
      )}

      {confirmarDesconectar && (
        <ConfirmDialog
          titulo="Desconectar slot SFP?"
          texto={`A conexão entre este slot e ${conexao?.nomeSwitch} será removida nos dois lados.`}
          confirmarLabel="Desconectar"
          cancelarLabel="Cancelar"
          perigo
          onConfirmar={() => {
            setConfirmarDesconectar(false)
            onDesconectar?.()
          }}
          onCancelar={() => setConfirmarDesconectar(false)}
        />
      )}
    </div>
  )
}
