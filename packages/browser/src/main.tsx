import type {SourceFile} from '@rolltables/core'
import {StrictMode} from 'react'
import {createRoot} from 'react-dom/client'
import files from 'virtual:tables'
import {App} from './app.tsx'
import './index.css'

const dark = matchMedia('(prefers-color-scheme: dark)')
const followScheme = () =>
  document.documentElement.classList.toggle('dark', dark.matches)
dark.addEventListener('change', followScheme)
followScheme()

/** Calls back with every table whenever one of them is edited. */
const onEdit = (use: (files: SourceFile[]) => void): (() => void) => {
  import.meta.hot?.on('tables', use)
  return () => import.meta.hot?.off('tables', use)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App files={files} onEdit={onEdit} />
  </StrictMode>,
)
