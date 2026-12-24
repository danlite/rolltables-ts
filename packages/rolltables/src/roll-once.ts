import * as fuzzysort from 'fuzzysort'
import {showMetaTableResults} from './debug'
import {RollableNotFoundError} from './errors'
import {rollBundleOrTable} from './rolltables'
import {getRegistryKeys, getRollable, loadAllTables} from './tables'

async function main(): Promise<void> {
  const query = process.argv[2]
  await loadAllTables()
  const keys = getRegistryKeys()

  if (!query) {
    console.log(keys.join('\n'))
    return
  }

  const identifier = keys.includes(query)
    ? query
    : fuzzysort.go(query, keys)[0]?.target
  if (!identifier) {
    console.error(`no table matching "${query}"`)
    process.exitCode = 1
    return
  }

  try {
    showMetaTableResults(await rollBundleOrTable(await getRollable(identifier)))
  } catch (error) {
    if (error instanceof RollableNotFoundError) {
      console.error(error.message)
      process.exitCode = 1
      return
    }
    throw error
  }
}

main().then()
