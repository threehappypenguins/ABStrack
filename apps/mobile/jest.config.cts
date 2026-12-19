/// <reference types="jest" />
/// <reference types="node" />

// Before any transformed expo-modules-core file is evaluated (babel may read env at transform time).
process.env.EXPO_OS ??= 'ios';

/** Aligns babel-jest `caller.platform` with `EXPO_OS` (e.g. Android device tests vs iOS CI default). */
function babelCallerPlatform(): 'android' | 'ios' | 'web' {
  switch (process.env.EXPO_OS) {
    case 'android':
      return 'android';
    case 'web':
      return 'web';
    default:
      return 'ios';
  }
}

const jestExpo = require('jest-expo/jest-preset');

module.exports = {
  ...jestExpo,
  /**
   * `@noble/ciphers` and `@noble/hashes` v2 ship ESM-only `.js` entrypoints. Hoisted installs live
   * under `node_modules/@noble/…`, which default `jest-expo` ignore rules would skip — Jest then
   * executes raw `import` and throws. Keep them in the same allowlist as `.pnpm` / Expo packages.
   */
  transformIgnorePatterns: [
    '/node_modules/(?!(.pnpm|@noble|@powersync|react-native|@react-native|@react-native-community|expo|@expo|@expo-google-fonts|react-navigation|@react-navigation|@sentry/react-native|native-base))',
    '/node_modules/react-native-reanimated/plugin/',
  ],
  displayName: '@abstrack/mobile',
  setupFiles: [
    '<rootDir>/src/jest-expo-os-setup.js',
    ...(jestExpo.setupFiles ?? []),
    '<rootDir>/src/jest-image-loader-turbo-mock.js',
  ],
  moduleFileExtensions: ['ts', 'js', 'mjs', 'cjs', 'html', 'tsx', 'jsx'],
  setupFilesAfterEnv: [
    '<rootDir>/src/jest-rn-animation-setup.ts',
    '<rootDir>/src/test-setup.ts',
  ],
  moduleNameMapper: {
    '\\.svg$': '@nx/expo/plugins/jest/svg-mock',
    '\\.css$': '<rootDir>/jest.css-mock.js',
  },
  transform: {
    '\\.[cm]?[jt]sx?$': [
      'babel-jest',
      {
        configFile: __dirname + '/.babelrc.js',
        // Required for babel-preset-expo — keep in sync with `process.env.EXPO_OS` above.
        caller: {
          name: 'metro',
          bundler: 'metro',
          platform: babelCallerPlatform(),
        },
      },
    ],
    '^.+\\.(bmp|gif|jpg|jpeg|mp4|png|psd|svg|webp|ttf|otf|m4v|mov|mp4|mpeg|mpg|webm|aac|aiff|caf|m4a|mp3|wav|html|pdf|obj)$':
      require.resolve('jest-expo/src/preset/assetFileTransformer.js'),
  },
  coverageDirectory: '../../coverage/apps/mobile',
};
