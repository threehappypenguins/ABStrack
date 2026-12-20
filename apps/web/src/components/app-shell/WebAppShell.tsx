'use client';

import type { ReactNode } from 'react';
import { usePathname } from 'next/navigation';

import { useAuth } from '@/lib/auth-provider';
import { useWebUserAppGate } from '@/lib/use-web-user-app-gate';
import { isPublicWebPath } from '@/lib/web-public-paths';

import { AuthenticatedShell } from './AuthenticatedShell';
import {
  UserWebAccountGateLoading,
  UserWebPractitionerWrongAccountBarrier,
  UserWebProfileErrorBarrier,
} from './UserWebAccountGate';

export type WebAppShellProps = {
  children: ReactNode;
};

/**
 * User-web chrome: authenticated shell on private routes when signed in as a patient or
 * caretaker; otherwise a single grid wrapper without a `<main>` landmark (pages or
 * {@link AuthenticatedShell} supply `main-content`). Practitioners see a log-out barrier
 * instead of the patient app.
 *
 * @param props - Layout children.
 * @returns Shell, interim layout wrapper while auth resolves on private routes, account
 * gate UI, or unwrapped children on public routes.
 */
export function WebAppShell({ children }: WebAppShellProps) {
  const pathname = usePathname() ?? '/';
  const { session, loading } = useAuth();
  const gate = useWebUserAppGate();

  if (isPublicWebPath(pathname)) {
    return <>{children}</>;
  }

  if (loading || !session) {
    // Interim wrapper: signed-out private routes and client bootstrap before
    // `initialSession` hydrates. Public top nav is hidden while `loading` on private routes.
    const minHeightClass = loading
      ? 'min-h-svh'
      : 'min-h-[calc(100svh-4.5rem)]';

    return (
      <div
        className={`app-grid-background flex min-w-0 flex-col ${minHeightClass}`}
      >
        {children}
      </div>
    );
  }

  if (gate.kind === 'profile_loading' || gate.kind === 'signed_out') {
    return <UserWebAccountGateLoading />;
  }

  if (gate.kind === 'wrong_app_role') {
    return <UserWebPractitionerWrongAccountBarrier />;
  }

  if (gate.kind === 'profile_error') {
    return <UserWebProfileErrorBarrier />;
  }

  return (
    <AuthenticatedShell email={session.user.email ?? null}>
      {children}
    </AuthenticatedShell>
  );
}
