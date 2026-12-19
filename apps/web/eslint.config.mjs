import nextEslintPluginNext from '@next/eslint-plugin-next';
import nx from '@nx/eslint-plugin';
import baseConfig from '../../eslint.config.mjs';
import reactJsxA11yConfig from '../../eslint.react-jsx-a11y.config.mjs';

export default [
  { plugins: { '@next/next': nextEslintPluginNext } },
  ...baseConfig,
  ...nx.configs['flat/react-typescript'],
  ...reactJsxA11yConfig,
  {
    ignores: ['.next/**/*', '**/out-tsc'],
  },
];
