import {StrictMode} from 'react'
import {createRoot} from 'react-dom/client'
import sources, {type Sources} from 'virtual:tables'
import {App} from './app.tsx'
import './index.css'

const dark = matchMedia('(prefers-color-scheme: dark)')
const followScheme = () =>
  document.documentElement.classList.toggle('dark', dark.matches)
dark.addEventListener('change', followScheme)
followScheme()

/** Calls back with every table and README whenever one is edited. */
const onEdit = (use: (sources: Sources) => void): (() => void) => {
  import.meta.hot?.on('tables', use)
  return () => import.meta.hot?.off('tables', use)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App sources={sources} onEdit={onEdit} />
  </StrictMode>,
)
