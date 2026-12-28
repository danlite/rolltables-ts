export type Listed = {path: string; title?: string}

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

/** Arranges tables by the folders in their paths, in order of name. */
export const buildTree = (tables: Listed[]): TreeNode[] => {
  const roots: TreeNode[] = []
  const nodes = new Map<string, TreeNode>()
  const nodeAt = (path: string): TreeNode => {
    const known = nodes.get(path)
    if (known) return known
    const cut = path.lastIndexOf('/')
    const name = path.slice(cut + 1)
    const node: TreeNode = {name, path, children: [], count: 0}
    nodes.set(path, node)
    const siblings = cut > 0 ? nodeAt(path.slice(0, cut)).children : roots
    siblings.push(node)
    return node
  }
  for (const table of tables) {
    nodeAt(table.path).table = table
    for (const folder of foldersAbove(table.path)) nodeAt(folder).count++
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
