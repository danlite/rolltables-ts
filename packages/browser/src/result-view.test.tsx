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

test('lists what else a slot rolled beneath the text', () => {
  const html = render(
    roll({
      name: NAME,
      sound: 'rows: [Bark, Meow]',
      animal: 'slots: {Sound: ./sound}\nrows: [{row: Dog, do: ["[Sound]"]}]',
      gap: 'dice: d6+2\nrows: [1-2|Low, 5-6|High]',
      t: 'slots: {Animal: ./animal, Gap: ./gap}\nrows: ["Old [Animal] [Gap]"]',
    }),
  )
  expect(html).toMatch(/title="Reroll Animal"[^>]*>Dog<\/button>/)
  expect(html).toMatch(/<li>.*title="Reroll Sound"[^>]*>Bark<\/button>/)
  expect(html).toContain('No row covers 3.')
})

test('rerolls each word of a phrase that fills a slot', () => {
  const words = {
    trait: 'rows: [Old, Young]',
    name: NAME,
    t: 'slots: {Who: ./who}\nrows: ["Meet [Who]"]',
  }
  const slots = 'slots: {Trait: ./trait, Name: ./name}'
  const one = {...words, who: `${slots}\nrows: ["[Trait] [Name]"]`}
  expect(labels(render(roll(one)))).toEqual([
    'Reroll Trait',
    'Reroll Name',
    'Reroll /t',
    'Reroll /t',
  ])
  // Here the phrase is itself a choice, so it is rerolled as a whole.
  const two = {...words, who: `${slots}\nrows: ["[Trait] [Name]", Nobody]`}
  expect(labels(render(roll(two)))).toContain('Reroll Who')
})
