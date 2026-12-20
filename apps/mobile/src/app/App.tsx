import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Text,
  View,
} from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import type { Session } from '@abstrack/supabase';
import { profileDisplayNameIsMissing } from '@abstrack/types';
import { fetchMobileDeviceIsConnected } from '../lib/network/mobile-device-netinfo';
import { completeCaretakerInviteAfterAuth } from '../lib/caretaker-invite-complete';
import {
  isCaretakerInviteLinkUrl,
  isHttpsCaretakerJoinWithoutCodeUrl,
} from '../lib/caretaker-invite-deep-link';
import {
  clearMobileVerifiedAuthUserCache,
  getMobileAuthSessionSafe,
  getMobileSupabaseClient,
  isAuthSessionRecoveryFailure,
} from '../lib/supabase-wiring';
import { AppProviders } from './components/AppProviders';
import { AppGridBackground } from './components/AppGridBackground';
import { ForgotPasswordScreen } from './screens/ForgotPasswordScreen';
import { MainTabNavigator } from './navigation/MainTabNavigator';
import type { MainStackParamList } from './navigation/types';
import { LoginScreen } from './screens/LoginScreen';
import { EpisodeStartScreen } from './screens/EpisodeStartScreen';
import { FoodDiaryEntryScreen } from './screens/FoodDiaryEntryScreen';
import { StandaloneHealthMarkersScreen } from './screens/StandaloneHealthMarkersScreen';
import { HealthMarkerPromptScreen } from './screens/HealthMarkerPromptScreen';
import { ManageScreen } from './screens/ManageScreen';
import { SymptomPromptScreen } from './screens/SymptomPromptScreen';
import { SettingsScreen } from './screens/SettingsScreen';
import { SignupScreen } from './screens/SignupScreen';
import { CaretakerInviteNameScreen } from './screens/CaretakerInviteNameScreen';
import { UpdatePasswordScreen } from './screens/UpdatePasswordScreen';
import {
  PowerSyncSessionBridge,
  usePowerSyncBridgeState,
} from '../lib/powersync/PowerSyncSessionBridge';
import { getRequireReauthOnOpenPreference } from './reauth-preference';
import { useAppTheme } from './theme/AppThemeContext';
import { nw } from './theme/app-nativewind-classes';

type AuthStackParamList = {
  Login: undefined;
  Signup: undefined;
  ForgotPassword: undefined;
  UpdatePassword: undefined;
};

const AuthStack = createNativeStackNavigator<AuthStackParamList>();
const MainStack = createNativeStackNavigator<MainStackParamList>();

type AuthRoute = keyof AuthStackParamList;

/**
 * When sign-out replica wipe fails, the PowerSync bridge sets `syncError` but
 * `SyncHealthFooter` is not mounted on the auth stack — surface the message here.
 *
 * Uses the same top/side safe-area pattern as `ScreenShell` (`app/components/ScreenShell.tsx`);
 * `edges` omit `bottom` so auth screens still own bottom inset via their own `ScreenShell`.
 *
 * @param props.session - Current session; banner hidden while any session exists.
 */
function SignOutReplicaCleanupBanner({ session }: { session: Session | null }) {
  const { syncError } = usePowerSyncBridgeState();
  if (session || !syncError) {
    return null;
  }
  return (
    <SafeAreaView edges={['top', 'left', 'right']}>
      <View
        accessibilityRole="alert"
        className={`border-b border-app-health-failure-border bg-app-health-failure-bg px-4 py-3 dark:border-app-health-failure-border-dark dark:bg-app-health-failure-bg-dark`}
      >
        <Text
          className={`${nw.healthFailureBody} text-sm`}
          accessibilityLabel={syncError.message}
        >
          {syncError.message}
        </Text>
      </View>
    </SafeAreaView>
  );
}

function parseDeepLink(url: string): {
  params: URLSearchParams;
  pathname: string;
  hostname: string;
} {
  try {
    const parsedUrl = new URL(url);
    const params = new URLSearchParams(parsedUrl.search);
    const hashParams = new URLSearchParams(parsedUrl.hash.replace(/^#/, ''));

    hashParams.forEach((value, key) => {
      params.set(key, value);
    });

    return {
      params,
      pathname: parsedUrl.pathname,
      hostname: parsedUrl.hostname,
    };
  } catch {
    return {
      params: new URLSearchParams(),
      pathname: '',
      hostname: '',
    };
  }
}

function isRecoveryTargetPath(pathname: string, hostname: string): boolean {
  const normalizedPath = pathname.replace(/\/+$/, '') || '/';
  return (
    normalizedPath === '/update-password' || hostname === 'update-password'
  );
}

function getRecoveryErrorMessage(params: URLSearchParams): string | null {
  const providerError = params.get('error_description') ?? params.get('error');
  if (providerError) {
    return 'This reset link is invalid or expired. Request a new one.';
  }

  return null;
}

/**
 * Root component: session bootstrap and navigation. Theme follows system appearance by default.
 *
 * @returns Application tree.
 */
export function App() {
  return (
    <AppProviders>
      <AppBootstrap />
    </AppProviders>
  );
}

function AppBootstrap() {
  const { colors, navigationTheme, statusBarStyle } = useAppTheme();
  const mobileSupabase = useMemo(() => getMobileSupabaseClient(), []);
  const [session, setSession] = useState<Session | null>(null);
  const [caretakerInviteNameUserId, setCaretakerInviteNameUserId] = useState<
    string | null
  >(null);
  const [initializing, setInitializing] = useState(true);
  const [authRoute, setAuthRoute] = useState<AuthRoute>('Login');
  const [recoveryFlowActive, setRecoveryFlowActive] = useState(false);
  const [recoveryError, setRecoveryError] = useState<string | null>(null);
  const recoveryFlowActiveRef = useRef(false);
  const authRouteRef = useRef<AuthRoute>('Login');
  /**
   * Coalesces foreground `refreshSession` bursts (auto-refresh + resume) to reduce LogBox noise.
   * Cleared when {@link AppState} leaves `active` so a short foreground does not still refresh after
   * background/inactive (or sign-out before the debounce fires).
   */
  const resumeRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const resumeRefreshInFlightRef = useRef(false);
  /** Prevents resume handler `setInitializing(false)` from racing cold start `bootstrap` `finally`. */
  const bootstrapCompleteRef = useRef(false);
  /**
   * Invalidates in-flight {@link getMobileAuthSessionSafe} completions from `onAuthStateChange`
   * when a newer auth event (e.g. `SIGNED_OUT`) arrives before the promise resolves.
   */
  const authSessionReadGenerationRef = useRef(0);

  const stackScreenOptions = useMemo(
    () => ({
      headerStyle: { backgroundColor: colors.surface },
      headerTintColor: colors.primary,
      headerTitleStyle: { color: colors.ink, fontWeight: '600' as const },
      contentStyle: { backgroundColor: colors.bg },
    }),
    [colors],
  );

  useEffect(() => {
    let mounted = true;

    const isRecoveryFlowInProgress = () =>
      recoveryFlowActiveRef.current ||
      authRouteRef.current === 'UpdatePassword';

    const enforceReauthIfNeeded = async (options?: {
      /**
       * When false (offline / unknown reachability), still enforce re-auth privacy with
       * `signOut({ scope: 'local' })` so the session is cleared on-device without a network round
       * trip. When true, uses the default sign-out (server + local) after a confident online read.
       */
      allowServerSignOut?: boolean;
    }) => {
      const allowServerSignOut = options?.allowServerSignOut ?? true;
      try {
        if (isRecoveryFlowInProgress()) {
          return;
        }

        const reauthRequired = await getRequireReauthOnOpenPreference();

        if (!reauthRequired) {
          return;
        }

        if (isRecoveryFlowInProgress()) {
          return;
        }

        const {
          data: { session: currentSession },
          error: getSessionError,
        } = await getMobileAuthSessionSafe();

        if (getSessionError) {
          console.warn(
            'Unable to check current session before enforcing re-auth.',
            getSessionError,
          );
          return;
        }

        if (!currentSession) {
          return;
        }

        const { error: signOutError } = allowServerSignOut
          ? await mobileSupabase.auth.signOut()
          : await mobileSupabase.auth.signOut({ scope: 'local' });

        if (signOutError) {
          console.warn(
            allowServerSignOut
              ? 'Unable to sign out while enforcing re-auth preference.'
              : 'Unable to sign out locally while enforcing re-auth preference.',
            signOutError,
          );
        }
      } catch (error) {
        console.warn(
          'Skipping re-auth enforcement because session checks failed.',
          error,
        );
      }
    };

    const handleRecoveryLink = async (url: string) => {
      const { params, pathname, hostname } = parseDeepLink(url);
      const code = params.get('code');
      const type = params.get('type');
      const accessToken = params.get('access_token');
      const refreshToken = params.get('refresh_token');
      const providerError = getRecoveryErrorMessage(params);
      const isRecoveryType = type === 'recovery';
      const hasRecoveryCredentials =
        Boolean(code) || (Boolean(accessToken) && Boolean(refreshToken));
      const hasRecoveryPayload =
        isRecoveryType &&
        isRecoveryTargetPath(pathname, hostname) &&
        (hasRecoveryCredentials || Boolean(providerError));

      if (!hasRecoveryPayload || !mounted) {
        return;
      }

      recoveryFlowActiveRef.current = true;
      authRouteRef.current = 'UpdatePassword';
      setRecoveryFlowActive(true);
      setAuthRoute('UpdatePassword');

      if (providerError) {
        setRecoveryError(providerError);
        return;
      }

      if (code) {
        const { error } =
          await mobileSupabase.auth.exchangeCodeForSession(code);
        if (error) {
          setRecoveryError(
            'This reset link is invalid or expired. Request a new one.',
          );
        } else {
          setRecoveryError(null);
        }
        return;
      }

      if (accessToken && refreshToken) {
        const { error } = await mobileSupabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });

        if (error) {
          setRecoveryError(
            'This reset link is invalid or expired. Request a new one.',
          );
        } else {
          setRecoveryError(null);
        }
        return;
      }

      setRecoveryError(
        'This reset link is invalid or expired. Request a new one.',
      );
    };

    /**
     * User web opened **`/caretaker/join`** in the app without a `code` (normal after server-side
     * exchange). Explains switching back to the browser instead of failing silently.
     *
     * @returns `true` when this URL was recognized and surfaced to the user.
     */
    const handleCaretakerJoinWithoutCodeDeepLink = (url: string): boolean => {
      if (
        !isHttpsCaretakerJoinWithoutCodeUrl(
          url,
          process.env.EXPO_PUBLIC_USER_WEB_ORIGIN,
        ) ||
        !mounted
      ) {
        return false;
      }
      Alert.alert(
        'Continue in your browser',
        'After you sign in, caretaker setup continues in the browser tab that opened from your email. Switch back to that tab. If you only see this app, open the invite link from your email again.',
      );
      return true;
    };

    /**
     * Caretaker email invite: `abstrack:///caretaker-invite?code=…` and/or HTTPS App Links to
     * **`/auth/callback?…&next=/caretaker/join`** (not `/caretaker/join`, which has no `code` after
     * web exchange). Exchanges the code, creates caretaker profile if needed, and finalizes
     * `caretaker_access` via Edge.
     *
     * @returns `true` when this URL was a caretaker invite link (handled or failed in-app).
     */
    const handleCaretakerInviteLink = async (url: string): Promise<boolean> => {
      if (
        !isCaretakerInviteLinkUrl(
          url,
          process.env.EXPO_PUBLIC_USER_WEB_ORIGIN,
        ) ||
        !mounted
      ) {
        return false;
      }
      const { params } = parseDeepLink(url);
      const code = params.get('code');
      const providerError =
        params.get('error_description') ?? params.get('error');
      if (providerError) {
        Alert.alert('Invite link problem', providerError);
        return true;
      }
      if (!code) {
        Alert.alert(
          'Invite link problem',
          'This invite link is missing a sign-in code. Ask the patient to send a new invite.',
        );
        return true;
      }

      const { error: exchangeErr } =
        await mobileSupabase.auth.exchangeCodeForSession(code);
      if (exchangeErr) {
        Alert.alert(
          'Invite link problem',
          'This invite link is invalid or expired. Ask the patient to send a new invite.',
        );
        return true;
      }

      const { data: inviteSessionData } = await getMobileAuthSessionSafe();
      const inviteSession = inviteSessionData.session ?? null;
      if (mounted && inviteSession) {
        setSession(inviteSession);
      }

      const inviteUserId = inviteSession?.user?.id;
      if (inviteUserId) {
        const { data: inviteProfile, error: inviteProfileError } =
          await mobileSupabase
            .from('profiles')
            .select('display_name')
            .eq('id', inviteUserId)
            .maybeSingle();
        if (inviteProfileError) {
          Alert.alert(
            'Could not finish setup',
            'Unable to read your profile. Try opening the invite link again.',
          );
          return true;
        }
        if (profileDisplayNameIsMissing(inviteProfile?.display_name)) {
          if (mounted) {
            setCaretakerInviteNameUserId(inviteUserId);
          }
          return true;
        }
      }

      const result = await completeCaretakerInviteAfterAuth();
      if (!result.ok) {
        Alert.alert('Could not finish setup', result.message);
        return true;
      }

      Alert.alert(
        'Caretaker access ready',
        'You are linked to this patient and can help log episodes for them.',
      );
      return true;
    };

    const bootstrap = async () => {
      try {
        // Prime session read in parallel with deep link; do not `setSession` until after
        // `enforceReauthIfNeeded` so PowerSync never opens the replica for a session we will clear.
        const [, initialUrl] = await Promise.all([
          getMobileAuthSessionSafe(),
          Linking.getInitialURL(),
        ]);

        if (initialUrl) {
          const caretakerInviteHandled =
            await handleCaretakerInviteLink(initialUrl);
          if (!caretakerInviteHandled) {
            const joinHintHandled =
              handleCaretakerJoinWithoutCodeDeepLink(initialUrl);
            if (!joinHintHandled) {
              await handleRecoveryLink(initialUrl);
            }
          }
        }

        const connectedAtBoot = await fetchMobileDeviceIsConnected();
        await enforceReauthIfNeeded({
          allowServerSignOut: connectedAtBoot === true,
        });

        const { data: afterReauth } = await getMobileAuthSessionSafe();
        if (mounted) {
          setSession(afterReauth.session ?? null);
        }
      } catch (error) {
        /* Hermes LogBox: do not rethrow; still leave bootstrap so the UI is not stuck loading. */
        if (__DEV__) {
          console.warn('[AppBootstrap] Startup failed', error);
        }
      } finally {
        bootstrapCompleteRef.current = true;
        if (mounted) {
          setInitializing(false);
        }
      }
    };

    void bootstrap();

    const urlSubscription = Linking.addEventListener('url', ({ url }) => {
      void (async () => {
        try {
          const caretakerInviteHandled = await handleCaretakerInviteLink(url);
          if (!caretakerInviteHandled) {
            const joinHintHandled = handleCaretakerJoinWithoutCodeDeepLink(url);
            if (!joinHintHandled) {
              await handleRecoveryLink(url);
            }
          }
        } catch {
          /* Deep link handling must not reject unhandled */
        }
      })();
    });

    const appStateSubscription = AppState.addEventListener(
      'change',
      (nextState) => {
        if (nextState !== 'active') {
          if (resumeRefreshTimerRef.current !== null) {
            clearTimeout(resumeRefreshTimerRef.current);
            resumeRefreshTimerRef.current = null;
          }
          return;
        }
        void (async () => {
          try {
            const connected = await fetchMobileDeviceIsConnected();
            await enforceReauthIfNeeded({
              allowServerSignOut: connected === true,
            });
            const { data: postReauthSession } =
              await getMobileAuthSessionSafe();
            // Re-auth may have signed the user out; do not debounce `refreshSession` with no session.
            if (connected !== true || postReauthSession.session == null) {
              return;
            }
            if (resumeRefreshTimerRef.current !== null) {
              clearTimeout(resumeRefreshTimerRef.current);
            }
            resumeRefreshTimerRef.current = setTimeout(() => {
              resumeRefreshTimerRef.current = null;
              if (resumeRefreshInFlightRef.current) {
                return;
              }
              const refresh = mobileSupabase.auth.refreshSession;
              if (typeof refresh !== 'function') {
                return;
              }
              resumeRefreshInFlightRef.current = true;
              void refresh
                .call(mobileSupabase.auth)
                .catch(() => undefined)
                .finally(() => {
                  resumeRefreshInFlightRef.current = false;
                });
            }, 400);
          } finally {
            if (mounted && bootstrapCompleteRef.current) {
              setInitializing(false);
            }
          }
        })();
      },
    );

    const {
      data: { subscription },
    } = mobileSupabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT') {
        clearMobileVerifiedAuthUserCache();
        authSessionReadGenerationRef.current += 1;
        authRouteRef.current = 'Login';
        recoveryFlowActiveRef.current = false;
        setAuthRoute('Login');
        setRecoveryFlowActive(false);
        setRecoveryError(null);
        setCaretakerInviteNameUserId(null);
        setSession(null);
        return;
      }

      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        const generation = ++authSessionReadGenerationRef.current;
        void getMobileAuthSessionSafe().then(({ data, error }) => {
          if (!mounted || generation !== authSessionReadGenerationRef.current) {
            return;
          }
          if (error) {
            if (!isAuthSessionRecoveryFailure(error)) {
              console.warn(
                'Auth state changed but session read failed; keeping in-memory session',
                error,
              );
            }
            return;
          }
          setSession(data.session ?? null);
        });
      }
    });

    return () => {
      mounted = false;
      authSessionReadGenerationRef.current += 1;
      subscription.unsubscribe();
      urlSubscription?.remove?.();
      appStateSubscription?.remove?.();
      if (resumeRefreshTimerRef.current !== null) {
        clearTimeout(resumeRefreshTimerRef.current);
        resumeRefreshTimerRef.current = null;
      }
    };
  }, [mobileSupabase]);

  const authStack = useMemo(
    () => (
      <AuthStack.Navigator screenOptions={stackScreenOptions}>
        {authRoute === 'Login' ? (
          <AuthStack.Screen name="Login" options={{ title: 'Login' }}>
            {() => (
              <LoginScreen
                onGoToSignup={() => setAuthRoute('Signup')}
                onGoToForgotPassword={() => setAuthRoute('ForgotPassword')}
              />
            )}
          </AuthStack.Screen>
        ) : null}

        {authRoute === 'Signup' ? (
          <AuthStack.Screen name="Signup" options={{ title: 'Sign up' }}>
            {() => <SignupScreen onGoToLogin={() => setAuthRoute('Login')} />}
          </AuthStack.Screen>
        ) : null}

        {authRoute === 'ForgotPassword' ? (
          <AuthStack.Screen
            name="ForgotPassword"
            options={{ title: 'Forgot password' }}
          >
            {() => (
              <ForgotPasswordScreen onGoToLogin={() => setAuthRoute('Login')} />
            )}
          </AuthStack.Screen>
        ) : null}

        {authRoute === 'UpdatePassword' ? (
          <AuthStack.Screen
            name="UpdatePassword"
            options={{ title: 'Set new password' }}
          >
            {() => (
              <UpdatePasswordScreen
                recoveryError={recoveryError}
                onGoToLogin={() => {
                  authRouteRef.current = 'Login';
                  recoveryFlowActiveRef.current = false;
                  setRecoveryFlowActive(false);
                  setRecoveryError(null);
                  setAuthRoute('Login');
                }}
                onPasswordUpdated={() => {
                  authRouteRef.current = 'Login';
                  recoveryFlowActiveRef.current = false;
                  setRecoveryFlowActive(false);
                  setRecoveryError(null);
                  setAuthRoute('Login');
                }}
              />
            )}
          </AuthStack.Screen>
        ) : null}
      </AuthStack.Navigator>
    ),
    [authRoute, recoveryError, stackScreenOptions],
  );

  const showAuthStack = !session || recoveryFlowActive;
  const showCaretakerInviteName =
    Boolean(session) &&
    !recoveryFlowActive &&
    caretakerInviteNameUserId != null &&
    caretakerInviteNameUserId === session?.user?.id;

  /**
   * `NavigationContainer` is keyed so switching accounts **without** visiting the auth stack does not
   * reuse mounted screens whose local state may only refresh on focus. Changes to `session.user.id`
   * force a fresh navigator instance on the signed-in tree. Auth routes stay keyed separately from
   * recovery vs gate flows.
   */
  let navigationContainerKey: string;
  if (showAuthStack) {
    navigationContainerKey = recoveryFlowActive
      ? 'navigation-auth-recovery'
      : 'navigation-auth';
  } else {
    navigationContainerKey = `navigation-signed-in-${session.user.id}`;
  }

  if (initializing) {
    return (
      <PowerSyncSessionBridge session={session}>
        <AppGridBackground>
          <StatusBar style={statusBarStyle} />
          <SafeAreaView className="flex-1 items-center justify-center">
            <ActivityIndicator size="large" color={colors.primary} />
          </SafeAreaView>
        </AppGridBackground>
      </PowerSyncSessionBridge>
    );
  }

  return (
    <PowerSyncSessionBridge session={session}>
      <View className={`flex-1 ${nw.screenBg}`}>
        <StatusBar style={statusBarStyle} />
        <View className="min-h-0 flex-1">
          <NavigationContainer
            theme={navigationTheme}
            key={navigationContainerKey}
          >
            {showCaretakerInviteName && caretakerInviteNameUserId ? (
              <CaretakerInviteNameScreen
                userId={caretakerInviteNameUserId}
                onCompleted={() => {
                  setCaretakerInviteNameUserId(null);
                  Alert.alert(
                    'Caretaker access ready',
                    'You are linked to this patient and can help log episodes for them.',
                  );
                }}
                onFailed={(message) => {
                  Alert.alert('Could not finish setup', message);
                }}
              />
            ) : showAuthStack ? (
              <>
                <SignOutReplicaCleanupBanner session={session} />
                {authStack}
              </>
            ) : (
              <MainStack.Navigator screenOptions={stackScreenOptions}>
                <MainStack.Screen
                  name="MainTabs"
                  component={MainTabNavigator}
                  options={{ headerShown: false }}
                />
                <MainStack.Screen
                  name="EpisodeStart"
                  component={EpisodeStartScreen}
                  options={{
                    title: '',
                    headerBackTitle: 'Home',
                  }}
                />
                <MainStack.Screen
                  name="SymptomPrompt"
                  component={SymptomPromptScreen}
                  options={{
                    title: 'Symptoms',
                    headerBackTitle: 'Home',
                  }}
                />
                <MainStack.Screen
                  name="HealthMarkerPrompt"
                  component={HealthMarkerPromptScreen}
                  options={{
                    title: 'Health markers',
                    headerBackTitle: 'Home',
                  }}
                />
                <MainStack.Screen
                  name="FoodDiaryEntry"
                  component={FoodDiaryEntryScreen}
                  options={{
                    title: 'Food diary',
                    headerBackTitle: 'Home',
                  }}
                />
                <MainStack.Screen
                  name="StandaloneHealthMarkers"
                  component={StandaloneHealthMarkersScreen}
                  options={{
                    title: 'Health markers',
                    headerBackTitle: 'Home',
                  }}
                />
                <MainStack.Screen
                  name="Manage"
                  component={ManageScreen}
                  options={{ title: 'Manage' }}
                />
                <MainStack.Screen
                  name="Settings"
                  component={SettingsScreen}
                  options={{ title: 'Settings' }}
                />
              </MainStack.Navigator>
            )}
          </NavigationContainer>
        </View>
      </View>
    </PowerSyncSessionBridge>
  );
}

export default App;
