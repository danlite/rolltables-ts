import type {Library} from '@rolltables/core'
import fuzzysort from 'fuzzysort'
import {useMemo, useState} from 'react'
import {Input} from './components/ui/input.tsx'
import {cn} from './lib/utils.ts'

const LIMIT = 100

type Props = {library: Library; path: string}

export const Search = ({library, path: current}: Props) => {
  const [text, setText] = useState('')
  const tables = useMemo(
    () => library.list().map((one) => ({...one, title: one.title ?? ''})),
    [library],
  )
  const query = text.trim()
  const found = useMemo(
    () =>
      query
        ? fuzzysort
            .go(query, tables, {keys: ['title', 'path'], threshold: 0.4})
            .map(({obj}) => obj)
        : tables,
    [query, tables],
  )
  const broken = library.problems.filter(({minor}) => !minor)

  return (
    <nav className="flex min-h-0 flex-col border-r" aria-label="Tables">
      <form
        className="p-3"
        onSubmit={(event) => {
          event.preventDefault()
          if (query && found[0]) location.hash = found[0].path
        }}
      >
        <Input
          type="search"
          autoFocus
          aria-label="Search tables"
          placeholder={`Search ${tables.length} tables`}
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </form>
      <ul className="min-h-0 flex-1 overflow-y-auto px-3 pb-3">
        {found.slice(0, LIMIT).map(({path, title}) => (
          <li key={path}>
            <a
              href={`#${encodeURI(path)}`}
              aria-current={path === current ? 'page' : undefined}
              className={cn(
                'block rounded-md px-2 py-1.5 text-sm hover:bg-muted',
                path === current && 'bg-muted',
              )}
            >
              <span className="block">{title || path.split('/').at(-1)}</span>
              <span className="block text-xs break-words text-muted-foreground">
                {path}
              </span>
            </a>
          </li>
        ))}
        {found.length === 0 && (
          <li className="px-2 text-sm text-muted-foreground">
            No table matches.
          </li>
        )}
        {found.length > LIMIT && (
          <li className="px-2 py-1.5 text-sm text-muted-foreground">
            {found.length - LIMIT} more. Search to narrow them down.
          </li>
        )}
      </ul>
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
