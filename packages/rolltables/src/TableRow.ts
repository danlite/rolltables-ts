import {RegisteredTable} from './RegisteredTable'
import {TableRef} from './types'

export interface TableRow {
  range: number[] | number
  text: string
  meta?: TableRef[]
  inlineTables?: RegisteredTable[]
}

export class TableRow implements TableRow {
  constructor(
    range: number[] | number,
    text: string,
    meta?: TableRef[],
    inlineTables?: RegisteredTable[],
  ) {
    this.range = range
    this.text = text
    this.meta = meta
    this.inlineTables = inlineTables
  }
}
