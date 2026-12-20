import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import type { PractitionerAppGate } from '@abstrack/supabase';
import type { ReactNode } from 'react';

const usePathnameMock = jest.fn(() => '/patients');

const authState: {
  session: { user: { email?: string } } | null;
  loading: boolean;
  gate: PractitionerAppGate;
} = {
  session: null,
  loading: true,
  gate: { kind: 'signed_out' },
};

jest.mock('next/navigation', () => ({
  usePathname: () => usePathnameMock(),
}));

jest.mock('../../lib/auth-provider', () => ({
  useAuth: () => authState,
}));

jest.mock('@abstrack/ui-web', () => ({
  AppShellWithSideNav: ({
    children,
    sideNav,
  }: {
    children: ReactNode;
    sideNav?: ReactNode;
  }) => (
    <div data-testid="practitioner-shell">
      {sideNav}
      {children}
    </div>
  ),
  AppSideNav: () => <nav data-testid="practitioner-side-nav">Patients</nav>,
  AppTopNav: () => <header data-testid="practitioner-top-nav" />,
  ABSTRACK_WEB_TAGLINE: 'tagline',
}));

jest.mock('../theme/ThemeMenu', () => ({
  ThemeMenu: () => <button type="button">Theme</button>,
}));

jest.mock('../practitioner-sign-out-button', () => ({
  PractitionerSignOutButton: () => <button type="button">Log out</button>,
}));

jest.mock('./PractitionerAccountGate', () => ({
  PractitionerAccountGateLoading: () => (
    <p data-testid="account-gate-loading">Checking account access…</p>
  ),
  PractitionerUserWrongAccountBarrier: ({ appRole }: { appRole: string }) => (
    <p data-testid="user-wrong-account">
      You&apos;re a {appRole} signed into the practitioner app. You need to log
      out.
    </p>
  ),
  PractitionerProfileErrorBarrier: () => (
    <p data-testid="profile-error-barrier">Could not load your profile</p>
  ),
  PractitionerProfileMissingBarrier: () => (
    <p data-testid="profile-missing-barrier">No profile for this account</p>
  ),
}));

import { PractitionerAppShell } from './PractitionerAppShell';

function renderShell(pathname: string, childText = 'Page content') {
  usePathnameMock.mockReturnValue(pathname);
  return render(
    <PractitionerAppShell>
      <p data-testid="page-child">{childText}</p>
    </PractitionerAppShell>,
  );
}

describe('PractitionerAppShell', () => {
  beforeEach(() => {
    authState.session = null;
    authState.loading = true;
    authState.gate = { kind: 'signed_out' };
    usePathnameMock.mockReturnValue('/patients');
  });

  it('passes through children on public routes without practitioner chrome', () => {
    renderShell('/login');

    expect(screen.getByTestId('page-child')).toBeInTheDocument();
    expect(screen.queryByTestId('practitioner-shell')).not.toBeInTheDocument();
  });

  it('wraps signed-out private routes without practitioner chrome', () => {
    authState.loading = false;
    authState.session = null;

    renderShell('/patients');

    expect(screen.getByTestId('page-child')).toBeInTheDocument();
    expect(screen.queryByTestId('practitioner-shell')).not.toBeInTheDocument();
  });

  it('waits for the profile gate before showing practitioner chrome', () => {
    authState.loading = true;
    authState.session = { user: { email: 'clinician@example.com' } };
    authState.gate = { kind: 'profile_loading' };

    renderShell('/patients');

    expect(screen.getByTestId('account-gate-loading')).toBeInTheDocument();
    expect(screen.queryByTestId('practitioner-shell')).not.toBeInTheDocument();
    expect(screen.queryByTestId('page-child')).not.toBeInTheDocument();
  });

  it('renders practitioner chrome when signed in as a practitioner', () => {
    authState.loading = false;
    authState.session = { user: { email: 'clinician@example.com' } };
    authState.gate = {
      kind: 'practitioner',
      appRole: 'practitioner',
      hasMfaAssuranceAal2: true,
    };

    renderShell('/patients');

    expect(screen.getByTestId('practitioner-shell')).toBeInTheDocument();
    expect(screen.getByTestId('practitioner-side-nav')).toBeInTheDocument();
    expect(screen.getByTestId('page-child')).toBeInTheDocument();
  });

  it('shows a patient wrong-account message instead of the practitioner app', () => {
    authState.loading = false;
    authState.session = { user: { email: 'patient@example.com' } };
    authState.gate = { kind: 'wrong_app_role', appRole: 'patient' };

    renderShell('/patients');

    expect(screen.getByTestId('user-wrong-account')).toHaveTextContent(
      /patient signed into the practitioner app/i,
    );
    expect(screen.queryByTestId('practitioner-shell')).not.toBeInTheDocument();
    expect(
      screen.queryByTestId('practitioner-side-nav'),
    ).not.toBeInTheDocument();
    expect(screen.queryByTestId('page-child')).not.toBeInTheDocument();
  });

  it('fails closed when the profile cannot be loaded', () => {
    authState.loading = false;
    authState.session = { user: { email: 'user@example.com' } };
    authState.gate = {
      kind: 'profile_error',
      error: new Error('network'),
    };

    renderShell('/patients');

    expect(screen.getByTestId('profile-error-barrier')).toBeInTheDocument();
    expect(screen.queryByTestId('practitioner-shell')).not.toBeInTheDocument();
  });
});
