'use client';

import { ACCOUNT_ACTIONS_SURFACE_CLASS } from '@abstrack/ui-web';
import { useState } from 'react';
import { useAuth } from '@/lib/auth-provider';
import { userSignOut, userSignOutOnServer } from '@/lib/user-mfa-device-trust';

/**
 * Sign-out control that preserves MFA device trust when the user opted in for 30 days
 * (soft sign-out clears browser session only; full logout revokes server tokens).
 *
 * @param props - Optional post-logout destination.
 * @param props.redirectTo - Allowlisted URL after sign-out; defaults to user-web `/login`.
 * @param props.endSessionOnServer - When true, POST `/api/auth/logout` so auth cookies are
 *   cleared before leaving this origin (required when redirecting to practitioner web).
 * @returns Log out button for the authenticated shell.
 */
export function WebSignOutButton({
  redirectTo,
  endSessionOnServer = false,
}: {
  redirectTo?: string;
  endSessionOnServer?: boolean;
} = {}) {
  const { supabase } = useAuth();
  const [loading, setLoading] = useState(false);

  return (
    <button
      type="button"
      disabled={loading}
      className={ACCOUNT_ACTIONS_SURFACE_CLASS}
      onClick={() => {
        setLoading(true);
        if (endSessionOnServer) {
          userSignOutOnServer(redirectTo);
          return;
        }
        void userSignOut(supabase, redirectTo).finally(() => {
          setLoading(false);
        });
      }}
    >
      {loading ? 'Signing out…' : 'Log out'}
    </button>
  );
}
