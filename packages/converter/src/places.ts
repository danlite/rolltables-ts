/** Where the converter's own files are, all in the private repo. */
import {readFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {TABLES} from '@rolltables/cli/files'
import * as YAML from 'yaml'
import type {Settings} from './convert.ts'

const PRIVATE = resolve(TABLES, '..')
export const OUTPUT = join(PRIVATE, 'tables-v3')
export const CONVERSION = join(PRIVATE, 'v3-conversion')
export const BY_HAND = join(CONVERSION, 'by-hand')
export const REPORT = join(CONVERSION, 'report.md')

export type AllSettings = Settings & {
  /** Why each file in `by-hand` is there. */
  byHand: Record<string, string>
  /** Where v3 itself does something other than v2, and what. */
  differences: Record<string, string>
  /**
   * The numbers of each table that are meant to come out different from v2, and
   * `settings` if its links, dice, title, instructions or choice hint are.
   */
  expected: Record<string, (number | string)[]>
}

export const readSettings = (): AllSettings =>
  YAML.parse(
    readFileSync(join(CONVERSION, 'settings.yml'), 'utf8'),
  ) as AllSettings
