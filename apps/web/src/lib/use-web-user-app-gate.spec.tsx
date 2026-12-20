import { render, screen, waitFor } from '@testing-library/react';
import { fetchProfileByUserId } from '@abstrack/supabase';

const fetchProfileByUserIdMock = fetchProfileByUserId as jest.MockedFunction<
  typeof fetchProfileByUserId
>;

const authState: {
  session: { user: { id: string } } | null;
  loading: boolean;
  supabase: object;
} = {
  session: { user: { id: 'user-1' } },
  loading: false,
  supabase: {},
};

jest.mock('./auth-provider', () => ({
  useAuth: () => authState,
}));

jest.mock('@abstrack/supabase', () => {
  const actual =
    jest.requireActual<typeof import('@abstrack/supabase')>(
      '@abstrack/supabase',
    );
  return {
    ...actual,
    fetchProfileByUserId: jest.fn(),
  };
});

import { useWebUserAppGate } from './use-web-user-app-gate';

function GateProbe() {
  const gate = useWebUserAppGate();
  return <pre data-testid="gate">{JSON.stringify(gate)}</pre>;
}

function readGate() {
  return JSON.parse(screen.getByTestId('gate').textContent ?? '{}') as {
    kind: string;
    appRole?: string | null;
  };
}

describe('useWebUserAppGate', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    authState.session = { user: { id: 'user-1' } };
    authState.loading = false;
  });

  it('returns wrong_app_role when the profile is a practitioner', async () => {
    fetchProfileByUserIdMock.mockResolvedValue({
      data: { app_role: 'practitioner' },
      error: null,
    } as Awaited<ReturnType<typeof fetchProfileByUserId>>);

    render(<GateProbe />);

    await waitFor(() => {
      expect(readGate()).toEqual({
        kind: 'wrong_app_role',
        appRole: 'practitioner',
      });
    });
  });

  it('allows a patient profile onto the user app', async () => {
    fetchProfileByUserIdMock.mockResolvedValue({
      data: { app_role: 'patient' },
      error: null,
    } as Awaited<ReturnType<typeof fetchProfileByUserId>>);

    render(<GateProbe />);

    await waitFor(() => {
      expect(readGate()).toEqual({ kind: 'user', appRole: 'patient' });
    });
  });

  it('does not reuse the previous user role when the session user changes', async () => {
    fetchProfileByUserIdMock.mockResolvedValue({
      data: { app_role: 'patient' },
      error: null,
    } as Awaited<ReturnType<typeof fetchProfileByUserId>>);

    const { rerender } = render(<GateProbe />);

    await waitFor(() => {
      expect(readGate()).toEqual({ kind: 'user', appRole: 'patient' });
    });

    let resolvePractitioner:
      | ((value: Awaited<ReturnType<typeof fetchProfileByUserId>>) => void)
      | undefined;
    fetchProfileByUserIdMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePractitioner = resolve;
        }),
    );

    authState.session = { user: { id: 'user-2' } };
    rerender(<GateProbe />);

    expect(readGate()).toEqual({ kind: 'profile_loading' });

    resolvePractitioner?.({
      data: { app_role: 'practitioner' },
      error: null,
    } as Awaited<ReturnType<typeof fetchProfileByUserId>>);

    await waitFor(() => {
      expect(readGate()).toEqual({
        kind: 'wrong_app_role',
        appRole: 'practitioner',
      });
    });
  });

  it('fails closed when the profile query errors', async () => {
    fetchProfileByUserIdMock.mockResolvedValue({
      data: null,
      error: { message: 'network down' },
    } as Awaited<ReturnType<typeof fetchProfileByUserId>>);

    render(<GateProbe />);

    await waitFor(() => {
      expect(readGate().kind).toBe('profile_error');
    });
  });
});
