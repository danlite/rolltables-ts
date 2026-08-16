import {evaluatePlaceholders} from './evaluate'
import {rollTableRef} from './rolltables'
import {GenericResult, TableBundleContext, TableRef} from './types'

export interface TableBundle {
  tables: TableRef[]
  title?: string
  extraResults?: string
}

export interface RegisteredBundle extends TableBundle {
  identifier: string
}

export class RegisteredBundle implements RegisteredBundle {
  constructor(
    identifier: string,
    tables: TableRef[],
    title?: string,
    extraResults?: string,
  ) {
    this.identifier = identifier
    this.tables = tables
    this.title = title
    this.extraResults = extraResults
  }

  async roll(
    context: TableBundleContext,
    depth: number,
  ): Promise<GenericResult[][]> {
    const tableResults: GenericResult[][] = []
    if (this.extraResults) {
      tableResults.push([evaluatePlaceholders(this.extraResults)])
    }
    for (const tableRef of this.tables) {
      const results = await rollTableRef(
        tableRef,
        context,
        this.identifier,
        depth,
      )
      tableResults.push(results)
      for (const result of results) {
        // console.log(result)
        if (!('row' in result)) {
          continue
        }
        // TODO: figure out how/why we'd merge the contexts from several rolls of the same table
        context = Object.assign(context, result.row.getContext(), {
          $previousRoll: result.total,
        })

        if (tableRef.store) {
          for (const [key, valueRef] of Object.entries(tableRef.store)) {
            let contextKey: string = valueRef
            // console.log(key, valueRef)
            if (valueRef.startsWith('@')) {
              contextKey = valueRef.slice(1)
            }
            context = Object.assign(context, {[key]: context[contextKey]})
          }
        }
      }
    }

    return tableResults
  }
}
