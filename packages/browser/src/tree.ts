export type Listed = {
  path: string
  title?: string
  /** How many other tables are beneath it, at any depth. */
  reaches?: number
}

/** A folder, a table, or both: `inn.yml` beside a folder `inn`. */
export type TreeNode = {
  /** The last part of the path. */
  name: string
  path: string
  /** Set when there is a table at this path. */
  table?: Listed
  children: TreeNode[]
  /** How many tables are inside, at any depth. */
  count: number
}

/** The paths of the folders that lead to a path, outermost first. */
export const foldersAbove = (path: string): string[] =>
  [...path.matchAll(/\//g)].slice(1).map(({index}) => path.slice(0, index))

/** The link to a table's path, or to a folder's with a slash after it. */
export const hrefOf = (address: string): string => `#${encodeURI(address)}`

/** What is at a path, if anything. */
export const nodeAt = (
  nodes: TreeNode[],
  path: string,
): TreeNode | undefined => {
  const node = nodes.find((one) => `${path}/`.startsWith(`${one.path}/`))
  return !node || node.path === path ? node : nodeAt(node.children, path)
}

/** The paths of every folder, at any depth. */
export const foldersIn = (nodes: TreeNode[]): string[] =>
  nodes.flatMap(({path, children}) =>
    children.length ? [path, ...foldersIn(children)] : [],
  )

/** Arranges tables by the folders in their paths, in order of name. */
export const buildTree = (tables: Listed[]): TreeNode[] => {
  const roots: TreeNode[] = []
  const nodes = new Map<string, TreeNode>()
  const nodeFor = (path: string): TreeNode => {
    const known = nodes.get(path)
    if (known) return known
    const cut = path.lastIndexOf('/')
    const name = path.slice(cut + 1)
    const node: TreeNode = {name, path, children: [], count: 0}
    nodes.set(path, node)
    const siblings = cut > 0 ? nodeFor(path.slice(0, cut)).children : roots
    siblings.push(node)
    return node
  }
  for (const table of tables) {
    nodeFor(table.path).table = table
    for (const folder of foldersAbove(table.path)) nodeFor(folder).count++
  }
  // So that `level-2` comes before `level-10`.
  const {compare} = new Intl.Collator('en', {numeric: true})
  const sort = (siblings: TreeNode[]) => {
    siblings.sort((a, b) => compare(a.name, b.name))
    for (const {children} of siblings) sort(children)
  }
  sort(roots)
  return roots
}
