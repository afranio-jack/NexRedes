import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import { iniciarTema } from './utils/tema'
import './tema.css'
import './App.css'

iniciarTema()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
)
