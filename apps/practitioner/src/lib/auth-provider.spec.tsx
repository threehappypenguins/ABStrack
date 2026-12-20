import { act, render, screen, waitFor } from '@testing-library/react';
import type { Session } from '@abstrack/supabase';
import { fetchProfileByUserId } from '@abstrack/supabase';
import { AuthProvider, useAuth } from './auth-provider';

const fetchProfileByUserIdMock = fetchProfileByUserId as jest.MockedFunction<
  typeof fetchProfileByUserId
>;

const getVerifiedAuthSessionMock = jest.fn();
const signOutMock = jest.fn().mockResolvedValue({ error: null });
const onAuthStateChangeMock = jest.fn();
const unsubscribeMock = jest.fn();
const syncMfaTrustBundleAfterTokenRefreshMock = jest
  .fn()
  .mockResolvedValue(undefined);

let authStateChangeHandler:
  | ((
      event: 'SIGNED_IN' | 'SIGNED_OUT' | 'TOKEN_REFRESHED',
    ) => void | Promise<void>)
  | undefined;

function makeSession(userId: string): Session {
  return {
    access_token: 'access-token',
    refresh_token: 'refresh-token',
    expires_in: 3600,
    expires_at: Math.floor(Date.now() / 1000) + 3600,
    token_type: 'bearer',
    user: {
      id: userId,
      aud: 'authenticated',
      role: 'authenticated',
      email: `${userId}@example.com`,
      email_confirmed_at: new Date().toISOString(),
      phone: '',
      confirmed_at: new Date().toISOString(),
      last_sign_in_at: new Date().toISOString(),
      app_metadata: {},
      user_metadata: {},
      identities: [],
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      is_anonymous: false,
    },
  } as Session;
}

jest.mock('@abstrack/supabase', () => {
  const actual = jest.requireActual('@abstrack/supabase');
  return {
    ...actual,
    getVerifiedAuthSession: (...args: unknown[]) =>
      getVerifiedAuthSessionMock(...args),
    fetchProfileByUserId: jest
      .fn()
      .mockResolvedValue({ data: { app_role: 'practitioner' }, error: null }),
  };
});

jest.mock('@abstrack/supabase/browser', () => ({
  getSupabaseBrowserClient: jest.fn(() => ({
    auth: {
      signOut: (...args: unknown[]) => signOutMock(...args),
      onAuthStateChange: (handler: typeof authStateChangeHandler) => {
        authStateChangeHandler = handler;
        return onAuthStateChangeMock(handler);
      },
    },
  })),
}));

jest.mock('./practitioner-device-trust', () => ({
  syncMfaTrustBundleAfterTokenRefresh: (...args: unknown[]) =>
    syncMfaTrustBundleAfterTokenRefreshMock(...args),
}));

function AuthProbe() {
  const { session, loading } = useAuth();

  return (
    <div data-testid="auth-state">
      {JSON.stringify({
        loading,
        userId: session?.user?.id ?? null,
      })}
    </div>
  );
}

function readAuthState() {
  const raw = screen.getByTestId('auth-state').textContent ?? '{}';
  return JSON.parse(raw) as {
    loading: boolean;
    userId: string | null;
  };
}

describe('AuthProvider', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetchProfileByUserIdMock.mockResolvedValue({
      data: { app_role: 'practitioner' },
      error: null,
    } as Awaited<ReturnType<typeof fetchProfileByUserId>>);
    authStateChangeHandler = undefined;
    onAuthStateChangeMock.mockReturnValue({
      data: { subscription: { unsubscribe: unsubscribeMock } },
    });
  });

  it('does not restore session when SIGNED_OUT invalidates an in-flight SIGNED_IN verify', async () => {
    type VerifiedResult = Awaited<
      ReturnType<typeof getVerifiedAuthSessionMock>
    >;
    let resolveSlow: (value: VerifiedResult) => void;
    const slowVerify = new Promise<VerifiedResult>((resolve) => {
      resolveSlow = resolve;
    });

    getVerifiedAuthSessionMock
      .mockResolvedValueOnce({
        data: { user: null, session: null },
        error: null,
      })
      .mockReturnValueOnce(slowVerify)
      .mockResolvedValue({
        data: { user: null, session: null },
        error: null,
      });

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(readAuthState().loading).toBe(false);
    });

    act(() => {
      authStateChangeHandler?.('SIGNED_IN');
    });
    act(() => {
      authStateChangeHandler?.('SIGNED_OUT');
    });

    expect(readAuthState().userId).toBeNull();

    await act(async () => {
      resolveSlow({
        data: {
          user: makeSession('stale-user').user,
          session: makeSession('stale-user'),
        },
        error: null,
      });
      await slowVerify;
    });

    expect(readAuthState().userId).toBeNull();
  });

  it('does not call getVerifiedAuthSession again on SIGNED_OUT', async () => {
    getVerifiedAuthSessionMock.mockResolvedValue({
      data: { user: null, session: null },
      error: null,
    });

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(readAuthState().loading).toBe(false);
    });

    expect(getVerifiedAuthSessionMock).toHaveBeenCalledTimes(1);

    act(() => {
      authStateChangeHandler?.('SIGNED_OUT');
    });

    expect(getVerifiedAuthSessionMock).toHaveBeenCalledTimes(1);
    expect(readAuthState().userId).toBeNull();
  });

  it('does not run MFA trust sync when TOKEN_REFRESHED verify is superseded by SIGNED_OUT', async () => {
    type VerifiedResult = Awaited<
      ReturnType<typeof getVerifiedAuthSessionMock>
    >;
    let resolveSlow: (value: VerifiedResult) => void;
    const slowVerify = new Promise<VerifiedResult>((resolve) => {
      resolveSlow = resolve;
    });

    getVerifiedAuthSessionMock
      .mockResolvedValueOnce({
        data: { user: null, session: null },
        error: null,
      })
      .mockReturnValueOnce(slowVerify)
      .mockResolvedValue({
        data: { user: null, session: null },
        error: null,
      });

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(readAuthState().loading).toBe(false);
    });

    act(() => {
      authStateChangeHandler?.('TOKEN_REFRESHED');
    });
    act(() => {
      authStateChangeHandler?.('SIGNED_OUT');
    });

    await act(async () => {
      resolveSlow({
        data: {
          user: makeSession('stale-user').user,
          session: makeSession('stale-user'),
        },
        error: null,
      });
      await slowVerify;
    });

    expect(readAuthState().userId).toBeNull();
    expect(syncMfaTrustBundleAfterTokenRefreshMock).not.toHaveBeenCalled();
  });

  it('keeps session when MFA trust sync fails after TOKEN_REFRESHED', async () => {
    const session = makeSession('practitioner-1');

    getVerifiedAuthSessionMock
      .mockResolvedValueOnce({
        data: { user: null, session: null },
        error: null,
      })
      .mockResolvedValue({
        data: { user: session.user, session },
        error: null,
      });

    syncMfaTrustBundleAfterTokenRefreshMock.mockRejectedValueOnce(
      new Error('trust bundle storage failed'),
    );

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(readAuthState().loading).toBe(false);
    });

    act(() => {
      authStateChangeHandler?.('TOKEN_REFRESHED');
    });

    await waitFor(() => {
      expect(readAuthState().userId).toBe('practitioner-1');
    });

    expect(signOutMock).not.toHaveBeenCalled();
    expect(syncMfaTrustBundleAfterTokenRefreshMock).toHaveBeenCalledTimes(1);
  });

  it('clears session when verify returns AuthSessionMissingError', async () => {
    const session = makeSession('practitioner-1');
    const missingError = Object.assign(new Error('Auth session missing!'), {
      name: 'AuthSessionMissingError',
    });

    getVerifiedAuthSessionMock
      .mockResolvedValueOnce({
        data: { user: null, session: null },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { user: session.user, session },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { user: null, session: null },
        error: missingError,
      });

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(readAuthState().loading).toBe(false);
    });

    act(() => {
      authStateChangeHandler?.('SIGNED_IN');
    });

    await waitFor(() => {
      expect(readAuthState().userId).toBe('practitioner-1');
    });

    act(() => {
      authStateChangeHandler?.('TOKEN_REFRESHED');
    });

    await waitFor(() => {
      expect(readAuthState().userId).toBeNull();
    });

    expect(signOutMock).not.toHaveBeenCalled();
  });

  it('preserves session when verify returns a transient error', async () => {
    const session = makeSession('practitioner-1');

    getVerifiedAuthSessionMock
      .mockResolvedValueOnce({
        data: { user: null, session: null },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { user: session.user, session },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { user: null, session: null },
        error: new Error('Failed to fetch'),
      });

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(readAuthState().loading).toBe(false);
    });

    act(() => {
      authStateChangeHandler?.('SIGNED_IN');
    });

    await waitFor(() => {
      expect(readAuthState().userId).toBe('practitioner-1');
    });

    act(() => {
      authStateChangeHandler?.('TOKEN_REFRESHED');
    });

    await waitFor(() => {
      expect(getVerifiedAuthSessionMock).toHaveBeenCalledTimes(3);
    });

    expect(readAuthState().userId).toBe('practitioner-1');
    expect(signOutMock).not.toHaveBeenCalled();
  });

  it('clears session when verify returns no session without error', async () => {
    const session = makeSession('practitioner-1');

    getVerifiedAuthSessionMock
      .mockResolvedValueOnce({
        data: { user: null, session: null },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { user: session.user, session },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { user: null, session: null },
        error: null,
      });

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(readAuthState().loading).toBe(false);
    });

    act(() => {
      authStateChangeHandler?.('SIGNED_IN');
    });

    await waitFor(() => {
      expect(readAuthState().userId).toBe('practitioner-1');
    });

    act(() => {
      authStateChangeHandler?.('TOKEN_REFRESHED');
    });

    await waitFor(() => {
      expect(readAuthState().userId).toBeNull();
    });

    expect(signOutMock).not.toHaveBeenCalled();
  });

  it('clears session when verify reports a refresh-token failure', async () => {
    const session = makeSession('practitioner-1');

    getVerifiedAuthSessionMock
      .mockResolvedValueOnce({
        data: { user: null, session: null },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { user: session.user, session },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { user: null, session: null },
        error: {
          code: 'refresh_token_not_found',
          message: 'Invalid Refresh Token: Refresh Token Not Found',
        },
      });

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(readAuthState().loading).toBe(false);
    });

    act(() => {
      authStateChangeHandler?.('SIGNED_IN');
    });

    await waitFor(() => {
      expect(readAuthState().userId).toBe('practitioner-1');
    });

    act(() => {
      authStateChangeHandler?.('TOKEN_REFRESHED');
    });

    await waitFor(() => {
      expect(readAuthState().userId).toBeNull();
    });

    expect(signOutMock).toHaveBeenCalled();
  });

  it('does not set loading when TOKEN_REFRESHED rotates access_token after profile is loaded', async () => {
    const session = makeSession('practitioner-1');
    const rotatedSession = {
      ...session,
      access_token: 'rotated-access-token',
    };

    getVerifiedAuthSessionMock
      .mockResolvedValueOnce({
        data: { user: null, session: null },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { user: session.user, session },
        error: null,
      })
      .mockResolvedValueOnce({
        data: { user: rotatedSession.user, session: rotatedSession },
        error: null,
      });

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(readAuthState().loading).toBe(false);
    });

    act(() => {
      authStateChangeHandler?.('SIGNED_IN');
    });

    await waitFor(() => {
      expect(readAuthState().userId).toBe('practitioner-1');
    });

    act(() => {
      authStateChangeHandler?.('TOKEN_REFRESHED');
    });

    await waitFor(() => {
      expect(getVerifiedAuthSessionMock).toHaveBeenCalledTimes(3);
    });

    expect(readAuthState().loading).toBe(false);
    expect(readAuthState().userId).toBe('practitioner-1');
  });

  it('does not reuse the previous profile role when the session user changes', async () => {
    const practitionerSession = makeSession('practitioner-1');
    const patientSession = makeSession('patient-2');

    getVerifiedAuthSessionMock.mockResolvedValue({
      data: {
        user: practitionerSession.user,
        session: practitionerSession,
      },
      error: null,
    });

    fetchProfileByUserIdMock.mockResolvedValue({
      data: { app_role: 'practitioner' },
      error: null,
    } as Awaited<ReturnType<typeof fetchProfileByUserId>>);

    function GateProbe() {
      const { loading, gate, session } = useAuth();
      return (
        <div data-testid="gate-state">
          {JSON.stringify({
            loading,
            userId: session?.user?.id ?? null,
            kind: gate.kind,
            appRole: 'appRole' in gate ? gate.appRole : null,
          })}
        </div>
      );
    }

    function readGateState() {
      return JSON.parse(
        screen.getByTestId('gate-state').textContent ?? '{}',
      ) as {
        loading: boolean;
        userId: string | null;
        kind: string;
        appRole: string | null;
      };
    }

    render(
      <AuthProvider>
        <GateProbe />
      </AuthProvider>,
    );

    await waitFor(() => {
      expect(readGateState()).toEqual({
        loading: false,
        userId: 'practitioner-1',
        kind: 'practitioner',
        appRole: 'practitioner',
      });
    });

    let resolvePatientProfile:
      | ((value: Awaited<ReturnType<typeof fetchProfileByUserId>>) => void)
      | undefined;
    fetchProfileByUserIdMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePatientProfile = resolve;
        }),
    );
    getVerifiedAuthSessionMock.mockResolvedValue({
      data: { user: patientSession.user, session: patientSession },
      error: null,
    });

    act(() => {
      authStateChangeHandler?.('SIGNED_IN');
    });

    await waitFor(() => {
      expect(readGateState().userId).toBe('patient-2');
    });

    expect(readGateState()).toEqual({
      loading: true,
      userId: 'patient-2',
      kind: 'profile_loading',
      appRole: null,
    });

    resolvePatientProfile?.({
      data: { app_role: 'patient' },
      error: null,
    } as Awaited<ReturnType<typeof fetchProfileByUserId>>);

    await waitFor(() => {
      expect(readGateState()).toEqual({
        loading: false,
        userId: 'patient-2',
        kind: 'wrong_app_role',
        appRole: 'patient',
      });
    });
  });
});
