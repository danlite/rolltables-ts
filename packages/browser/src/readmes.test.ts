import {expect, test} from 'vitest'
import {addressOf, readReadmes} from './readmes.ts'

test('keeps each README by the address of its folder', () => {
  const readmes = readReadmes([
    {path: 'README.md', text: '# Tables\n'},
    {path: 'town/inn/README.md', text: 'No heading.\n'},
  ])
  expect([...readmes].map(([address, {title}]) => [address, title])).toEqual([
    ['/', 'Tables'],
    ['/town/inn/', ''],
  ])
})

test('follows the links in a README', () => {
  expect(addressOf('/town/inn/', 'rumour.yml')).toBe('/town/inn/rumour')
  expect(addressOf('/town/inn/', 'rooms/')).toBe('/town/inn/rooms/')
  expect(addressOf('/town/inn/', '../')).toBe('/town/')
  expect(addressOf('/town/inn/', '../inn.yml')).toBe('/town/inn')
  expect(addressOf('/', 'town/')).toBe('/town/')
  expect(addressOf('/town/', 'https://example.com/')).toBeUndefined()
})
