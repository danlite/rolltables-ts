import Markdown, {type Components} from 'react-markdown'
import remarkGfm from 'remark-gfm'
import {PathLinks} from './path-links.tsx'
import {addressOf, type Readmes} from './readmes.ts'
import {hrefOf, nodeAt, type TreeNode} from './tree.ts'

type Props = {
  /** The folder's path with a slash after it. */
  address: string
  tree: TreeNode[]
  readmes: Readmes
}

const LINK = 'underline underline-offset-4 hover:text-muted-foreground'

/** What a folder's README says, or just what is inside if it has none. */
export const FolderPage = ({address, tree, readmes}: Props) => {
  const readme = readmes.get(address)
  const node = nodeAt(tree, address.slice(0, -1))
  if (!readme && !node?.children.length) return <p>There is no {address}.</p>

  return (
    <article className="max-w-3xl space-y-4">
      {address !== '/' && <PathLinks path={address.slice(0, -1)} />}
      {readme ? (
        <Markdown
          remarkPlugins={[remarkGfm]}
          components={elements(address, tree)}
          // Links are looked up below, and only tables and the web are linked.
          urlTransform={(url) => url}
        >
          {readme.text}
        </Markdown>
      ) : (
        <>
          <h1 className="text-2xl font-semibold">{node?.name}</h1>
          <ul className="space-y-1">
            {node?.children.map(({name, path, table}) => (
              <li key={path}>
                <a href={hrefOf(table ? path : `${path}/`)} className={LINK}>
                  {table?.title ?? name}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </article>
  )
}

const elements = (folder: string, tree: TreeNode[]): Components => ({
  h1: ({children}) => <h1 className="text-2xl font-semibold">{children}</h1>,
  h2: ({children}) => (
    <h2 className="pt-4 text-lg font-semibold">{children}</h2>
  ),
  ul: ({children}) => <ul className="list-disc space-y-1 pl-5">{children}</ul>,
  ol: ({children}) => (
    <ol className="list-decimal space-y-1 pl-5">{children}</ol>
  ),
  table: ({children}) => <table className="w-full text-sm">{children}</table>,
  th: ({children}) => (
    <th className="border-b py-1.5 pr-4 text-left font-medium">{children}</th>
  ),
  td: ({children}) => (
    <td className="border-b py-1.5 pr-4 align-top">{children}</td>
  ),
  a: ({href = '', children}) => {
    const address = addressOf(folder, href)
    if (address === undefined)
      return /^https?:/.test(href) ? (
        <a href={href} target="_blank" rel="noreferrer" className={LINK}>
          {children}
        </a>
      ) : (
        children
      )
    // A README may also name files that are not tables, which can't be shown.
    return leadsSomewhere(tree, address) ? (
      <a href={hrefOf(address)} className={LINK}>
        {children}
      </a>
    ) : (
      children
    )
  },
})

const leadsSomewhere = (tree: TreeNode[], address: string): boolean => {
  if (address === '/') return true
  if (!address.endsWith('/')) return !!nodeAt(tree, address)?.table
  return !!nodeAt(tree, address.slice(0, -1))?.children.length
}
