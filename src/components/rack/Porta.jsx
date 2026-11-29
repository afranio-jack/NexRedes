// Porta visual: quadradinho colorido pelo estado calculado, com número
// dentro, mini ícone de estado (cor + ícone, nunca só cor) e tooltip.
// `espelhada` destaca a porta de mesmo número na outra faixa (frente/verso
// do patch panel são a mesma porta física); `aoEspelhar`/`aoDesespelhar`
// avisam a página para espelhar o destaque no hover/foco.

import { useRef, useState } from 'react'
import { SfpIcon } from '../icons'

export default function Porta({
  porta,
  numero,
  estadoInfo,
  selecionada,
  apagada,
  espelhada = false,
  tabIndex,
  linhasTooltip,
  aoClicar,
  aoFocar,
  aoTeclar,
  aoEspelhar,
  aoDesespelhar,
}) {
  const refBotao = useRef(null)
  const [posicao, setPosicao] = useState(null)

  function abrirTooltip() {
    const alvo = refBotao.current
    if (!alvo) return
    const rect = alvo.getBoundingClientRect()
    const left = Math.min(
      Math.max(rect.left + rect.width / 2, 150),
      window.innerWidth - 150
    )
    // Perto do topo da janela mostra abaixo da porta, para não cortar
    const abaixo = rect.top < 130
    setPosicao({
      top: abaixo ? rect.bottom + 8 : rect.top - 8,
      left,
      abaixo,
    })
    aoFocar?.(porta)
    aoEspelhar?.(porta)
  }

  function fecharTooltip() {
    setPosicao(null)
    aoDesespelhar?.(porta)
  }

  const linhas =
    linhasTooltip ||
    [
      `${porta.sfp ? `Slot SFP ${numero}` : `Porta ${numero}`}${
        porta.lado ? ` — ${porta.lado}` : ''
      }`,
      porta.nome || null,
      estadoInfo.descricao,
    ].filter(Boolean)

  return (
    <span className="porta-wrap">
      <button
        ref={refBotao}
        type="button"
        className={`porta-visual porta-${estadoInfo.id}${
          selecionada ? ' selecionada' : ''
        }${apagada ? ' apagada' : ''}${espelhada ? ' espelhada' : ''}${
          porta.sfp ? ' porta-sfp' : ''
        }`}
        style={{ background: estadoInfo.cor, borderColor: estadoInfo.borda }}
        onClick={() => aoClicar?.(porta)}
        onMouseEnter={abrirTooltip}
        onMouseLeave={fecharTooltip}
        onFocus={abrirTooltip}
        onBlur={fecharTooltip}
        onKeyDown={(event) => aoTeclar?.(porta, event)}
        tabIndex={tabIndex}
        aria-label={linhas.join(' · ')}
        aria-pressed={selecionada || undefined}
      >
        <span className="porta-numero" aria-hidden="true">
          {porta.sfp ? (
            <>
              <SfpIcon size={13} /> SFP {numero}
            </>
          ) : (
            numero
          )}
        </span>
        <span
          className="porta-estado-icone"
          style={{
            background: estadoInfo.cor,
            borderColor:
              estadoInfo.id === 'livre' ? 'var(--border)' : 'var(--on-primary)',
            color: estadoInfo.iconeFundo,
          }}
          aria-hidden="true"
        >
          <estadoInfo.Icone size={9} />
        </span>
      </button>

      {posicao && (
        <span
          className={`porta-tooltip${posicao.abaixo ? ' abaixo' : ''}`}
          role="tooltip"
          style={{ top: posicao.top, left: posicao.left }}
        >
          {linhas.map((linha, index) => (
            <span key={index} className="porta-tooltip-linha">
              {linha}
            </span>
          ))}
        </span>
      )}
    </span>
  )
}
