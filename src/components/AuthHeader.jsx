import AlternadorTema from './AlternadorTema'
import Logo from './Logo'

// Header compartilhado por login, cadastro, recuperação, loading e 404.
export default function AuthHeader() {
  return (
    <header className="app-header">
      <Logo />
      <AlternadorTema className="app-header-tema" />
    </header>
  )
}
