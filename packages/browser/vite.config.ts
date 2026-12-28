import {resolve} from 'node:path'
import {readTableFiles} from '@rolltables/cli/files'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import {defineConfig, type Plugin} from 'vite'

/** The converter's output, until v3 takes over the `tables` folder itself. */
const TABLES = resolve(
  import.meta.dirname,
  '../../../rolltables-private/tables-v3',
)

/**
 * Hands every table to the page as `virtual:tables`, and again as a `tables`
 * event when any of them changes.
 */
const tables = (): Plugin => {
  const name = 'virtual:tables'
  const id = `\0${name}`
  return {
    name: 'tables',
    // The tables are private, so they are never to be built into a file here.
    apply: 'serve',
    resolveId: (source) => (source === name ? id : undefined),
    load: (loaded) =>
      loaded === id
        ? `export default ${JSON.stringify(readTableFiles(TABLES))}`
        : undefined,
    configureServer({watcher, ws, moduleGraph, config}) {
      let timer: NodeJS.Timeout | undefined
      watcher.add(TABLES)
      watcher.on('all', (_, file) => {
        if (!resolve(file).startsWith(TABLES)) return
        // The converter writes every file at once, after clearing the folder.
        clearTimeout(timer)
        timer = setTimeout(() => {
          const module = moduleGraph.getModuleById(id)
          if (module) moduleGraph.invalidateModule(module)
          try {
            ws.send('tables', readTableFiles(TABLES))
          } catch (error) {
            config.logger.error(`Can't read the tables: ${String(error)}`)
          }
        }, 200)
      })
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), tables()],
  resolve: {alias: {'@': resolve(import.meta.dirname, 'src')}},
  // Saved rolls will belong to this exact address, so it must never move.
  server: {port: 5210, strictPort: true, open: true},
})
