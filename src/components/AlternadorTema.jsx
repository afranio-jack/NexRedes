import { useEffect, useState } from 'react'
import { MoonIcon, SunIcon } from './icons'
import { alternarTema, inscreverTema, temaAtivo } from '../utils/tema'
import './AlternadorTema.css'

export default function AlternadorTema({ className = '' }) {
  const [escuro, setEscuro] = useState(() => temaAtivo() === 'escuro')

  useEffect(
    () => inscreverTema(() => setEscuro(temaAtivo() === 'escuro')),
    []
  )

  return (
    <button
      type="button"
      className={`tema-toggle${className ? ` ${className}` : ''}${
        escuro ? ' escuro' : ''
      }`}
      onClick={alternarTema}
      aria-label="Alternar tema"
      aria-pressed={escuro}
      title={escuro ? 'Ativar tema claro' : 'Ativar tema escuro'}
    >
      {escuro ? <SunIcon size={18} /> : <MoonIcon size={18} />}
    </button>
  )
}
