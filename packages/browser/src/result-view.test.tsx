import {load, type Result} from '@rolltables/core'
import {renderToStaticMarkup} from 'react-dom/server'
import {expect, test} from 'vitest'
import {ResultView} from './result-view.tsx'

const roll = (tables: Record<string, string>): Result =>
  load(
    Object.entries(tables).map(([path, text]) => ({path: `${path}.yml`, text})),
  ).run('t', {}, {dice: () => 1}).result

const render = (result: Result) =>
  renderToStaticMarkup(<ResultView result={result} onEdit={() => {}} />)
const labels = (html: string) =>
  [...html.matchAll(/(?:aria-label|title)="([^"]*)"/g)].map(([, one]) => one)

const NAME = 'title: Name\nrows: [Ann, Bob]'

test('shows everything rolled, with a reroll for each part', () => {
  const html = render(
    roll({
      name: NAME,
      t: `
title: Inn
do: ["Open [[1d6]] hours", {roll: ./name}, Quiet]
rows: [Tidy, Dirty]`,
    }),
  )
  const text = html.replace(/<[^>]+>/g, '|').replace(/\|+/g, '|')
  for (const part of ['Inn', 'Tidy', 'Open |1| hours', 'Name', 'Ann', 'Quiet'])
    expect(text.replaceAll('<!-- -->', '')).toContain(part.replaceAll('|', ''))
  expect(new Set(labels(html))).toEqual(
    new Set(['Reroll Inn', 'Reroll “Open 1 hours”', 'Reroll Name']),
  )
})

test('shows errors, steps to open, slots and which percentage came up', () => {
  const html = render(
    roll({
      name: NAME,
      t: `
slots: {Host: ./name}
do: [{roll: ./name, deferred: true}, {roll: ./name, total: missing}]
rows: ["[Host] is [[tall (50%)]] or [[old (20%)]]"]`,
    }),
  )
  expect(html).toContain('Open Name</button>')
  expect(html).toContain('missing')
  expect(html).toMatch(/title="Reroll Host"[^>]*>Ann<\/button>/)
  expect(html).toContain('<strong>tall (50%)</strong>')
  expect(html).toMatch(/<span[^>]*>old \(20%\)<\/span>/)
})
