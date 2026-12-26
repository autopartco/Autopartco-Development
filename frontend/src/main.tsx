import './lib/compat'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App'
import { installStaleBuildRecovery } from './lib/stale-build'
import { armShellSafety } from './shell/handoff'

installStaleBuildRecovery()
armShellSafety()

const container = document.getElementById('root')
if (!container) throw new Error('No se encontró el elemento #root en index.html.')

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
