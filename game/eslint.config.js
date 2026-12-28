import { defineConfig } from 'eslint/config'
import tseslint from 'typescript-eslint'

export default defineConfig(
  { ignores: ['dist', 'archive', 'release', 'reports', 'node_modules', 'art-src', 'test-results'] },
  ...tseslint.configs.recommended,
  { rules: { '@typescript-eslint/no-non-null-assertion': 'off', 'no-console': ['error', { allow: ['warn', 'error'] }], eqeqeq: 'error', 'prefer-const': 'error' } },
  { files: ['scripts/**'], rules: { 'no-console': 'off' } },
)
