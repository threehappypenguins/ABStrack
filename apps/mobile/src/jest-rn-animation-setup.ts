/**
 * Mocks for `react-native-reanimated` and `react-native-worklets` so Jest does not load native
 * code paths when Babel applies NativeWind (`react-native-css-interop`) and Reanimated plugins.
 * `setUpTests()` enables Reanimated’s Jest matchers and timer helpers.
 *
 * Reanimated 4.7’s JS implementation throws from `setCSSEventHandler`; the official mock still
 * initializes that path, so Jest replaces the handler with a no-op before loading the mock.
 *
 * Loaded from `setupFilesAfterEnv` before `test-setup.ts`.
 */

jest.mock('react-native-worklets', () =>
  require('react-native-worklets/lib/module/mock'),
);

jest.mock('react-native-reanimated', () => {
  const reanimatedModule =
    require('react-native-reanimated/src/ReanimatedModule') as {
      ReanimatedModule?: { setCSSEventHandler?: (handler: unknown) => void };
    };
  if (reanimatedModule.ReanimatedModule) {
    reanimatedModule.ReanimatedModule.setCSSEventHandler = () => undefined;
  }
  return require('react-native-reanimated/mock');
});

require('react-native-reanimated').setUpTests();
