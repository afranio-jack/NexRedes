import { useEffect, useState } from 'react'
import Signup from './components/Signup'
import Login from './components/Login'
import ForgotPassword from './components/ForgotPassword'
import Success from './components/Success'
import Logo from './components/Logo'
import NaoEncontrada from './components/NaoEncontrada'
import Dashboard from './components/Dashboard'
import {
  rotaConhecida,
  rotaDeAcesso,
  caminhoDaRotaDeAcesso,
  substituirRota,
} from './utils/rotas'
import { iniciarSessao } from './utils/sessao'
import { encerrarSessaoRemota, restaurarSessao } from './utils/storage'

export default function App() {
  const [rotaInexistente, setRotaInexistente] = useState(
    () => !rotaConhecida(window.location.pathname)
  )
  const [view, setView] = useState(
    () => rotaDeAcesso(window.location.pathname) ?? 'login'
  )
  const [loggedUser, setLoggedUser] = useState(null)
  const [notice, setNotice] = useState('')
  const [restaurando, setRestaurando] = useState(true)
  // Rota interna aberta sem sessão: o login volta para ela ao terminar.
  const [destinoPosLogin, setDestinoPosLogin] = useState(null)

  useEffect(() => {
    let ativo = true
    // O cookie httpOnly sobrevive a F5: validamos a sessão no servidor e
    // hidratamos o cache antes de mostrar qualquer tela de dados.
    restaurarSessao()
      .then((user) => {
        if (!ativo) return
        setLoggedUser(user)
        // Já autenticado em "/entrar" ou "/criar-conta": vai para a home.
        if (rotaDeAcesso(window.location.pathname)) substituirRota('/')
        setDestinoPosLogin(null)
        setView('dashboard')
      })
      .catch(() => {
        if (!ativo) return
        setLoggedUser(null)
        const acesso = rotaDeAcesso(window.location.pathname)
        setView(acesso ?? 'login')
        if (!acesso) setDestinoPosLogin(window.location.pathname)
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
      const caminho = window.location.pathname
      setLoggedUser(null)
      setNotice('Sua sessão expirou. Entre novamente.')
      setDestinoPosLogin(rotaDeAcesso(caminho) ? null : caminho)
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
    setDestinoPosLogin(null)
    setView('login')
    // Ao encerrar a sessão, volta para a home (a rota da sessão não persiste)
    substituirRota('/')
  }

  // Troca entre Entrar/Criar conta/Recuperação mantendo a URL coerente com a
  // tela exibida; o destino original do deep link fica guardado no estado.
  function irParaAcesso(vista) {
    setNotice('')
    substituirRota(caminhoDaRotaDeAcesso(vista))
    setView(vista)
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
            onGoToSignup={() => irParaAcesso('signup')}
            onGoToForgot={() => irParaAcesso('forgot')}
          />
        )}
        {view === 'signup' && (
          <Signup
            onCreated={() => {
              substituirRota(caminhoDaRotaDeAcesso('login'))
              setNotice('Conta criada com sucesso! Faça login.')
              setView('login')
            }}
            onGoToLogin={() => irParaAcesso('login')}
          />
        )}
        {view === 'forgot' && (
          <ForgotPassword onBackToLogin={() => irParaAcesso('login')} />
        )}
        {view === 'success' && loggedUser && (
          <Success
            user={loggedUser}
            onFinish={() => {
              const destino = destinoPosLogin || '/'
              setDestinoPosLogin(null)
              substituirRota(destino)
              setView('dashboard')
            }}
          />
        )}
      </div>
    </div>
  )
}
