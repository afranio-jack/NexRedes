// Seletor de pontos de rede estruturados (pontos_rede) para uma porta RJ45.
// A lista e o estado de uso vêm da API (JOIN no banco), não do cache local.
// Um ponto só pode estar ligado a uma porta: os ocupados aparecem
// desabilitados com o nome de quem os ocupa.

import { useEffect, useMemo, useState } from 'react'
import { SearchIcon, NetworkIcon, PlusIcon } from '../icons'
import { CampoSelect } from '../sala/Campo'
import { api } from '../../utils/api'

export default function SeletorPontoRede({
  sala,
  porta,
  valor,
  aoAlterar,
  onCriarPonto,
  onVerPonto,
  versao = 0,
}) {
  const [busca, setBusca] = useState('')
  const [pontosDoBanco, setPontosDoBanco] = useState(null)
  const [erro, setErro] = useState('')
  const [trocando, setTrocando] = useState(false)

  // Recarrega ao abrir a barra lateral e depois de conflitos de concorrência.
  useEffect(() => {
    let ativo = true
    async function carregar() {
      try {
        const lista = await api('/pontos')
        if (ativo) setPontosDoBanco(Array.isArray(lista) ? lista : [])
      } catch (falha) {
        if (ativo) setErro(falha?.message ?? 'Não foi possível carregar os pontos')
      }
    }
    carregar()
    return () => {
      ativo = false
    }
  }, [porta?.id, versao])

  const pontos = pontosDoBanco ?? sala?.pontos ?? []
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
  // Um ponto em uso nesta mesma porta não é conflito (é o vínculo atual).
  const uso = (ponto) =>
    ponto.portaVinculada &&
    ponto.portaVinculada.portaId !== porta.id
      ? ponto.portaVinculada.descricao
      : null
  const ocupante = selecionado ? uso(selecionado) : null

  function escolher(id) {
    aoAlterar(id || null)
    setTrocando(false)
    setErro('')
  }

  return (
    <div className="seletor-ponto">
      {erro && <p className="seletor-ponto-erro">{erro}</p>}

      {selecionado && !trocando ? (
        <div className="seletor-ponto-cartao">
          <NetworkIcon size={20} />
          <div>
            <strong>
              {selecionado.identificacao}
              {selecionado.local ? ` · ${selecionado.local}` : ''}
            </strong>
            <span>
              {selecionado.categoriaCabo || 'Sem categoria'}
              {ocupante ? ` · ${ocupante}` : ''}
            </span>
          </div>
          <div className="seletor-ponto-acoes">
            <button
              type="button"
              className="btn-modal secundario"
              onClick={() => setTrocando(true)}
            >
              Trocar ponto
            </button>
            <button
              type="button"
              className="btn-modal secundario"
              onClick={() => escolher(null)}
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
                const emUso = uso(ponto)
                return {
                  valor: ponto.id,
                  label: `${ponto.identificacao}${
                    ponto.local ? ` · ${ponto.local}` : ''
                  }${emUso ? ` — ${emUso}` : ''}`,
                  desabilitada: Boolean(emUso),
                }
              }),
            ]}
            aoAlterar={escolher}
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
