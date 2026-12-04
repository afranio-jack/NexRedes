// Página do rack: trilha, cabeçalho e vista frontal em U.
// Adicionar/editar/excluir switch e patch panel.

import { useRef, useState } from 'react'
import { RackIcon, SwitchIcon, PatchPanelIcon, MapPinIcon } from '../icons'
import Trilha from './Trilha'
import RackVista from './RackVista'
import EquipamentoModal from './EquipamentoModal'
import ConfirmDialog from '../sala/ConfirmDialog'
import { corDaSala, aguardarUltimaGravacao } from '../../utils/salas'
import { aoExcluirEquipamento } from '../../utils/pontos'
import {
  resumoRack,
  criarEquipamento,
  editarEquipamento,
  excluirEquipamento,
  impactosExclusaoEquipamento,
} from '../../utils/racks'
import './rack.css'

export default function RackDetalhe({
  sala,
  rack,
  onVoltarProjetos,
  onVoltarSala,
  onAbrirEquipamento,
  onDadosAlterados,
  onMostrarToast,
}) {
  const [modal, setModal] = useState(null) // null | { tipo, equipamento }
  const [equipParaExcluir, setEquipParaExcluir] = useState(null)
  const salvandoRef = useRef(false)
  const equipamentos = rack.equipamentos || []
  const resumo = resumoRack(rack)

  async function salvarEquipamento(dados) {
    if (salvandoRef.current) return { ok: false }
    salvandoRef.current = true
    const editando = Boolean(modal?.equipamento)
    try {
      const salvo = editando
        ? editarEquipamento(sala.id, rack.id, modal.equipamento.id, dados)
        : criarEquipamento(sala.id, rack.id, dados)
      if (!salvo) {
        onMostrarToast(
          'Não foi possível salvar o equipamento. Verifique os dados e tente novamente.'
        )
        return { ok: false }
      }

      // O item é aplicado no cache na hora (leitura síncrona), mas o sucesso
      // só é confirmado depois que o servidor respondeu à gravação.
      const resultado = await aguardarUltimaGravacao()
      if (!resultado.ok) {
        const detalhe = String(resultado.erro?.message || '').trim()
        onMostrarToast(
          detalhe
            ? `Não foi possível salvar: ${detalhe}`
            : 'Não foi possível salvar o equipamento no servidor.'
        )
        // Relê do Neon para descartar o item otimista que não foi gravado.
        onDadosAlterados?.()
        return { ok: false }
      }

      onMostrarToast(
        editando
          ? 'Equipamento atualizado com sucesso'
          : dados.tipo === 'switch'
            ? 'Switch adicionado com sucesso'
            : 'Patch panel adicionado com sucesso'
      )
      onDadosAlterados?.()
      setModal(null)
      return { ok: true }
    } catch (erro) {
      onMostrarToast(
        `Não foi possível salvar: ${erro?.message || 'erro inesperado'}`
      )
      return { ok: false }
    } finally {
      salvandoRef.current = false
    }
  }

  function confirmarExclusao() {
    if (!equipParaExcluir) return
    excluirEquipamento(sala.id, rack.id, equipParaExcluir.id)
    // Zera os lados dos pontos estruturados que usavam este equipamento
    aoExcluirEquipamento(sala.id, equipParaExcluir.id)
    onDadosAlterados()
    onMostrarToast('Equipamento excluído')
    setEquipParaExcluir(null)
  }

  return (
    <div className="rack-pagina">
      <Trilha
        itens={[
          { label: 'Salas', onClick: onVoltarProjetos },
          { label: sala.nome, onClick: onVoltarSala },
          { label: rack.nome },
        ]}
      />

      <header
        className="rack-cabecalho"
        style={{ '--room-color': corDaSala(sala.cor) }}
      >
        <span className="rack-cabecalho-icone" aria-hidden="true">
          <RackIcon size={28} />
        </span>
        <div className="rack-cabecalho-titulos">
          <h2>{rack.nome}</h2>
          <p>
            {rack.localizacao ? (
              <>
                <MapPinIcon
                  size={13}
                  style={{ verticalAlign: '-2px' }}
                />{' '}
                {rack.localizacao} ·{' '}
              </>
            ) : null}
            {rack.alturaU} U · {resumo.switches}{' '}
            {resumo.switches === 1 ? 'switch' : 'switches'} ·{' '}
            {resumo.patchPanels}{' '}
            {resumo.patchPanels === 1 ? 'patch panel' : 'patch panels'} ·{' '}
            {resumo.emUso}/{resumo.total} portas em uso
          </p>
        </div>
        <div className="rack-toolbar-acoes">
          <button
            type="button"
            className="btn-equip"
            onClick={() => setModal({ tipo: 'switch', equipamento: null })}
          >
            <SwitchIcon size={16} />
            Adicionar switch
          </button>
          <button
            type="button"
            className="btn-equip"
            onClick={() => setModal({ tipo: 'patch_panel', equipamento: null })}
          >
            <PatchPanelIcon size={16} />
            Adicionar patch panel
          </button>
        </div>
      </header>

      <section className="rack-vista-bloco">
        <h2>
          <RackIcon size={18} />
          Vista frontal
        </h2>
        <RackVista
          rack={rack}
          sala={sala}
          onAbrirEquipamento={onAbrirEquipamento}
          onEditarEquipamento={(item) =>
            setModal({ tipo: item.tipo, equipamento: item })
          }
          onExcluirEquipamento={setEquipParaExcluir}
        />
      </section>

      {modal && (
        <EquipamentoModal
          tipo={modal.tipo}
          equipamento={modal.equipamento}
          rack={rack}
          sala={sala}
          onFechar={() => setModal(null)}
          onSalvar={salvarEquipamento}
        />
      )}

      {equipParaExcluir && (
        <ConfirmDialog
          titulo={
            equipParaExcluir.tipo === 'switch'
              ? 'Excluir switch'
              : 'Excluir patch panel'
          }
          texto={(() => {
            const { vinculos, falhas } = impactosExclusaoEquipamento(
              sala,
              equipParaExcluir
            )
            const pontosAfetados = (sala.pontos || []).filter(
              (ponto) =>
                ponto.patchPanelId === equipParaExcluir.id ||
                ponto.switchId === equipParaExcluir.id
            ).length
            const detalhes = []
            if (vinculos > 0)
              detalhes.push(
                `${vinculos} vínculo(s) de porta será(ão) desfeito(s) do outro lado`
              )
            if (falhas > 0)
              detalhes.push(
                `${falhas} falha(s) em andamento será(ão) removida(s) da sala`
              )
            if (pontosAfetados > 0)
              detalhes.push(
                `${pontosAfetados} ponto(s) de rede ficará(ão) sem este lado da cadeia`
              )
            const aviso =
              detalhes.length > 0 ? ` Atenção: ${detalhes.join(' e ')}.` : ''
            return `Tem certeza que deseja excluir “${equipParaExcluir.nome}”? Esta ação não pode ser desfeita.${aviso}`
          })()}
          confirmarLabel="Excluir"
          perigo
          onConfirmar={confirmarExclusao}
          onCancelar={() => setEquipParaExcluir(null)}
        />
      )}
    </div>
  )
}
