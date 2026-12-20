module.exports = [
  {
    files: ['**/*.{ts,tsx,js,jsx}'],
    languageOptions: { parser: require('@typescript-eslint/parser') },
    rules: {
      'no-console': 'error',
      'no-empty': 'error',
    },
  },
  {
    files: ['src/utils/logger.ts'],
    rules: { 'no-console': 'off' },
  },
];
