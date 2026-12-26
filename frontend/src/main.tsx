import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter'
import '@fontsource-variable/manrope'
import 'katex/dist/katex.min.css'
import './index.css'
import App from './App'
import { applyReduceMotion, initialReduceMotion } from './motion'

try {
  applyReduceMotion(initialReduceMotion())
} catch {
  /* ignore */
}

try {
  const saved = localStorage.getItem('astra_font_scale')
  const n = saved ? Number(saved) : 0.9
  const scale = Number.isFinite(n) ? n : 0.9
  document.documentElement.style.fontSize = `${16 * scale}px`
  document.documentElement.style.setProperty('--num-scale', String(scale))
} catch {
  /* ignore */
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
