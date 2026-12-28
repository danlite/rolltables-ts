import {load, type SourceFile} from '@rolltables/core'
import {useEffect, useState, useSyncExternalStore} from 'react'
import {Search} from './search.tsx'
import {TablePage} from './table-page.tsx'

/** The table's path is kept in the address, so that Back and reload work. */
const subscribeToHash = (changed: () => void) => {
  addEventListener('hashchange', changed)
  return () => removeEventListener('hashchange', changed)
}
const pathInHash = () => decodeURIComponent(location.hash.slice(1))

type Props = {
  files: SourceFile[]
  onEdit: (use: (files: SourceFile[]) => void) => () => void
}

export const App = ({files, onEdit}: Props) => {
  const [library, setLibrary] = useState(() => load(files))
  useEffect(() => onEdit((edited) => setLibrary(load(edited))), [onEdit])
  const path = useSyncExternalStore(subscribeToHash, pathInHash)

  return (
    <div className="grid h-dvh grid-cols-[minmax(16rem,24rem)_1fr]">
      <Search library={library} path={path} />
      <main className="overflow-y-auto p-8">
        {path ? (
          <TablePage key={path} library={library} path={path} />
        ) : (
          <p className="text-muted-foreground">Choose a table to roll it.</p>
        )}
      </main>
    </div>
  )
}
