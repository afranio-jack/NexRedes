// Modal "Adicionar switch / Adicionar patch panel" e edição de equipamentos.
// Valida posição em U (dentro da altura do rack e não ocupada), quantidade
// de portas e IP de gerência (IPv4).

import { useEffect, useRef, useState } from 'react'
import { XIcon, SwitchIcon, PatchPanelIcon, ZapIcon } from '../icons'
import { CampoInput, CampoSelect, CampoTextarea } from '../sala/Campo'
import ConfirmDialog from '../sala/ConfirmDialog'
import {
  PORTAS_SWITCH,
  PORTAS_PATCH_PANEL,
  opcoesQuantidadeSlotsSfp,
  CATEGORIAS_CABO,
} from './opcoes'
import {
  portasRemovidasAoRedimensionar,
  posicoesOcupadasNoRack,
  resumoPerdasReducao,
  validarEquipamento,
} from '../../utils/racks'
import { novoId } from '../../utils/ids'
import '../sala/SalaModal.css'
import './rack.css'

// Presets de portas; devolve 'custom' quando a quantidade atual não é preset
function presetDePortas(quantidade, presets) {
  const valor = String(quantidade)
  return presets.some((p) => p.valor === valor) ? valor : 'custom'
}

function estadoInicial(tipo, equipamento, rack) {
  const presets = tipo === 'switch' ? PORTAS_SWITCH : PORTAS_PATCH_PANEL
  if (!equipamento) {
    // Primeira posição livre do rack como sugestão
    const ocupadas = posicoesOcupadasNoRack(rack)
    let sugerida = 1
    while (ocupadas.has(sugerida) && sugerida <= rack.alturaU) sugerida++
    return {
      nome: '',
      modelo: '',
      presetPortas: presets[1].valor, // 16 para switch, 24 para patch panel
      quantidadePortas: '',
      quantidadeSlotsSfp: '2',
      posicaoU: String(Math.min(sugerida, rack.alturaU)),
      ipGerencia: '',
      categoriaCaboPadrao: CATEGORIAS_CABO[1] || 'Cat6',
      observacoes: '',
    }
  }
  return {
    nome: equipamento.nome || '',
    modelo: equipamento.modelo || '',
    presetPortas: presetDePortas(equipamento.quantidadePortas, presets),
    quantidadePortas: String(equipamento.quantidadePortas || ''),
    // Nome antigo (quantidadeUplink) ainda pode existir em equipamentos salvos.
    quantidadeSlotsSfp: String(
      equipamento.quantidadeSlotsSfp ?? equipamento.quantidadeUplink ?? 0
    ),
    posicaoU: String(equipamento.posicaoU || ''),
    ipGerencia: equipamento.ipGerencia || '',
    categoriaCaboPadrao: equipamento.categoriaCaboPadrao || 'Cat6',
    observacoes: equipamento.observacoes || '',
  }
}

export default function EquipamentoModal({
  tipo,
  equipamento,
  rack,
  sala,
  onFechar,
  onSalvar,
}) {
  const editando = Boolean(equipamento)
  const eSwitch = tipo === 'switch'
  const IconeTitulo = eSwitch ? SwitchIcon : PatchPanelIcon
  const presets = eSwitch ? PORTAS_SWITCH : PORTAS_PATCH_PANEL

  const [form, setForm] = useState(() => estadoInicial(tipo, equipamento, rack))
  const [erros, setErros] = useState({})
  const [sujo, setSujo] = useState(false)
  const [confirmarDescarte, setConfirmarDescarte] = useState(false)
  const [reducao, setReducao] = useState(null) // { dados, perdas }
  // Id fixo do novo equipamento: reutilizado em retentativas, para que um
  // clique duplo ou uma nova tentativa nunca criem dois registros.
  const [idNovo] = useState(() => novoId())
  const [salvando, setSalvando] = useState(false)
  const salvandoRef = useRef(false)

  async function enviar(dados) {
    if (salvandoRef.current) return
    salvandoRef.current = true
    setSalvando(true)
    try {
      const resultado = await onSalvar(dados)
      // Em caso de falha o pai mantém o modal aberto e mostra o erro real.
      if (resultado?.ok === false) return
    } finally {
      salvandoRef.current = false
      setSalvando(false)
    }
  }

  function atualizar(chave, valor) {
    setSujo(true)
    setForm((atual) => ({ ...atual, [chave]: valor }))
    setErros((atual) => (atual[chave] ? { ...atual, [chave]: undefined } : atual))
  }

  function pedirParaFechar() {
    if (salvandoRef.current) return
    if (sujo) setConfirmarDescarte(true)
    else onFechar()
  }

  useEffect(() => {
    document.getElementById('campo-nome')?.focus()
    const scrollAnterior = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function aoTeclar(event) {
      if (
        event.key === 'Escape' &&
        !confirmarDescarte &&
        !reducao &&
        !salvandoRef.current
      ) {
        event.preventDefault()
        pedirParaFechar()
      }
    }
    window.addEventListener('keydown', aoTeclar)
    return () => {
      document.body.style.overflow = scrollAnterior
      window.removeEventListener('keydown', aoTeclar)
    }
  })

  function aoSubmeter(event) {
    event.preventDefault()
    const dados = {
      // Na edição usa o id do próprio item; na criação, o id fixo do modal.
      id: equipamento?.id ?? idNovo,
      tipo,
      nome: form.nome,
      modelo: form.modelo,
      // Select devolve texto: converter para número antes de salvar/gerar.
      quantidadePortas: Number(
        form.presetPortas === 'custom'
          ? form.quantidadePortas
          : form.presetPortas
      ),
      quantidadeSlotsSfp: eSwitch ? Number(form.quantidadeSlotsSfp) : 0,
      posicaoU: Number(form.posicaoU),
      ipGerencia: form.ipGerencia,
      categoriaCaboPadrao: eSwitch ? '' : form.categoriaCaboPadrao,
      observacoes: form.observacoes,
    }
    const validacao = validarEquipamento(dados, rack, equipamento?.id)
    setErros(validacao)
    if (Object.keys(validacao).length > 0) return

    if (equipamento) {
      const removidas = portasRemovidasAoRedimensionar(equipamento, dados)
      const perdas = resumoPerdasReducao(
        removidas,
        equipamento.categoriaCaboPadrao || ''
      )
      if (perdas.comDados > 0) {
        setReducao({ dados, perdas })
        return
      }
    }
    enviar(dados)
  }

  const posicoesOcupadas = posicoesOcupadasNoRack(rack, equipamento?.id)

  return (
    <div
      className="modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) pedirParaFechar()
      }}
    >
      <div
        className="modal-sala rack-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-modal-equipamento"
      >
        <header className="modal-cabecalho">
          <div>
            <h2 id="titulo-modal-equipamento">
              {editando
                ? `Editar ${eSwitch ? 'switch' : 'patch panel'}`
                : `Adicionar ${eSwitch ? 'switch' : 'patch panel'}`}
            </h2>
            <p>
              {editando
                ? 'Revise as informações do equipamento.'
                : `O equipamento será posicionado no rack ${rack.nome}.`}
            </p>
          </div>
          <button
            type="button"
            className="btn-fechar"
            onClick={pedirParaFechar}
            aria-label="Fechar"
          >
            <XIcon size={20} />
          </button>
        </header>

        <form onSubmit={aoSubmeter} className="modal-corpo">
          <section className="modal-secao">
            <h3 className="secao-titulo">
              <IconeTitulo size={18} />
              Identificação
            </h3>
            <div className="secao-grade">
              <CampoInput
                chave="nome"
                label={eSwitch ? 'Nome do switch' : 'Nome do patch panel'}
                obrigatorio
                placeholder={eSwitch ? 'ex.: SW-01' : 'ex.: PP-A'}
                erro={erros.nome}
                valor={form.nome}
                aoAlterar={(valor) => atualizar('nome', valor)}
              />
              {eSwitch && (
                <CampoInput
                  chave="modelo"
                  label="Modelo (opcional)"
                  placeholder="ex.: USW-24-POE"
                  valor={form.modelo}
                  aoAlterar={(valor) => atualizar('modelo', valor)}
                />
              )}
              <CampoSelect
                chave="posicaoU"
                label="Posição no rack (U)"
                obrigatorio
                erro={erros.posicaoU}
                valor={form.posicaoU}
                opcoes={Array.from({ length: rack.alturaU }, (_, i) => ({
                  valor: String(i + 1),
                  label: `U${i + 1}`,
                  desabilitada: posicoesOcupadas.has(i + 1),
                }))}
                aoAlterar={(valor) => atualizar('posicaoU', valor)}
              />
              {!eSwitch && (
                <CampoInput
                  chave="modelo"
                  label="Modelo (opcional)"
                  placeholder="ex.: PP-CAT6-24"
                  valor={form.modelo}
                  aoAlterar={(valor) => atualizar('modelo', valor)}
                />
              )}
            </div>
          </section>

          <section className="modal-secao">
            <h3 className="secao-titulo">
              <ZapIcon size={18} />
              Portas
            </h3>
            <div className="secao-grade">
              <CampoSelect
                chave="presetPortas"
                label="Quantidade de portas"
                obrigatorio
                valor={form.presetPortas}
                opcoes={presets}
                aoAlterar={(valor) => atualizar('presetPortas', valor)}
              />
              {form.presetPortas === 'custom' && (
                <CampoInput
                  chave="quantidadePortas"
                  label="Quantidade personalizada"
                  obrigatorio
                  tipo="number"
                  min="1"
                  max="96"
                  step="1"
                  placeholder="ex.: 32"
                  erro={erros.quantidadePortas}
                  valor={form.quantidadePortas}
                  aoAlterar={(valor) => atualizar('quantidadePortas', valor)}
                />
              )}
              {eSwitch && (
                <CampoSelect
                  chave="quantidadeSlotsSfp"
                  label="Slots SFP"
                  valor={form.quantidadeSlotsSfp}
                  opcoes={opcoesQuantidadeSlotsSfp(form.quantidadeSlotsSfp)}
                  erro={erros.quantidadeSlotsSfp}
                  aoAlterar={(valor) => atualizar('quantidadeSlotsSfp', valor)}
                />
              )}
              {!eSwitch && (
                <CampoSelect
                  chave="categoriaCaboPadrao"
                  label="Categoria do cabo"
                  valor={form.categoriaCaboPadrao}
                  opcoes={CATEGORIAS_CABO}
                  aoAlterar={(valor) => atualizar('categoriaCaboPadrao', valor)}
                />
              )}
            </div>
          </section>

          {eSwitch && (
            <section className="modal-secao">
              <h3 className="secao-titulo">
                <IconeTitulo size={18} />
                Gerência
              </h3>
              <div className="secao-grade">
                <CampoInput
                  chave="ipGerencia"
                  label="IP de gerência (opcional)"
                  placeholder="ex.: 192.168.10.24"
                  erro={erros.ipGerencia}
                  valor={form.ipGerencia}
                  aoAlterar={(valor) => atualizar('ipGerencia', valor)}
                />
              </div>
            </section>
          )}

          <section className="modal-secao">
            <h3 className="secao-titulo">
              <IconeTitulo size={18} />
              Observações
            </h3>
            <div className="secao-grade">
              <CampoTextarea
                chave="observacoes"
                label="Observações (opcional)"
                placeholder="Informações extras sobre o equipamento"
                valor={form.observacoes}
                aoAlterar={(valor) => atualizar('observacoes', valor)}
                className="campo-linha-toda"
              />
            </div>
          </section>

          <footer className="modal-rodape">
            <button
              type="button"
              className="btn-modal secundario"
              onClick={pedirParaFechar}
              disabled={salvando}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="btn-modal primario"
              disabled={salvando}
            >
              {salvando
                ? 'Salvando…'
                : editando
                  ? 'Salvar alterações'
                  : eSwitch
                    ? 'Adicionar switch'
                    : 'Adicionar patch panel'}
            </button>
          </footer>
        </form>
      </div>

      {reducao && (
        <ConfirmDialog
          titulo="Reduzir portas e slots SFP?"
          texto={`Ao salvar, ${reducao.perdas.total} item(ns) serão removidos. ${reducao.perdas.comDados} contêm dados: ${reducao.perdas.vinculos} vínculo(s), ${reducao.perdas.modulos} módulo(s) SFP e ${reducao.perdas.pontos} ponto(s) de rede (${reducao.perdas.descricoes.join(', ')}). Esses dados serão perdidos; as demais portas mantêm seus ids e vínculos.`}
          confirmarLabel="Reduzir e salvar"
          cancelarLabel="Cancelar"
          perigo
          onConfirmar={() => {
            const dados = { ...reducao.dados, confirmarReducao: true }
            setReducao(null)
            enviar(dados)
          }}
          onCancelar={() => setReducao(null)}
        />
      )}

      {confirmarDescarte && (
        <ConfirmDialog
          titulo="Descartar alterações?"
          texto="Existem informações preenchidas que serão perdidas se você fechar agora."
          confirmarLabel="Descartar"
          cancelarLabel="Continuar editando"
          perigo
          onConfirmar={onFechar}
          onCancelar={() => setConfirmarDescarte(false)}
        />
      )}
    </div>
  )
}
