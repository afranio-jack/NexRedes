// Vista frontal do rack: régua de U's com os equipamentos empilhados
// na posição em U. Cada equipamento mostra uma amostra das portas coloridas,
// e um menu ⋮ à direita com as ações do equipamento.

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  SwitchIcon,
  PatchPanelIcon,
  MoreVerticalIcon,
  PencilIcon,
  TrashIcon,
} from '../icons'
import {
  calcularEstadoPorta,
  piorEstado,
  portasComuns,
  portaEmUso,
} from '../../utils/racks'
import { estadoPortaInfo } from './opcoes'

function AmostraPortas({ equipamento, falhas }) {
  const portas = portasComuns(equipamento).slice(0, 12)
  return (
    <span className="rack-u-equip-portas" aria-hidden="true">
      {portas.map((porta) => {
        const info = estadoPortaInfo(calcularEstadoPorta(porta, falhas))
        return (
          <span
            key={porta.id}
            className="rack-u-ponto"
            style={{ background: info.cor, borderColor: info.borda }}
          ></span>
        )
      })}
    </span>
  )
}

function usoPortas(equipamento) {
  let emUso = 0
  let total = 0
  for (const porta of equipamento.portas || []) {
    total++
    if (portaEmUso(porta)) emUso++
  }
  return { emUso, total }
}

function MenuEquipamento({ equipamento, onEditar, onExcluir }) {
  const [menuAberto, setMenuAberto] = useState(false)
  const [pos, setPos] = useState({ top: 0, right: 0 })
  const btnRef = useRef(null)

  function atualizarPos() {
    const r = btnRef.current?.getBoundingClientRect()
    if (!r) return
    setPos({ top: r.bottom + 6, right: window.innerWidth - r.right })
  }

  function abrirMenu(evento) {
    evento.stopPropagation()
    if (menuAberto) {
      setMenuAberto(false)
      return
    }
    atualizarPos()
    setMenuAberto(true)
  }

  useEffect(() => {
    if (!menuAberto) return
    function reposicionar() {
      atualizarPos()
    }
    window.addEventListener('resize', reposicionar)
    window.addEventListener('scroll', reposicionar, true)
    return () => {
      window.removeEventListener('resize', reposicionar)
      window.removeEventListener('scroll', reposicionar, true)
    }
  }, [menuAberto])

  function editar(evento) {
    evento.stopPropagation()
    setMenuAberto(false)
    onEditar(equipamento)
  }

  function excluir(evento) {
    evento.stopPropagation()
    setMenuAberto(false)
    onExcluir(equipamento)
  }

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        className="rack-u-equip-menu"
        aria-label={`Mais opções de ${equipamento.nome}`}
        aria-haspopup="menu"
        aria-expanded={menuAberto}
        title="Mais ações"
        onClick={abrirMenu}
      >
        <MoreVerticalIcon size={16} />
      </button>

      {menuAberto &&
        createPortal(
          <>
            <div
              className="menu-backdrop"
              onClick={(evento) => {
                evento.stopPropagation()
                setMenuAberto(false)
              }}
            ></div>
            <div
              className="room-menu-drop rack-u-menu-drop"
              role="menu"
              style={{ top: `${pos.top}px`, right: `${pos.right}px` }}
              onClick={(evento) => evento.stopPropagation()}
            >
              <button
                type="button"
                role="menuitem"
                className="menu-item"
                onClick={editar}
              >
                <PencilIcon size={15} />
                Editar
              </button>
              <button
                type="button"
                role="menuitem"
                className="menu-item danger"
                onClick={excluir}
              >
                <TrashIcon size={15} />
                Excluir
              </button>
            </div>
          </>,
          document.body
        )}
    </>
  )
}

export default function RackVista({
  rack,
  sala,
  onAbrirEquipamento,
  onEditarEquipamento,
  onExcluirEquipamento,
}) {
  const falhas = sala?.falhas || []
  const us = []
  for (let u = rack.alturaU; u >= 1; u--) us.push(u)

  return (
    <div className="rack-vista-wrap">
      <div
        className="rack-vista"
        role="list"
        aria-label={`Vista frontal do rack ${rack.nome}, ${rack.alturaU} U`}
      >
        {us.map((u) => {
          const equipamento = (rack.equipamentos || []).find(
            (eq) => Number(eq.posicaoU) === u
          )
          if (!equipamento) {
            return (
              <div className="rack-u" key={u}>
                <span className="rack-u-num">U{u}</span>
                <span
                  className="rack-u-slot"
                  role="listitem"
                  aria-label={`Posição U${u} vazia`}
                ></span>
              </div>
            )
          }
          const pior = piorEstado(equipamento.portas || [], falhas)
          const eSwitch = equipamento.tipo === 'switch'
          const IconeTipo = eSwitch ? SwitchIcon : PatchPanelIcon
          const { emUso, total } = usoPortas(equipamento)
          return (
            <div className="rack-u" key={u}>
              <span className="rack-u-num">U{u}</span>
              <div
                className="rack-u-equip"
                data-estado={pior}
                title={`${equipamento.nome} · ${emUso} / ${total} portas em uso`}
              >
                <button
                  type="button"
                  className="rack-u-equip-abrir"
                  onClick={() => onAbrirEquipamento(equipamento.id)}
                  aria-label={`Abrir ${equipamento.nome}, ${
                    eSwitch ? 'switch' : 'patch panel'
                  } na posição U${u}`}
                >
                  <span className="rack-u-equip-icone" aria-hidden="true">
                    <IconeTipo size={16} />
                  </span>
                  <span className="rack-u-equip-info">
                    <strong>{equipamento.nome}</strong>
                    <span>
                      {eSwitch ? 'Switch' : 'Patch panel'} ·{' '}
                      {equipamento.quantidadePortas} portas
                    </span>
                  </span>
                  <AmostraPortas equipamento={equipamento} falhas={falhas} />
                </button>
                <span className="rack-u-equip-acoes">
                  <MenuEquipamento
                    equipamento={equipamento}
                    onEditar={onEditarEquipamento}
                    onExcluir={onExcluirEquipamento}
                  />
                </span>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
