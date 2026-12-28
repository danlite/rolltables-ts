import {ChevronRightIcon} from 'lucide-react'
import {useEffect, useRef} from 'react'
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
}

/**
 * The tables in their folders. A folder that is itself a table is a link to it,
 * and one with a README is a link to that.
 */
export const TableTree = ({nodes, ...rest}: Props) => (
  <ul>
    {nodes.map((node) => (
      <Branch key={node.path} node={node} {...rest} />
    ))}
  </ul>
)

const ROW = 'min-w-0 flex-1 rounded-md px-1.5 py-1 text-left hover:bg-muted'

const Branch = ({
  node,
  readmes,
  current,
  open,
  onToggle,
}: Omit<Props, 'nodes'> & {node: TreeNode}) => {
  const {name, path, table, children, count} = node
  const isFolder = children.length > 0
  const isOpen = open.has(path)
  const isCurrent = path === current || `${path}/` === current
  const readme = readmes.get(`${path}/`)
  const title = table ? table.title : readme?.title
  const link = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    if (isCurrent) link.current?.scrollIntoView({block: 'nearest'})
  }, [isCurrent])

  const chevron = (
    <ChevronRightIcon
      className={cn('size-4 text-muted-foreground', isOpen && 'rotate-90')}
    />
  )
  const inside = <span className="text-xs text-muted-foreground"> {count}</span>
  return (
    <li className="text-sm">
      {table || readme ? (
        <div className="flex items-start">
          {isFolder ? (
            <button
              type="button"
              aria-expanded={isOpen}
              aria-label={`Tables in ${name}`}
              className="rounded-md px-0.5 py-1.5 hover:bg-muted"
              onClick={() => onToggle(path)}
            >
              {chevron}
            </button>
          ) : (
            <span className="w-5 shrink-0" />
          )}
          <a
            ref={link}
            href={hrefOf(table ? path : `${path}/`)}
            aria-current={isCurrent ? 'page' : undefined}
            className={cn(ROW, isCurrent && 'bg-muted')}
          >
            {name}
            {isFolder && inside}
            {title && !isSameName(title, name) && (
              <span className="block text-xs text-muted-foreground">
                {title}
              </span>
            )}
          </a>
        </div>
      ) : (
        <button
          type="button"
          aria-expanded={isOpen}
          className="flex w-full items-start rounded-md text-left hover:bg-muted"
          onClick={() => onToggle(path)}
        >
          <span className="px-0.5 py-1.5">{chevron}</span>
          <span className="min-w-0 flex-1 px-1.5 py-1">
            {name}
            {inside}
          </span>
        </button>
      )}
      {isFolder && isOpen && (
        <div className="ml-2.5 border-l pl-1.5">
          <TableTree
            nodes={children}
            readmes={readmes}
            current={current}
            open={open}
            onToggle={onToggle}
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
