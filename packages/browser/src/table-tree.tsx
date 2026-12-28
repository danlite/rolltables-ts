import {ChevronRightIcon, WorkflowIcon} from 'lucide-react'
import {useEffect, useRef} from 'react'
import {flushSync} from 'react-dom'
import {cn} from './lib/utils.ts'
import type {Readmes} from './readmes.ts'
import {hrefOf, type TreeNode} from './tree.ts'

type Props = {
  nodes: TreeNode[]
  readmes: Readmes
  /** The path of what is on show: a folder's has a slash after it. */
  current: string
  open: ReadonlySet<string>
  onToggle: (path: string) => void
  /** How many folders these are inside. */
  depth?: number
  /** The height of the rows pinned above these, in rem. */
  above?: number
}

/**
 * The tables in their folders. A folder that is itself a table is a link to it,
 * and one with a README is a link to that. The folders that lead to what is in
 * view stay pinned above it.
 */
export const TableTree = ({nodes, ...rest}: Props) => (
  <ul>
    {nodes.map((node) => (
      <Branch key={node.path} node={node} {...rest} />
    ))}
  </ul>
)

// In rem. A folder's row never wraps, so that what is pinned below it can tell
// how far down to stop.
const NAME_HEIGHT = 1.75
const TITLE_HEIGHT = 1

const ROW = 'min-w-0 flex-1 rounded-md px-1.5 py-1 text-left hover:bg-muted'

const Branch = ({
  node,
  readmes,
  current,
  open,
  onToggle,
  depth = 0,
  above = 0,
}: Omit<Props, 'nodes'> & {node: TreeNode}) => {
  const {name, path, table, children, count} = node
  const isFolder = children.length > 0
  const isOpen = open.has(path)
  const isCurrent = path === current || `${path}/` === current
  const readme = readmes.get(`${path}/`)
  const fullTitle = table ? table.title : readme?.title
  const title =
    fullTitle && !isSameName(fullTitle, name) ? fullTitle : undefined
  const row = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (isCurrent) row.current?.scrollIntoView({block: 'nearest'})
  }, [isCurrent])

  const toggle = () => {
    flushSync(() => onToggle(path))
    // Closing a pinned folder would otherwise leave it out of view, above.
    row.current?.scrollIntoView({block: 'nearest'})
  }
  const isPinned = isFolder && isOpen

  const chevron = (
    <ChevronRightIcon
      className={cn('size-4 text-muted-foreground', isOpen && 'rotate-90')}
    />
  )
  const inside = <span className="text-xs text-muted-foreground"> {count}</span>
  const reaches = table?.reaches ? (
    <span
      className="float-right flex items-center gap-0.5 pl-2 text-xs leading-5 text-muted-foreground"
      title={`Rolls ${table.reaches} ${table.reaches === 1 ? 'table' : 'tables'} beneath it`}
    >
      <WorkflowIcon className="size-3" aria-hidden />
      {table.reaches}
    </span>
  ) : null
  return (
    <li className="text-sm">
      <div
        ref={row}
        className={cn('flex items-start', isPinned && 'sticky bg-background')}
        style={{
          scrollMarginTop: `${above}rem`,
          // One pushed up by the end of its folder goes behind those above.
          ...(isPinned && {top: `${above}rem`, zIndex: 100 - depth}),
        }}
      >
        {table || readme ? (
          <>
            {isFolder ? (
              <button
                type="button"
                aria-expanded={isOpen}
                aria-label={`Tables in ${name}`}
                className="rounded-md px-0.5 py-1.5 hover:bg-muted"
                onClick={toggle}
              >
                {chevron}
              </button>
            ) : (
              <span className="w-5 shrink-0" />
            )}
            <a
              href={hrefOf(table ? path : `${path}/`)}
              aria-current={isCurrent ? 'page' : undefined}
              className={cn(ROW, isCurrent && 'bg-muted')}
            >
              {reaches}
              <span className={cn('block', isFolder && 'truncate')}>
                {name}
                {isFolder && inside}
              </span>
              {title && (
                <span
                  className={cn(
                    'block text-xs text-muted-foreground',
                    isFolder && 'truncate',
                  )}
                  title={isFolder ? title : undefined}
                >
                  {title}
                </span>
              )}
            </a>
          </>
        ) : (
          <button
            type="button"
            aria-expanded={isOpen}
            className="flex w-full items-start rounded-md text-left hover:bg-muted"
            onClick={toggle}
          >
            <span className="px-0.5 py-1.5">{chevron}</span>
            <span className="min-w-0 flex-1 truncate px-1.5 py-1">
              {name}
              {inside}
            </span>
          </button>
        )}
      </div>
      {isPinned && (
        <div className="ml-2.5 border-l pl-1.5">
          <TableTree
            nodes={children}
            readmes={readmes}
            current={current}
            open={open}
            onToggle={onToggle}
            depth={depth + 1}
            above={above + NAME_HEIGHT + (title ? TITLE_HEIGHT : 0)}
          />
        </div>
      )}
    </li>
  )
}

/** Whether a title says no more than the file's name: `Night Sky`, `night-sky`. */
const isSameName = (title: string, name: string): boolean => {
  const bare = (text: string) => text.toLowerCase().replace(/[^\p{L}\d]/gu, '')
  return bare(title) === bare(name)
}
