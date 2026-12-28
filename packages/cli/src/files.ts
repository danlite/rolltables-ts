import {readdirSync, readFileSync} from 'node:fs'
import {join, relative, resolve, sep} from 'node:path'
import type {SourceFile} from '@rolltables/core'

/** The tables, in the private repo beside this one. */
export const TABLES = resolve(
  import.meta.dirname,
  '../../../../rolltables-private/tables',
)

/** Every table file under a folder, with paths relative to it. */
export const readTableFiles = (root: string): SourceFile[] =>
  readdirSync(root, {recursive: true, withFileTypes: true})
    .filter((entry) => entry.isFile() && /\.ya?ml$/.test(entry.name))
    .map((entry) => {
      const file = join(entry.parentPath, entry.name)
      return {
        path: relative(root, file).split(sep).join('/'),
        text: readFileSync(file, 'utf8'),
      }
    })
    // Folders are listed in no set order.
    .sort((a, b) => (a.path < b.path ? -1 : 1))
