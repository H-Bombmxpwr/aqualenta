// The repo's lint: eslint's recommended rules, which catch the mistakes the build lets through
// (a variable declared twice in one function, a name used but never defined, code that can't run).
// Run with `npm run lint`; `npm run check` runs it first.
import js from '@eslint/js';
import globals from 'globals';

export default [
  { ignores: ['dist/', 'docs/', 'node_modules/', 'tests/smoke/out/', '.gstack/', '.gstack-worktrees/', '.claude/'] },
  js.configs.recommended,
  {
    languageOptions: { ecmaVersion: 'latest', sourceType: 'module', globals: { ...globals.browser } },
    rules: {
      // an unused argument often documents a callback's shape: only unused variables count
      'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }],
    },
  },
  // the server, the API, the tests and the tools run in Node
  { files: ['server.js', 'api.js', 'tests/**', 'tools/**', '*.config.js'], languageOptions: { globals: { ...globals.node, ...globals.browser } } },
];
