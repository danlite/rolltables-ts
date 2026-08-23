import {confirm, search} from '@inquirer/prompts'
import chalk from 'chalk'
import * as fuzzysort from 'fuzzysort'
import {emitKeypressEvents} from 'readline'
import {showMetaTableResults} from './debug'
import {RollableNotFoundError} from './errors'
import {evaluateRollResultTables, rollBundleOrTable} from './rolltables'
import {getRegistryKeys, getRollable, loadAllTables} from './tables'
import {GenericResult, RollResult} from './types'

emitKeypressEvents(process.stdin)

async function main(): Promise<void> {
  process.env.ROLLTABLE_CLI = 'true'

  let root: string | undefined
  for (const argv of process.argv) {
    const match = argv.match(/--root=(.+)/)
    if (match) {
      root = match[1]
    }
  }

  await loadAllTables(root)
  const keys = getRegistryKeys()

  let promptingSearch = true
  const controller = new AbortController()
  process.stdin.on('keypress', (_key, data) => {
    if (data.name === 'escape') {
      promptingSearch = false
      controller.abort('Pressed Escape key')
    }
  })

  const promptTableSearch = async (): Promise<{table: string}> => ({
    table: await search(
      {
        message: 'Look up a table:',
        source: async (input) => {
          return fuzzysort.go(input ?? '', keys).map((r) => ({
            name: r.target,
            value: r.target,
            description: r.target,
            separator: false,
          }))
        },
      },
      {
        signal: controller.signal,
      },
    ),
  })

  const processResults = async (
    rollResults: GenericResult[][],
  ): Promise<GenericResult[][] | null> => {
    const resultsToExpand: RollResult[] = rollResults
      .reduce((sum, tableResults) => sum.concat(tableResults), [])
      .filter(
        (r): r is RollResult =>
          'row' in r &&
          r.row.evaluatedMeta === undefined &&
          r.row.meta !== undefined &&
          r.row.meta.length > 0,
      )
    let otherResults: null | GenericResult[][] = null

    if (resultsToExpand.length > 0) {
      console.log({resultsToExpand})
      const expand = await confirm({
        message: 'Expand related tables?',
      })
      if (expand) {
        otherResults = (
          await Promise.all(
            resultsToExpand.map((r) => evaluateRollResultTables(r, 0)),
          )
        ).reduce((acc, r) => acc.concat(r), [])
      }
    }

    showMetaTableResults(rollResults)

    return otherResults
  }

  while (promptingSearch) {
    try {
      const results = await promptTableSearch()
        .then((answers) => getRollable(answers.table))
        .then((b) => rollBundleOrTable(b))

      await processResults(results)

      console.log()
    } catch (error) {
      if (error instanceof Error && error.name === 'ExitPromptError') {
        break
      } else if (error instanceof Error && error.name === 'AbortPromptError') {
        // continue
      } else if (error instanceof RollableNotFoundError) {
        // A bad ref is a content bug in one table, not a reason to end the
        // session — report it and go back to the prompt.
        console.error()
        console.error(chalk.red(error.message))
        console.error()
      } else {
        throw error
      }
    }
  }
}

main().then()
