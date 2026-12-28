import {defineConfig} from 'vitest/config'

export default defineConfig({
  test: {
    // `packages/rolltables/dist` can hold compiled copies of the tests.
    include: ['packages/*/src/**/*.test.{ts,tsx}'],
  },
})
