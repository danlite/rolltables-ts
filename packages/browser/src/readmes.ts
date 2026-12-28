import type {SourceFile} from '@rolltables/core'

export type Readme = {title: string; text: string}

/**
 * The READMEs by the address of their folder, which is its path with a slash
 * after it: `/town/` is the folder, and `/town` the table beside it.
 */
export type Readmes = ReadonlyMap<string, Readme>

export const isFolder = (address: string): boolean => address.endsWith('/')

export const readReadmes = (files: SourceFile[]): Readmes =>
  new Map(
    files.map(({path, text}) => [
      `/${path.slice(0, path.lastIndexOf('/') + 1)}`,
      {title: /^# (.+)$/m.exec(text)?.[1].trim() ?? '', text},
    ]),
  )

/**
 * The address that a link in a folder's README leads to, or none if it leads
 * out of the tables.
 */
export const addressOf = (folder: string, link: string): string | undefined => {
  const base = new URL(encodeURI(folder), 'tables://tables')
  const url = URL.canParse(link, base) ? new URL(link, base) : undefined
  return url?.protocol === base.protocol
    ? decodeURIComponent(url.pathname).replace(/\.ya?ml$/, '')
    : undefined
}
