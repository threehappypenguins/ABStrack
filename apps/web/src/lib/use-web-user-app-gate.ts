'use client';

import {
  fetchProfileByUserId,
  resolveUserAppGate,
  type UserAppGate,
} from '@abstrack/supabase';
import { useEffect, useState } from 'react';

import { useAuth } from '@/lib/auth-provider';

/**
 * Maps a PostgREST or unknown profile failure to an {@link Error}.
 *
 * @param error - Query error from {@link fetchProfileByUserId}.
 * @returns Error instance for {@link resolveUserAppGate}.
 */
function toProfileError(error: unknown): Error {
  if (error instanceof Error) {
    return error;
  }
  if (
    typeof error === 'object' &&
    error !== null &&
    'message' in error &&
    typeof (error as { message: unknown }).message === 'string'
  ) {
    return new Error((error as { message: string }).message);
  }
  return new Error('Profile request failed');
}

/**
 * Loads `profiles.app_role` for the signed-in user and resolves the user-web app gate.
 *
 * Routing uses Postgres `app_role` only (see `docs/AUTH_CLAIM_CONTRACT.md`). Practitioners
 * receive `wrong_app_role` so the patient/caretaker shell is not shown.
 *
 * @returns Discriminated {@link UserAppGate} for {@link WebAppShell}.
 */
export function useWebUserAppGate(): UserAppGate {
  const { session, loading: authLoading, supabase } = useAuth();
  const userId =
    session?.user?.id != null && session.user.id !== ''
      ? session.user.id
      : null;
  const [profile, setProfile] = useState<
    { app_role: string } | null | undefined
  >(undefined);
  const [profileError, setProfileError] = useState<Error | null>(null);
  /** User id that {@link profile} / {@link profileError} belong to; `null` when signed out. */
  const [profileUserId, setProfileUserId] = useState<string | null>(null);

  useEffect(() => {
    if (authLoading) {
      return;
    }
    if (userId == null) {
      setProfile(undefined);
      setProfileError(null);
      setProfileUserId(null);
      return;
    }

    let cancelled = false;
    setProfile(undefined);
    setProfileError(null);
    setProfileUserId(userId);

    const loadProfile = async () => {
      const { data, error } = await fetchProfileByUserId(supabase, userId);
      if (cancelled) {
        return;
      }
      if (error) {
        setProfileError(toProfileError(error));
        setProfile(null);
        setProfileUserId(userId);
        return;
      }
      if (data == null) {
        setProfile(null);
        setProfileUserId(userId);
        return;
      }
      setProfile({ app_role: data.app_role });
      setProfileUserId(userId);
    };

    void loadProfile();

    return () => {
      cancelled = true;
    };
  }, [authLoading, supabase, userId]);

  if (authLoading) {
    return { kind: 'profile_loading' };
  }

  // Session user can change before the profile effect runs; never reuse the previous role.
  const profileMatchesSession = userId != null && profileUserId === userId;

  if (userId != null && !profileMatchesSession) {
    return { kind: 'profile_loading' };
  }

  return resolveUserAppGate({
    hasSession: userId != null,
    profile: userId == null ? undefined : profile,
    profileError: profileMatchesSession ? profileError : null,
  });
}
