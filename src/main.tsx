import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { loadQuote } from './storage'
import './styles.css'

const saved = await loadQuote()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App saved={saved} />
  </StrictMode>,
)
