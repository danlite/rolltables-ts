declare module 'virtual:tables' {
  import type {SourceFile} from '@rolltables/core'
  export type Sources = {tables: SourceFile[]; readmes: SourceFile[]}
  const sources: Sources
  export default sources
}
