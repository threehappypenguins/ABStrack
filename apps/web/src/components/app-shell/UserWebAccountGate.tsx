'use client';

import { useEffect, useRef } from 'react';

import { WebSignOutButton } from '@/components/auth/WebSignOutButton';
import { ThemeMenu } from '@/components/theme/ThemeMenu';
import { getPractitionerLoginUrl } from '@/lib/practitioner-web-origin';

/**
 * Full-page status while the signed-in user's `profiles.app_role` is loading.
 *
 * @returns Busy status region.
 */
export function UserWebAccountGateLoading() {
  return (
    <div
      className="app-grid-background flex min-h-svh min-w-0 flex-col items-center justify-center px-4 py-12"
      role="status"
      aria-busy="true"
      aria-live="polite"
    >
      <p className="text-center text-sm text-app-muted">
        Checking account access…
      </p>
    </div>
  );
}

/**
 * Blocks the patient/caretaker web app when a practitioner is signed in, or when the
 * profile cannot be loaded. Provides a keyboard-reachable log out control.
 *
 * @param props - Barrier copy.
 * @param props.title - Visible heading.
 * @param props.description - Visible explanation.
 * @param props.redirectTo - Optional allowlisted destination after log out.
 * @param props.endSessionOnServer - When true, clear auth cookies on the server before redirect.
 * @returns Alert region with log out.
 */
export function UserWebAccountGateBarrier({
  title,
  description,
  redirectTo,
  endSessionOnServer = false,
}: {
  title: string;
  description: string;
  redirectTo?: string;
  endSessionOnServer?: boolean;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    queueMicrotask(() => {
      headingRef.current?.focus();
    });
  }, []);

  return (
    <div className="app-grid-background flex min-h-svh min-w-0 flex-col">
      <header className="flex items-center justify-end gap-3 px-4 py-3 sm:px-6">
        <ThemeMenu />
      </header>
      <main
        id="main-content"
        className="mx-auto w-full max-w-lg flex-1 px-4 py-12 sm:px-6"
        role="alert"
        aria-labelledby="user-web-account-gate-heading"
      >
        <h1
          id="user-web-account-gate-heading"
          ref={headingRef}
          tabIndex={-1}
          className="text-xl font-semibold text-app-ink"
        >
          {title}
        </h1>
        <p className="mt-3 text-sm text-app-muted">{description}</p>
        <div className="mt-6">
          <WebSignOutButton
            redirectTo={redirectTo}
            endSessionOnServer={endSessionOnServer}
          />
        </div>
      </main>
    </div>
  );
}

/**
 * Message shown when a practitioner session is used on the patient/caretaker web app.
 *
 * @returns Wrong-account barrier.
 */
export function UserWebPractitionerWrongAccountBarrier() {
  return (
    <UserWebAccountGateBarrier
      title="Wrong account for this app"
      description="You're a practitioner signed into the patient web app. You need to log out, then use the practitioner app."
      redirectTo={getPractitionerLoginUrl()}
      endSessionOnServer
    />
  );
}

/**
 * Fail-closed barrier when `profiles.app_role` cannot be loaded.
 *
 * @returns Profile-error barrier.
 */
export function UserWebProfileErrorBarrier() {
  return (
    <UserWebAccountGateBarrier
      title="Could not load your profile"
      description="Something went wrong while loading your account. Log out and sign in again. If this keeps happening, try again later."
    />
  );
}
