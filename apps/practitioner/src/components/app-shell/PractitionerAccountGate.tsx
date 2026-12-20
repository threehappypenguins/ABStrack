'use client';

import type { PractitionerAppGate } from '@abstrack/supabase';
import { useEffect, useRef } from 'react';

import { PractitionerSignOutButton } from '@/components/practitioner-sign-out-button';
import { ThemeMenu } from '@/components/theme/ThemeMenu';
import { getUserWebLoginUrl } from '@/lib/user-web-origin';

type WrongAppRole = Extract<
  PractitionerAppGate,
  { kind: 'wrong_app_role' }
>['appRole'];

/**
 * Sentence describing a patient or caretaker signed into practitioner web.
 *
 * @param appRole - Profile role that is not `practitioner`.
 * @returns Barrier description for the signed-in account.
 */
export function practitionerWrongAccountDescription(
  appRole: WrongAppRole,
): string {
  const accountKind = appRole === 'caretaker' ? 'caretaker' : 'patient';
  return `You're a ${accountKind} signed into the practitioner app. You need to log out, then use the patient web app.`;
}

/**
 * Full-page status while the signed-in user's `profiles.app_role` is loading.
 *
 * @returns Busy status region.
 */
export function PractitionerAccountGateLoading() {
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
 * Blocks the practitioner web app when the signed-in account cannot use it.
 * Provides a keyboard-reachable log out control and omits practitioner navigation.
 *
 * @param props - Barrier copy.
 * @param props.title - Visible heading.
 * @param props.description - Visible explanation.
 * @param props.redirectTo - Optional allowlisted destination after log out.
 * @param props.endSessionOnServer - When true, clear auth cookies on the server before redirect.
 * @returns Alert region with log out.
 */
export function PractitionerAccountGateBarrier({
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
        aria-labelledby="practitioner-account-gate-heading"
      >
        <h1
          id="practitioner-account-gate-heading"
          ref={headingRef}
          tabIndex={-1}
          className="text-xl font-semibold text-app-ink"
        >
          {title}
        </h1>
        <p className="mt-3 text-sm text-app-muted">{description}</p>
        <div className="mt-6">
          <PractitionerSignOutButton
            redirectTo={redirectTo}
            endSessionOnServer={endSessionOnServer}
          />
        </div>
      </main>
    </div>
  );
}

/**
 * Message shown when a patient or caretaker session is used on practitioner web.
 *
 * @param props - Wrong-account details.
 * @param props.appRole - Profile role that is not `practitioner`.
 * @returns Wrong-account barrier.
 */
export function PractitionerUserWrongAccountBarrier({
  appRole,
}: {
  appRole: WrongAppRole;
}) {
  return (
    <PractitionerAccountGateBarrier
      title="Wrong account for this app"
      description={practitionerWrongAccountDescription(appRole)}
      redirectTo={getUserWebLoginUrl()}
      endSessionOnServer
    />
  );
}

/**
 * Fail-closed barrier when `profiles.app_role` cannot be loaded.
 *
 * @returns Profile-error barrier.
 */
export function PractitionerProfileErrorBarrier() {
  return (
    <PractitionerAccountGateBarrier
      title="Could not load your profile"
      description="Something went wrong while loading your account. Log out and sign in again. If this keeps happening, try again later."
    />
  );
}

/**
 * Barrier when the signed-in account has no usable practitioner profile.
 *
 * @returns Profile-missing barrier.
 */
export function PractitionerProfileMissingBarrier() {
  return (
    <PractitionerAccountGateBarrier
      title="No profile for this account"
      description="This sign-in does not have an ABStrack profile yet. Practitioner accounts must be created through the correct invitation flow."
    />
  );
}
