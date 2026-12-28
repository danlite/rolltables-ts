import type {Library} from '@rolltables/core'
import fuzzysort from 'fuzzysort'
import {useMemo, useState} from 'react'
import {Button} from './components/ui/button.tsx'
import {Input} from './components/ui/input.tsx'
import {cn} from './lib/utils.ts'
import {TableTree} from './table-tree.tsx'
import type {Readmes} from './readmes.ts'
import {
  isStartingPoint,
  useCorrections,
  useOnlyStartingPoints,
} from './starting-points.ts'
import {
  buildTree,
  foldersAbove,
  foldersIn,
  hrefOf,
  type TreeNode,
} from './tree.ts'

const LIMIT = 100

type Props = {
  library: Library
  tree: TreeNode[]
  readmes: Readmes
  /** The path of what is on show: a folder's has a slash after it. */
  path: string
}

/**
 * Every table by folder, or the tables and books that match what is typed. Both
 * can be kept to the starting points alone.
 */
export const Search = ({library, tree, readmes, path: current}: Props) => {
  const [text, setText] = useState('')
  const [only, setOnly] = useOnlyStartingPoints()
  const [corrections] = useCorrections()
  const tables = useMemo(
    () =>
      library
        .list()
        .filter((one) => !only || isStartingPoint(one, corrections))
        .map((one) => ({...one, title: one.title ?? ''})),
    [library, only, corrections],
  )
  // A folder is found by the book or chapter that its README names.
  const findable = useMemo(
    () => [
      ...tables,
      ...(only ? [] : [...readmes])
        .filter(([path]) => path !== '/')
        .map(([path, {title}]) => ({path, title})),
    ],
    [tables, readmes, only],
  )
  const starting = useMemo(
    () => (only ? buildTree(tables) : undefined),
    [tables, only],
  )

  // Coming to a table or folder opens the way to it, and what is inside it.
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set())
  const [shown, setShown] = useState('')
  if (shown !== current) {
    setShown(current)
    setOpen(
      new Set([...open, ...foldersAbove(current), current.replace(/\/$/, '')]),
    )
  }
  // The starting points are few, so their folders are open until closed.
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set())
  const [folders, setFolders] = starting
    ? [new Set(foldersIn(starting).filter((path) => !closed.has(path))), null]
    : [open, setOpen]
  const toggle = (path: string) => {
    const next = new Set(setFolders ? open : closed)
    if (!next.delete(path)) next.add(path)
    ;(setFolders ?? setClosed)(next)
  }

  const query = text.trim()
  const found = useMemo(
    () =>
      fuzzysort
        .go(query, findable, {keys: ['title', 'path'], threshold: 0.4})
        .map(({obj}) => obj),
    [query, findable],
  )
  const broken = library.problems.filter(({minor}) => !minor)

  return (
    <nav className="flex min-h-0 flex-col border-r" aria-label="Tables">
      <form
        className="space-y-2 p-3"
        onSubmit={(event) => {
          event.preventDefault()
          if (query && found[0]) location.hash = hrefOf(found[0].path)
        }}
      >
        <Input
          type="search"
          autoFocus
          aria-label="Search tables"
          placeholder={`Search ${tables.length} ${only ? 'starting points' : 'tables'}`}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <div
          role="group"
          aria-label="Which tables to list"
          className="flex gap-1"
        >
          {[
            {label: 'All tables', value: false},
            {label: 'Starting points', value: true},
          ].map(({label, value}) => (
            <Button
              key={label}
              type="button"
              size="xs"
              variant={only === value ? 'secondary' : 'ghost'}
              aria-pressed={only === value}
              title={
                value
                  ? 'The tables that roll many others beneath them'
                  : undefined
              }
              onClick={() => setOnly(value)}
            >
              {label}
            </Button>
          ))}
        </div>
      </form>
      <div className="isolate min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {query ? (
          <ul>
            {found.slice(0, LIMIT).map(({path, title}) => (
              <li key={path}>
                <a
                  href={hrefOf(path)}
                  aria-current={path === current ? 'page' : undefined}
                  className={cn(
                    'block rounded-md px-2 py-1.5 text-sm hover:bg-muted',
                    path === current && 'bg-muted',
                  )}
                >
                  <span className="block">
                    {title || path.split('/').filter(Boolean).at(-1)}
                  </span>
                  <span className="block text-xs break-words text-muted-foreground">
                    {path}
                  </span>
                </a>
              </li>
            ))}
            {found.length === 0 && (
              <li className="px-2 text-sm text-muted-foreground">
                Nothing matches.
              </li>
            )}
            {found.length > LIMIT && (
              <li className="px-2 py-1.5 text-sm text-muted-foreground">
                {found.length - LIMIT} more. Search to narrow them down.
              </li>
            )}
          </ul>
        ) : (
          <TableTree
            nodes={starting ?? tree}
            readmes={readmes}
            current={current}
            open={folders}
            onToggle={toggle}
          />
        )}
      </div>
      {broken.length > 0 && (
        <details className="max-h-1/2 overflow-y-auto border-t p-3 text-sm">
          <summary>
            {broken.length === 1
              ? '1 problem in the tables'
              : `${broken.length} problems in the tables`}
          </summary>
          <ul className="mt-2 space-y-2">
            {broken.map(({path, line, message}, index) => (
              <li key={index}>
                <span className="text-muted-foreground">
                  {path}
                  {line && `:${line}`}
                </span>{' '}
                {message}
              </li>
            ))}
          </ul>
        </details>
      )}
    </nav>
  )
}
