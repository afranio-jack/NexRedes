import { useEffect, useState } from 'react'
import Signup from './components/Signup'
import Login from './components/Login'
import ForgotPassword from './components/ForgotPassword'
import Success from './components/Success'
import Logo from './components/Logo'
import NaoEncontrada from './components/NaoEncontrada'
import Dashboard from './components/Dashboard'
import { rotaConhecida } from './utils/rotas'
import { iniciarSessao } from './utils/sessao'
import { encerrarSessaoRemota, restaurarSessao } from './utils/storage'

export default function App() {
  const [rotaInexistente, setRotaInexistente] = useState(
    () => !rotaConhecida(window.location.pathname)
  )
  const [view, setView] = useState('login')
  const [loggedUser, setLoggedUser] = useState(null)
  const [notice, setNotice] = useState('')
  const [restaurando, setRestaurando] = useState(true)

  useEffect(() => {
    let ativo = true
    // O cookie httpOnly sobrevive a F5: validamos a sessão no servidor e
    // hidratamos o cache antes de mostrar qualquer tela de dados.
    restaurarSessao()
      .then((user) => {
        if (!ativo) return
        setLoggedUser(user)
        setView('dashboard')
      })
      .catch(() => {
        if (!ativo) return
        setLoggedUser(null)
        setView('login')
      })
      .finally(() => {
        if (ativo) setRestaurando(false)
      })
    return () => {
      ativo = false
    }
  }, [])

  // A API avisa quando o cookie expirou ou foi revogado em outra aba. Nesse
  // caso a interface volta para "Entrar" sem esperar o próximo clique.
  useEffect(() => {
    function aoExpirarSessao() {
      setLoggedUser(null)
      setNotice('Sua sessão expirou. Entre novamente.')
      setView('login')
    }
    window.addEventListener('nexredes:sessao-expirada', aoExpirarSessao)
    return () =>
      window.removeEventListener('nexredes:sessao-expirada', aoExpirarSessao)
  }, [])

  async function handleLogout() {
    // Revoga o token no servidor e limpa o cache: outro usuário não enxerga
    // os dados deste ao entrar na mesma aba.
    await encerrarSessaoRemota()
    setLoggedUser(null)
    setNotice('')
    setView('login')
    // Ao encerrar a sessão, volta para a home (a rota da sessão não persiste)
    window.history.replaceState(null, '', '/')
  }

  function voltarDaRotaInexistente() {
    window.history.replaceState(null, '', '/')
    setRotaInexistente(false)
  }

  if (rotaInexistente) {
    return (
      <div className="app">
        <header className="app-header">
          <Logo />
        </header>
        <div className="app-inner">
          <NaoEncontrada onVoltar={voltarDaRotaInexistente} />
        </div>
      </div>
    )
  }

  if (restaurando) {
    return (
      <div className="app">
        <header className="app-header">
          <Logo />
        </header>
        <div className="app-inner">
          <p className="subtitle">Carregando seus dados do Neon…</p>
        </div>
      </div>
    )
  }

  if (view === 'dashboard' && loggedUser) {
    return (
      <Dashboard
        user={loggedUser}
        onLogout={handleLogout}
        onUsuarioAlterado={(usuarioAtualizado) => setLoggedUser(usuarioAtualizado)}
      />
    )
  }

  return (
    <div className="app">
      <header className="app-header">
        <Logo />
      </header>
      <div className="app-inner">
        {view === 'login' && (
          <Login
            notice={notice}
            onSuccess={(user) => {
              // Sessão validada no "servidor" local: a partir daqui a camada
              // de dados deriva SEMPRE o dono da sessão, nunca do front
              iniciarSessao(user.username)
              setLoggedUser(user)
              setView('success')
            }}
            onGoToSignup={() => {
              setNotice('')
              setView('signup')
            }}
            onGoToForgot={() => {
              setNotice('')
              setView('forgot')
            }}
          />
        )}
        {view === 'signup' && (
          <Signup
            onCreated={() => {
              setNotice('Conta criada com sucesso! Faça login.')
              setView('login')
            }}
            onGoToLogin={() => setView('login')}
          />
        )}
        {view === 'forgot' && (
          <ForgotPassword onBackToLogin={() => setView('login')} />
        )}
        {view === 'success' && loggedUser && (
          <Success
            user={loggedUser}
            onFinish={() => setView('dashboard')}
          />
        )}
      </div>
    </div>
  )
}
