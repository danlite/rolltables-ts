import {load} from '@rolltables/core'
import {useEffect, useMemo, useState, useSyncExternalStore} from 'react'
import type {Sources} from 'virtual:tables'
import {FolderPage} from './folder-page.tsx'
import {isFolder, readReadmes} from './readmes.ts'
import {Search} from './search.tsx'
import {TablePage} from './table-page.tsx'
import {buildTree} from './tree.ts'

/** The path of the table or folder is kept in the address, so that Back and reload work. */
const subscribeToHash = (changed: () => void) => {
  addEventListener('hashchange', changed)
  return () => removeEventListener('hashchange', changed)
}
const pathInHash = () => decodeURIComponent(location.hash.slice(1)) || '/'

type Props = {
  sources: Sources
  onEdit: (use: (sources: Sources) => void) => () => void
}

const loadAll = ({tables, readmes}: Sources) => ({
  library: load(tables),
  readmes: readReadmes(readmes),
})

export const App = ({sources, onEdit}: Props) => {
  const [{library, readmes}, setLoaded] = useState(() => loadAll(sources))
  useEffect(() => onEdit((edited) => setLoaded(loadAll(edited))), [onEdit])
  const tree = useMemo(() => buildTree(library.list()), [library])
  const path = useSyncExternalStore(subscribeToHash, pathInHash)

  return (
    <div className="grid h-dvh grid-cols-[minmax(16rem,24rem)_1fr]">
      <Search library={library} tree={tree} readmes={readmes} path={path} />
      <main key={path} className="overflow-y-auto p-8">
        {isFolder(path) ? (
          <FolderPage address={path} tree={tree} readmes={readmes} />
        ) : (
          <TablePage
            library={library}
            path={path}
            folder={readmes.get(`${path}/`)}
          />
        )}
      </main>
    </div>
  )
}
