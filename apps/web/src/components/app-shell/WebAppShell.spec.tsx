import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import type { UserAppGate } from '@abstrack/supabase';
import type { ReactNode } from 'react';

const usePathnameMock = jest.fn(() => '/dashboard');

const authState: {
  session: { user: { email?: string } } | null;
  loading: boolean;
} = {
  session: null,
  loading: true,
};

const gateState: { current: UserAppGate } = {
  current: { kind: 'user', appRole: 'patient' },
};

jest.mock('next/navigation', () => ({
  usePathname: () => usePathnameMock(),
}));

jest.mock('../../lib/auth-provider', () => ({
  useAuth: () => authState,
}));

jest.mock('../../lib/use-web-user-app-gate', () => ({
  useWebUserAppGate: () => gateState.current,
}));

jest.mock('./AuthenticatedShell', () => ({
  AuthenticatedShell: ({
    children,
    email,
  }: {
    children: ReactNode;
    email?: string | null;
  }) => (
    <div data-testid="authenticated-shell" data-email={email ?? ''}>
      {children}
    </div>
  ),
}));

jest.mock('./UserWebAccountGate', () => ({
  UserWebAccountGateLoading: () => (
    <p data-testid="account-gate-loading">Checking account access…</p>
  ),
  UserWebPractitionerWrongAccountBarrier: () => (
    <p data-testid="practitioner-wrong-account">
      You&apos;re a practitioner signed into the patient web app. You need to
      log out.
    </p>
  ),
  UserWebProfileErrorBarrier: () => (
    <p data-testid="profile-error-barrier">Could not load your profile</p>
  ),
}));

import { WebAppShell } from './WebAppShell';

function renderShell(pathname: string, childText = 'Page content') {
  usePathnameMock.mockReturnValue(pathname);
  return render(
    <WebAppShell>
      <p data-testid="page-child">{childText}</p>
    </WebAppShell>,
  );
}

function interimWrapper(): HTMLElement | null {
  const child = screen.getByTestId('page-child');
  const parent = child.parentElement;
  return parent?.classList.contains('app-grid-background') ? parent : null;
}

describe('WebAppShell', () => {
  beforeEach(() => {
    authState.session = null;
    authState.loading = true;
    gateState.current = { kind: 'user', appRole: 'patient' };
    usePathnameMock.mockReturnValue('/dashboard');
  });

  it('passes through children on public routes without an interim wrapper', () => {
    const { container } = renderShell('/login');

    expect(screen.getByTestId('page-child')).toBeInTheDocument();
    expect(screen.queryByTestId('authenticated-shell')).not.toBeInTheDocument();
    expect(interimWrapper()).toBeNull();
    expect(container.querySelector('.app-grid-background')).toBeNull();
  });

  it('wraps private routes in an interim grid div while auth is loading', () => {
    authState.loading = true;
    authState.session = null;

    renderShell('/dashboard');

    const wrapper = interimWrapper();
    expect(wrapper).not.toBeNull();
    expect(wrapper).toHaveClass('min-h-svh');
    expect(wrapper).not.toHaveAttribute('id', 'main-content');
    expect(screen.queryByTestId('authenticated-shell')).not.toBeInTheDocument();
  });

  it('uses header-adjusted min height on signed-out private routes', () => {
    authState.loading = false;
    authState.session = null;

    renderShell('/patients');

    const wrapper = interimWrapper();
    expect(wrapper).toHaveClass('min-h-[calc(100svh-4.5rem)]');
    expect(wrapper).not.toHaveClass('min-h-svh');
  });

  it('renders AuthenticatedShell when signed in on a private route', () => {
    authState.loading = false;
    authState.session = { user: { email: 'user@example.com' } };

    renderShell('/dashboard');

    expect(screen.getByTestId('authenticated-shell')).toHaveAttribute(
      'data-email',
      'user@example.com',
    );
    expect(screen.getByTestId('page-child')).toBeInTheDocument();
    expect(interimWrapper()).toBeNull();
  });

  it('waits for the profile gate before showing the authenticated shell', () => {
    authState.loading = false;
    authState.session = { user: { email: 'user@example.com' } };
    gateState.current = { kind: 'profile_loading' };

    renderShell('/dashboard');

    expect(screen.getByTestId('account-gate-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('authenticated-shell')).not.toBeInTheDocument();
    expect(screen.queryByTestId('page-child')).not.toBeInTheDocument();
  });

  it('shows a practitioner wrong-account message instead of the patient app', () => {
    authState.loading = false;
    authState.session = { user: { email: 'clinician@example.com' } };
    gateState.current = { kind: 'wrong_app_role', appRole: 'practitioner' };

    renderShell('/dashboard');

    expect(screen.getByTestId('practitioner-wrong-account')).toHaveTextContent(
      /practitioner signed into the patient web app/i,
    );
    expect(screen.queryByTestId('authenticated-shell')).not.toBeInTheDocument();
    expect(screen.queryByTestId('page-child')).not.toBeInTheDocument();
  });

  it('fails closed when the profile cannot be loaded', () => {
    authState.loading = false;
    authState.session = { user: { email: 'user@example.com' } };
    gateState.current = {
      kind: 'profile_error',
      error: new Error('network'),
    };

    renderShell('/dashboard');

    expect(screen.getByTestId('profile-error-barrier')).toBeInTheDocument();
    expect(screen.queryByTestId('authenticated-shell')).not.toBeInTheDocument();
  });
});
