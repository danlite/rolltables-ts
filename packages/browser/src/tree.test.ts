import {expect, test} from 'vitest'
import {buildTree, foldersAbove, nodeAt, type TreeNode} from './tree.ts'

const drawn = (nodes: TreeNode[], indent = ''): string[] =>
  nodes.flatMap(({name, table, children, count}) => [
    `${indent}${name}${table ? ' *' : ''}${count ? ` ${count}` : ''}`,
    ...drawn(children, `${indent}  `),
  ])

test('arranges tables by folder, which may be tables themselves', () => {
  const paths = [
    '/town/inn/rumour',
    '/town/inn',
    '/level-10',
    '/level-2',
    '/town/inn/deep/one',
  ]
  expect(drawn(buildTree(paths.map((path) => ({path}))))).toEqual([
    'level-2 *',
    'level-10 *',
    'town 3',
    '  inn * 2',
    '    deep 1',
    '      one *',
    '    rumour *',
  ])
})

test('knows the folders above a path', () => {
  expect(foldersAbove('/town/inn/rumour')).toEqual(['/town', '/town/inn'])
  expect(foldersAbove('/level-2')).toEqual([])
  expect(foldersAbove('')).toEqual([])
})

test('finds what is at a path', () => {
  const tree = buildTree([{path: '/inn'}, {path: '/inn-yard/well'}])
  expect(nodeAt(tree, '/inn')?.table).toBeDefined()
  expect(nodeAt(tree, '/inn-yard')?.count).toBe(1)
  expect(nodeAt(tree, '/inn-yard/well')?.name).toBe('well')
  expect(nodeAt(tree, '/inn/well')).toBeUndefined()
})
