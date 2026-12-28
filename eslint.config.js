import js from '@eslint/js'
import {defineConfig, globalIgnores} from 'eslint/config'
import tseslint from 'typescript-eslint'

export default defineConfig(
  globalIgnores(['**/dist/', '.claude/']),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    // v2 only gets fixes until it is deleted at the switch to v3, so the rules
    // its existing code breaks are off here rather than the code rewritten.
    files: ['packages/rolltables/**'],
    linterOptions: {reportUnusedDisableDirectives: 'off'},
    rules: {
      'no-case-declarations': 'off',
      'prefer-const': 'off',
      'preserve-caught-error': 'off',
      '@typescript-eslint/ban-ts-comment': 'off',
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-unsafe-declaration-merging': 'off',
      '@typescript-eslint/no-unused-vars': 'off',
    },
  },
)
