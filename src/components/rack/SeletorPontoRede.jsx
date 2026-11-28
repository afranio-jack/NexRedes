// Seletor de pontos de rede estruturados (pontos_rede) para uma porta RJ45.
// Um ponto só pode estar ligado a uma porta: os já ocupados aparecem
// desabilitados com o nome de quem os ocupa.

import { useMemo, useState } from 'react'
import { SearchIcon, NetworkIcon, PlusIcon } from '../icons'
import { CampoSelect } from '../sala/Campo'
import { rotuloPortaCurto } from './opcoes'

function todasAsPortas(sala) {
  const lista = []
  for (const rack of sala.racks || []) {
    for (const equipamento of rack.equipamentos || []) {
      for (const porta of equipamento.portas || []) {
        lista.push({ equipamento, porta })
      }
    }
  }
  return lista
}

function ocupadoPor(sala, pontoId, portaAtualId) {
  for (const { equipamento, porta } of todasAsPortas(sala)) {
    if (porta.id === portaAtualId) continue
    if (porta.pontoRede?.pontoId === pontoId) {
      return `${equipamento.nome} · ${
        porta.sfp ? `Slot SFP ${porta.numero}` : rotuloPortaCurto(porta)
      }`
    }
  }
  return null
}

export default function SeletorPontoRede({
  sala,
  porta,
  valor,
  aoAlterar,
  onCriarPonto,
  onVerPonto,
}) {
  const [busca, setBusca] = useState('')
  const pontos = sala.pontos || []
  const filtrados = useMemo(() => {
    const termo = busca.trim().toLowerCase()
    if (!termo) return pontos
    return pontos.filter((ponto) =>
      `${ponto.identificacao} ${ponto.local || ''}`
        .toLowerCase()
        .includes(termo)
    )
  }, [pontos, busca])

  const selecionado = pontos.find((ponto) => ponto.id === valor) || null
  const ocupante = selecionado
    ? ocupadoPor(sala, selecionado.id, porta.id)
    : null

  return (
    <div className="seletor-ponto">
      {selecionado ? (
        <div className="seletor-ponto-cartao">
          <NetworkIcon size={20} />
          <div>
            <strong>
              {selecionado.identificacao}
              {selecionado.local ? ` · ${selecionado.local}` : ''}
            </strong>
            <span>
              {selecionado.categoriaCabo || 'Sem categoria'}
              {ocupante ? ` · em uso em ${ocupante}` : ''}
            </span>
          </div>
          <div className="seletor-ponto-acoes">
            <button
              type="button"
              className="btn-modal secundario"
              onClick={() => aoAlterar(null)}
            >
              Trocar ponto
            </button>
            <button
              type="button"
              className="btn-modal secundario"
              onClick={() => aoAlterar(null)}
            >
              Remover vínculo
            </button>
            <button
              type="button"
              className="btn-modal secundario"
              onClick={() => onVerPonto?.(selecionado.id)}
            >
              Ver em Pontos
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="seletor-ponto-busca">
            <SearchIcon size={15} />
            <input
              type="search"
              value={busca}
              placeholder="Buscar ponto (ex.: PR-03-07)"
              onChange={(event) => setBusca(event.target.value)}
              aria-label="Buscar ponto de rede"
            />
          </div>
          <CampoSelect
            chave={`ponto-${porta.id}`}
            label="Ponto de rede"
            valor={valor || ''}
            opcoes={[
              { valor: '', label: 'Sem ponto vinculado' },
              ...filtrados.map((ponto) => {
                const uso = ocupadoPor(sala, ponto.id, porta.id)
                return {
                  valor: ponto.id,
                  label: `${ponto.identificacao}${
                    ponto.local ? ` · ${ponto.local}` : ''
                  }${uso ? ` (em uso em ${uso})` : ''}`,
                  desabilitada: Boolean(uso),
                }
              }),
            ]}
            aoAlterar={(novo) => aoAlterar(novo || null)}
          />
          {pontos.length === 0 && (
            <div className="seletor-ponto-vazio">
              <p>Nenhum ponto de rede cadastrado ainda.</p>
              <button
                type="button"
                className="btn-modal primario"
                onClick={() => onCriarPonto?.()}
              >
                <PlusIcon size={14} /> Criar um ponto de rede
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
