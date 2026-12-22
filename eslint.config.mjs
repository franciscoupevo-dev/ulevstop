import firebaseRulesPlugin from '@firebase/eslint-plugin-security-rules';

export default [
  {
    ignores: [
      'dist/**/*',
      'dev-dist/**/*',
      'node_modules/**/*',
      'test-results/**/*',
      'playwright-report/**/*',
      '.runtime-state/**/*',
    ],
  },
  firebaseRulesPlugin.configs['flat/recommended'],
];
