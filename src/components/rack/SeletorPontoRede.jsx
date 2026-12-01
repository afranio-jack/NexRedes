// Seletor de pontos de rede estruturados (pontos_rede) para uma porta RJ45.
// A lista e o estado de uso vêm da API (JOIN no banco), não do cache local.
// O mesmo ponto ocupa um lado do patch panel E um lado do switch (a cadeia do
// ponto de rede); por isso o conflito é avaliado só no lado da porta editada.
// Pontos ocupados continuam visíveis (com o uso indicado) e desabilitados.

import { useEffect, useMemo, useState } from 'react'
import { SearchIcon, NetworkIcon, PlusIcon } from '../icons'
import { CampoSelect } from '../sala/Campo'
import { api } from '../../utils/api'
import { aguardarGravacoes } from '../../utils/neon-store'

// Busca sem diferenciar maiúsculas/minúsculas nem acentos.
function normalizar(valor) {
  return String(valor ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

// Ex.: "em uso: Patch Panel X, porta 5".
function descreverUso(uso) {
  if (!uso) return ''
  const equipamento =
    uso.equipamentoNome || (uso.tipoPorta === 'patch' ? 'Patch Panel' : 'Switch')
  if (uso.numero === null || uso.numero === undefined) {
    return uso.descricao || `em uso: ${equipamento}`
  }
  const lado = uso.lado ? ` (${uso.lado})` : ''
  return `em uso: ${equipamento}, porta ${uso.numero}${lado}`
}

export default function SeletorPontoRede({
  sala,
  porta,
  valor,
  aoAlterar,
  onCriarPonto,
  onVerPonto,
  versao = 0,
  tipoEquipamento,
}) {
  const [busca, setBusca] = useState('')
  const [pontosDoBanco, setPontosDoBanco] = useState(null)
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [trocando, setTrocando] = useState(false)

  const tipoPortaAtual =
    tipoEquipamento === 'switch'
      ? 'switch'
      : tipoEquipamento === 'patch_panel' || porta?.lado
        ? 'patch'
        : 'switch'

  // Recarrega ao abrir a barra lateral e depois de conflitos de concorrência.
  // Espera as gravações pendentes para não ler uma lista desatualizada logo
  // após criar/editar um ponto.
  useEffect(() => {
    let ativo = true
    async function carregar() {
      setCarregando(true)
      try {
        await aguardarGravacoes()
        const lista = await api('/pontos')
        if (ativo) {
          setPontosDoBanco(Array.isArray(lista) ? lista : [])
          setErro('')
        }
      } catch (falha) {
        if (ativo) setErro(falha?.message ?? 'Não foi possível carregar os pontos')
      } finally {
        if (ativo) setCarregando(false)
      }
    }
    carregar()
    return () => {
      ativo = false
    }
  }, [porta?.id, versao])

  // A API é a fonte da lista completa (todas as salas do usuário); o cache
  // local entra como complemento para um ponto recém-criado ainda em fila.
  const pontos = useMemo(() => {
    const mapa = new Map()
    for (const ponto of sala?.pontos || []) mapa.set(ponto.id, { ...ponto })
    for (const ponto of pontosDoBanco || []) {
      mapa.set(ponto.id, { ...(mapa.get(ponto.id) || {}), ...ponto })
    }
    return [...mapa.values()]
  }, [pontosDoBanco, sala])

  // Ocupação derivada da sala local, usada quando a API não devolve os dois
  // lados da cadeia (ou para pontos que ainda estão só no cache).
  const ocupacaoLocal = useMemo(() => {
    const mapa = new Map()
    for (const rack of sala?.racks || []) {
      for (const equipamento of rack.equipamentos || []) {
        const tipo = equipamento.tipo === 'switch' ? 'switch' : 'patch'
        for (const portaLigada of equipamento.portas || []) {
          const pontoId = portaLigada.pontoRede?.pontoId
          if (!pontoId) continue
          const usos = mapa.get(pontoId) || {}
          if (!usos[tipo]) {
            usos[tipo] = {
              tipoPorta: tipo,
              portaId: portaLigada.id,
              equipamentoId: equipamento.id,
              equipamentoNome: equipamento.nome,
              numero: portaLigada.numero,
              lado: portaLigada.lado || null,
            }
          }
          mapa.set(pontoId, usos)
        }
      }
    }
    return mapa
  }, [sala])

  function usoDoPonto(ponto, lado) {
    const daApi =
      ponto?.portasVinculadas?.[lado] ||
      (ponto?.portaVinculada?.tipoPorta === lado ? ponto.portaVinculada : null)
    return daApi || ocupacaoLocal.get(ponto?.id)?.[lado] || null
  }

  // Conflito só existe se o ponto já ocupa OUTRA porta do MESMO lado. Estar no
  // verso do patch panel não impede vinculá-lo a uma porta de switch.
  function conflitoDoPonto(ponto) {
    const uso = usoDoPonto(ponto, tipoPortaAtual)
    if (uso && String(uso.portaId) !== String(porta?.id)) {
      return descreverUso(uso)
    }
    return null
  }

  function outroLadoDoPonto(ponto) {
    const outroLado = tipoPortaAtual === 'switch' ? 'patch' : 'switch'
    const uso = usoDoPonto(ponto, outroLado)
    if (uso && String(uso.portaId) !== String(porta?.id)) {
      return `também em: ${descreverUso(uso).replace(/^em uso: /, '')}`
    }
    return null
  }

  function nomeSalaDoPonto(ponto) {
    if (ponto.salaNome) return ponto.salaNome
    if (ponto.sala?.nome) return ponto.sala.nome
    if (sala && ponto.salaId === sala.id) return sala.nome
    return ''
  }

  // Índice de busca: identificação/código, local, etiqueta, categoria, sala,
  // observações e os dois lados do vínculo (patch panel/switch e porta).
  const indices = useMemo(() => {
    const mapa = new Map()
    for (const ponto of pontos) {
      const usos = [
        usoDoPonto(ponto, 'switch'),
        usoDoPonto(ponto, 'patch'),
      ].filter(Boolean)
      const campos = [
        ponto.identificacao,
        ponto.local,
        ponto.etiqueta,
        ponto.categoriaCabo,
        ponto.observacoes,
        ponto.salaNome,
        ponto.sala?.nome,
        ponto.patchPanelNome,
        ponto.switchNome,
        ponto.portaPatchPanel,
        ponto.portaSwitch,
        ...usos.flatMap((uso) => [
          uso.equipamentoNome,
          uso.numero,
          uso.lado,
          uso.descricao,
        ]),
      ]
      mapa.set(ponto.id, normalizar(campos.filter(Boolean).join(' ')))
    }
    return mapa
    // usoDoPonto lê pontos/ocupacaoLocal, ambos presentes nas dependências.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pontos, ocupacaoLocal])

  const filtrados = useMemo(() => {
    const termo = normalizar(busca)
    if (!termo) return pontos
    return pontos.filter((ponto) => indices.get(ponto.id)?.includes(termo))
  }, [pontos, busca, indices])

  const selecionado =
    pontos.find((ponto) => ponto.id === valor) ||
    (valor && porta?.pontoRede?.pontoId === valor
      ? {
          id: valor,
          identificacao: porta.pontoRede.identificacao || '',
          local: porta.pontoRede.local || '',
        }
      : null)
  const conflitoSelecionado = selecionado ? conflitoDoPonto(selecionado) : null
  const todosOcupados =
    filtrados.length > 0 &&
    filtrados.every((ponto) => Boolean(conflitoDoPonto(ponto)))

  function escolher(id) {
    const ponto = id ? pontos.find((item) => item.id === id) : null
    // Passa o ponto completo para o painel salvar identificação/local junto.
    aoAlterar(ponto || null)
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
              {conflitoSelecionado ? ` · ${conflitoSelecionado}` : ''}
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

          {carregando && (
            <p className="seletor-ponto-carregando">
              Carregando pontos de rede...
            </p>
          )}

          <CampoSelect
            chave={`ponto-${porta.id}`}
            label="Ponto de rede"
            valor={valor || ''}
            opcoes={[
              { valor: '', label: 'Sem ponto vinculado' },
              ...filtrados.map((ponto) => {
                const conflito = conflitoDoPonto(ponto)
                const outroLado = conflito ? '' : outroLadoDoPonto(ponto)
                const salaNome = nomeSalaDoPonto(ponto)
                return {
                  valor: ponto.id,
                  label: `${ponto.identificacao}${
                    ponto.local ? ` · ${ponto.local}` : ''
                  }${salaNome ? ` — ${salaNome}` : ''}${
                    conflito ? ` — ${conflito}` : outroLado ? ` — ${outroLado}` : ''
                  }`,
                  desabilitada: Boolean(conflito),
                }
              }),
            ]}
            aoAlterar={escolher}
          />

          {!carregando && todosOcupados && (
            <div className="seletor-ponto-vazio">
              <p>
                Todos os pontos encontrados já estão vinculados a outra porta
                deste mesmo lado. Remova o vínculo na outra porta ou crie um
                novo ponto.
              </p>
              {onCriarPonto && (
                <button
                  type="button"
                  className="btn-modal primario"
                  onClick={() => onCriarPonto()}
                >
                  <PlusIcon size={14} /> Criar ponto de rede
                </button>
              )}
            </div>
          )}

          {!carregando && pontos.length === 0 && (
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

          {!carregando &&
            pontos.length > 0 &&
            filtrados.length === 0 && (
              <div className="seletor-ponto-vazio">
                <p>Nenhum ponto de rede encontrado.</p>
                <button
                  type="button"
                  className="btn-modal secundario"
                  onClick={() => setBusca('')}
                >
                  Limpar busca
                </button>
              </div>
            )}
        </>
      )}
    </div>
  )
}
