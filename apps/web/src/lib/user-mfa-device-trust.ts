/**
 * User MFA “trusted device” helpers — **browser `localStorage` only**.
 *
 * **XSS / token exposure (high impact on patient-data surfaces):** When the user opts in after
 * successful TOTP verification, we persist a JSON bundle that includes Supabase **`refresh_token`**
 * and **`access_token`**. Any successful XSS in this origin can read `localStorage`, exfiltrate those
 * secrets, and mint sessions until tokens expire or are revoked—materially larger blast radius than
 * the default Supabase session key alone.
 *
 * **Operational mitigations (required, not sufficient):** Ship a **strict Content-Security-Policy**
 * (e.g. at the CDN / edge / host; include `connect-src` for your Supabase project and websocket
 * endpoints), avoid inline script injection (`dangerouslySetInnerHTML`, unsanitized HTML), keep
 * dependencies patched, and treat XSS prevention as part of the security boundary for this
 * feature.
 *
 * **Preferred direction:** Replace this pattern with **server-managed** device trust (e.g.
 * HttpOnly, `Secure`, `SameSite` cookie holding an opaque device id + server-side validation, or a
 * short-lived scoped token exchanged only on the server). Documented at repo level in
 * `docs/SECURITY_BASELINE.md`.
 *
 * RLS and MFA fail-closed rules remain authoritative for PHI; this module is UX-only.
 *
 * **Deploy gate (fail-closed):** Device trust is **off** unless **`NEXT_PUBLIC_USER_MFA_DEVICE_TRUST`**
 * is explicitly **`true` or `1`** (case-insensitive). Unset, blank, **`false`**, **`0`**, or any other
 * value keeps the feature disabled and scrubs any stored bundle on read.
 *
 * **Production builds:** When trust is explicitly enabled, **`NEXT_PUBLIC_USER_WEB_CSP_ENFORCE`**
 * must also be **`true` at build time** so enforced CSP ships before localStorage token bundles
 * are allowed. Pair with **`USER_WEB_CSP_ENFORCE=true`** on the server/build for the CSP header
 * (see `apps/web/next.config.js`). Development may enable trust without enforced CSP for local MFA
 * testing; CSP defaults to Report-Only.
 *
 * @module user-mfa-device-trust
 */

import {
  getVerifiedAuthSession,
  isAuthSessionMissingError,
  type AbstrackSupabaseClient,
  type Session,
} from '@abstrack/supabase';
import { resolveUserWebLogoutRedirect } from './practitioner-web-origin';

type UserBrowserClient = AbstrackSupabaseClient;

/**
 * `localStorage` key for the user MFA device-trust bundle. **Bundle holds session
 * secrets** — see module warning.
 */
export const USER_MFA_TRUST_BUNDLE_STORAGE_KEY =
  'abstrack.user.mfaTrustBundle.v1';

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

/** User-selected window to skip TOTP on this browser after a successful MFA sign-in. */
export type UserMfaDeviceTrustDuration = '30_days' | '1_year';

/**
 * Absolute expiry timestamp for a device-trust bundle from the chosen duration.
 *
 * @param duration - `30_days` or `1_year`.
 * @returns Milliseconds since epoch when trust expires.
 */
export function getTrustedUntilMsForDuration(
  duration: UserMfaDeviceTrustDuration,
): number {
  const windowMs = duration === '1_year' ? ONE_YEAR_MS : THIRTY_DAYS_MS;
  return Date.now() + windowMs;
}

/**
 * Whether user MFA “trusted device” (localStorage token bundle) is allowed for this build.
 *
 * **Parsing (fail-closed):**
 * - Unset, `null`, empty/whitespace, **`false`**, **`0`**, or any other value → **disabled**.
 * - **`true` or `1`** (case-insensitive) → **enabled** when CSP rules below pass.
 *
 * **Production (`NODE_ENV === 'production'`):** trust requires **`NEXT_PUBLIC_USER_WEB_CSP_ENFORCE`**
 * **`true` at build time** in addition to the trust flag.
 *
 * @returns Whether device trust reads/writes are allowed for this process.
 *
 * **Next.js client bundles:** `NEXT_PUBLIC_*` values are substituted at build time when the key is
 * referenced as **`process.env.NEXT_PUBLIC_USER_MFA_DEVICE_TRUST`** (dot access). Bracket
 * access (`process.env['…']`) is often **not** inlined, which can leave the runtime value missing
 * and incorrectly fall back to the “unset” default — so per-environment disable would not apply.
 */
export function isUserMfaDeviceTrustEnabled(): boolean {
  let trustRaw: string | undefined;
  let cspEnforceRaw: string | undefined;
  try {
    if (typeof process !== 'undefined' && process.env != null) {
      trustRaw = process.env.NEXT_PUBLIC_USER_MFA_DEVICE_TRUST;
      cspEnforceRaw = process.env.NEXT_PUBLIC_USER_WEB_CSP_ENFORCE;
    }
  } catch {
    return false;
  }
  if (trustRaw == null || String(trustRaw).trim() === '') {
    return false;
  }
  const trustFlag = String(trustRaw).trim().toLowerCase();
  if (trustFlag !== 'true' && trustFlag !== '1') {
    return false;
  }
  const isProduction =
    typeof process !== 'undefined' && process.env?.NODE_ENV === 'production';
  if (isProduction) {
    return (
      String(cspEnforceRaw ?? '')
        .trim()
        .toLowerCase() === 'true'
    );
  }
  return true;
}

/**
 * Serialized trust bundle. **Contains long-lived session secrets** readable by any script on the
 * origin—see module warning.
 */
export type UserMfaTrustBundle = {
  userId: string;
  /**
   * Sign-in email for this account, used to correlate the bundle with the next login attempt (see
   * {@link tryRestoreTrustedMfaSession} and `saveMfaTrustBundle` merge rules when `user.email` is
   * absent on the session).
   */
  email?: string;
  refresh_token: string;
  access_token: string;
  expires_at?: number;
  /** Wall-clock time after which we stop attempting session restore (user must enter TOTP again). */
  trustedUntilMs: number;
};

function isNonEmptyTrimmedString(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

/**
 * Validates JSON parsed from {@link USER_MFA_TRUST_BUNDLE_STORAGE_KEY}. Rejects empty
 * tokens, blank `userId`, non-finite `trustedUntilMs` / `expires_at`, and malformed shapes.
 *
 * @param parsed - Value from `JSON.parse`.
 * @returns Whether the object is safe to use as a trust bundle.
 */
function isValidStoredTrustBundle(
  parsed: unknown,
): parsed is UserMfaTrustBundle {
  if (parsed === null || typeof parsed !== 'object') {
    return false;
  }
  const o = parsed as Record<string, unknown>;
  if (
    !isNonEmptyTrimmedString(o['userId']) ||
    !isNonEmptyTrimmedString(o['refresh_token']) ||
    !isNonEmptyTrimmedString(o['access_token'])
  ) {
    return false;
  }
  const trustedUntilMs = o['trustedUntilMs'];
  if (typeof trustedUntilMs !== 'number' || !Number.isFinite(trustedUntilMs)) {
    return false;
  }
  if (o['expires_at'] !== undefined) {
    const exp = o['expires_at'];
    if (typeof exp !== 'number' || !Number.isFinite(exp)) {
      return false;
    }
  }
  if (o['email'] !== undefined && !isNonEmptyTrimmedString(o['email'])) {
    return false;
  }
  return true;
}

/**
 * Removes `sb-*-auth-token` keys from `localStorage` when present. The user browser client
 * uses **`@supabase/ssr` cookie-backed sessions**; ending the session is done with
 * `auth.signOut` or `POST /api/auth/logout`. This sweep still matters because the Supabase client
 * may persist auth-related material under those keys in some cases, and {@link userSignOutEverywhere}
 * pairs it with server logout so nothing session-like is left in browser storage for this origin.
 * Swallows `localStorage` errors (blocked storage, privacy mode, quota).
 */
export function clearSupabaseBrowserAuthStorage(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    const toRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith('sb-') && key.endsWith('-auth-token')) {
        toRemove.push(key);
      }
    }
    for (const key of toRemove) {
      localStorage.removeItem(key);
    }
  } catch {
    // `localStorage` can throw when blocked or in some privacy modes (see `theme-storage.ts`).
  }
}

/**
 * Reads the MFA trust bundle from storage. Corrupt, unparseable, or invalid payloads are removed
 * so tokens are not left in `localStorage` indefinitely.
 */
function readBundle(): UserMfaTrustBundle | null {
  if (typeof window === 'undefined') {
    return null;
  }
  if (!isUserMfaDeviceTrustEnabled()) {
    try {
      window.localStorage.removeItem(USER_MFA_TRUST_BUNDLE_STORAGE_KEY);
    } catch {
      // Blocked storage — same as `clearMfaTrustBundle`.
    }
    return null;
  }
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(USER_MFA_TRUST_BUNDLE_STORAGE_KEY);
  } catch {
    return null;
  }
  if (!raw) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isValidStoredTrustBundle(parsed)) {
      clearMfaTrustBundle();
      return null;
    }
    return parsed;
  } catch {
    clearMfaTrustBundle();
    return null;
  }
}

/**
 * Reads the MFA trust bundle for callers that need metadata (e.g. `trustedUntilMs`) without
 * duplicating storage logic.
 *
 * @returns Parsed bundle or `null`.
 */
export function readMfaTrustBundle(): UserMfaTrustBundle | null {
  return readBundle();
}

/**
 * Whether a non-expired MFA device-trust bundle exists for this user (soft sign-out path).
 * Clears stored tokens when the bundle is **expired** or for a **different** user so session
 * material is not left in `localStorage` after trust has lapsed or the account changed.
 *
 * @param userId - Authenticated user id from the current session, if any.
 * @returns Whether a non-expired MFA device-trust bundle exists for this user.
 */
export function isUserMfaDeviceTrustActive(
  userId: string | undefined,
): boolean {
  if (userId == null || userId === '') {
    return false;
  }
  const bundle = readBundle();
  if (bundle === null) {
    return false;
  }
  if (bundle.userId !== userId) {
    clearMfaTrustBundle();
    return false;
  }
  if (bundle.trustedUntilMs <= Date.now()) {
    clearMfaTrustBundle();
    return false;
  }
  return true;
}

/**
 * Persists refresh/access tokens for a verified MFA session so this browser can restore AAL2
 * within the trust window. **Only call after explicit user opt-in**; see module XSS warning.
 *
 * **`user.email` may be missing** on some Supabase session payloads (for example after
 * `refreshSession` / token rotation). In that case, for the **same** `userId`, we **keep** the
 * email already stored in the bundle so the next login can still correlate storage with the
 * account (see Supabase refresh-token rotation docs).
 *
 * @param session - Active Supabase session after successful `mfa.verify`.
 * @param trustedUntilMs - Absolute expiry for the trust window (must be finite).
 */
export function saveMfaTrustBundle(
  session: Session,
  trustedUntilMs: number,
): void {
  if (typeof window === 'undefined') {
    return;
  }
  if (!isUserMfaDeviceTrustEnabled()) {
    return;
  }
  if (!Number.isFinite(trustedUntilMs)) {
    return;
  }
  if (
    session.refresh_token == null ||
    session.refresh_token === '' ||
    session.access_token == null ||
    session.access_token === ''
  ) {
    return;
  }
  const emailRaw = session.user.email;
  const emailFromSession =
    typeof emailRaw === 'string' && emailRaw.trim() !== ''
      ? emailRaw.trim()
      : undefined;

  const previous = readMfaTrustBundle();
  const email =
    emailFromSession ??
    (previous?.userId === session.user.id &&
    typeof previous.email === 'string' &&
    previous.email.trim() !== ''
      ? previous.email.trim()
      : undefined);

  const bundle: UserMfaTrustBundle = {
    userId: session.user.id,
    ...(email != null ? { email } : {}),
    refresh_token: session.refresh_token,
    access_token: session.access_token,
    expires_at: session.expires_at,
    trustedUntilMs,
  };
  try {
    window.localStorage.setItem(
      USER_MFA_TRUST_BUNDLE_STORAGE_KEY,
      JSON.stringify(bundle),
    );
  } catch {
    // Blocked or full storage; trust bundle is optional UX — session is already valid in memory.
  }
}

/**
 * Call from `onAuthStateChange` when `event === 'TOKEN_REFRESHED'`. Supabase **rotates refresh tokens**; the bundle written at MFA
 * verify time would otherwise go stale, so the next sign-in’s {@link tryRestoreTrustedMfaSession}
 * would fail and clear storage. Only updates the bundle when a trust row still exists for this user,
 * the window has not expired, and **MFA assurance is AAL2** — so password-only (AAL1) sessions never
 * overwrite a prior AAL2 bundle.
 *
 * **`readBundle()` does not drop expired rows** (only validates shape). If the stored bundle’s
 * trust window has ended, or its `userId` does not match the refreshed session, clears the bundle so
 * stale secrets are not retained until another code path runs.
 *
 * @param supabase - Browser Supabase client.
 * @param session - Session from the auth callback (null clears nothing).
 */
export async function syncMfaTrustBundleAfterTokenRefresh(
  supabase: UserBrowserClient,
  session: Session | null,
): Promise<void> {
  if (typeof window === 'undefined' || session?.user?.id == null) {
    return;
  }
  if (!isUserMfaDeviceTrustEnabled()) {
    return;
  }

  const bundle = readBundle();
  if (!bundle) {
    return;
  }
  if (bundle.userId !== session.user.id) {
    clearMfaTrustBundle();
    return;
  }
  if (bundle.trustedUntilMs <= Date.now()) {
    clearMfaTrustBundle();
    return;
  }
  if (
    session.refresh_token == null ||
    session.refresh_token === '' ||
    session.access_token == null ||
    session.access_token === ''
  ) {
    return;
  }

  const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance.error || assurance.data.currentLevel !== 'aal2') {
    return;
  }

  saveMfaTrustBundle(session, bundle.trustedUntilMs);
}

/**
 * Refreshes the browser session and syncs the MFA trust bundle when refresh tokens rotate.
 *
 * Prefer the {@link AuthProvider} `supabase` client so `onAuthStateChange('TOKEN_REFRESHED')`
 * also runs; this helper explicitly syncs the bundle for call sites that refresh after
 * `updateUser` (password change/revoke).
 *
 * @param supabase - Browser Supabase client (should be the AuthProvider instance).
 * @returns Refresh error when `auth.refreshSession` fails.
 */
export async function refreshBrowserSessionAndSyncMfaTrustBundle(
  supabase: UserBrowserClient,
): Promise<{ error: Error | null }> {
  const { data, error } = await supabase.auth.refreshSession();
  if (error) {
    return { error };
  }
  if (data.session) {
    await syncMfaTrustBundleAfterTokenRefresh(supabase, data.session);
  }
  return { error: null };
}

export function clearMfaTrustBundle(): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.removeItem(USER_MFA_TRUST_BUNDLE_STORAGE_KEY);
  } catch {
    // Same environments as `readBundle` / theme storage.
  }
}

/**
 * After a failed trust-bundle restore, re-applies the password session’s tokens so the client is
 * not left on a mismatched or half-applied session. If reversion fails or no tokens were
 * captured, signs out.
 *
 * @param supabase - Browser Supabase client.
 * @param preSessionTokens - Refresh/access pair from before `setSession(bundle)`, if any.
 * @returns Whether the password session was re-applied (`reverted`) or the client was signed out.
 */
async function revertToPreRestoreSession(
  supabase: UserBrowserClient,
  preSessionTokens: { refresh_token: string; access_token: string } | null,
): Promise<'reverted' | 'signed_out'> {
  if (
    preSessionTokens &&
    preSessionTokens.refresh_token !== '' &&
    preSessionTokens.access_token !== ''
  ) {
    const { error } = await supabase.auth.setSession({
      refresh_token: preSessionTokens.refresh_token,
      access_token: preSessionTokens.access_token,
    });
    if (!error) {
      return 'reverted';
    }
  }
  await supabase.auth.signOut();
  return 'signed_out';
}

/**
 * Clears the trust bundle after a failed apply step, reverts to the password session when possible,
 * and maps {@link revertToPreRestoreSession}’s outcome to the public union.
 */
async function finishFailedBundleRestore(
  supabase: UserBrowserClient,
  preSessionTokens: { refresh_token: string; access_token: string } | null,
): Promise<{ status: 'not_restored' } | { status: 'signed_out' }> {
  clearMfaTrustBundle();
  const revertOutcome = await revertToPreRestoreSession(
    supabase,
    preSessionTokens,
  );
  return revertOutcome === 'reverted'
    ? { status: 'not_restored' }
    : { status: 'signed_out' };
}

/**
 * Outcome of {@link tryRestoreTrustedMfaSession}.
 *
 * - **`restored`**: AAL2 session was re-established from the trust bundle; caller may skip TOTP.
 * - **`not_restored`**: No AAL2 restore (no/expired/invalid bundle, or restore failed but the
 *   password session was re-applied). The user typically remains signed in at AAL1; caller should
 *   continue MFA flow.
 * - **`signed_out`**: Auth state was cleared during failure handling (e.g. unsafe mismatch,
 *   missing session on pre-restore probes, or reversion to the password session failed).
 *   Caller must not assume a session.
 */
export type TryRestoreTrustedMfaSessionResult =
  | { status: 'restored' }
  | { status: 'not_restored' }
  | { status: 'signed_out' };

/**
 * After email/password sign-in, attempts to restore a prior AAL2 session from the trust bundle.
 * **Security:** intentionally runs only after a successful password grant so `refreshSession` does
 * not authenticate the browser before the user proves possession of the password.
 * If the stored bundle’s `userId` does not match the current password session’s user, clears the
 * bundle and returns (avoids keeping another user’s tokens after account switch).
 * Restore uses `auth.refreshSession({ refresh_token })` with the stored refresh token, not
 * `setSession({ access_token, refresh_token })` alone (see implementation comment).
 * On failure (revoked or expired tokens, **session user mismatch** after restore, assurance error,
 * **missing session** after a successful `getSession()` call, or session not at
 * **aal2**), clears the bundle and restores the pre-restore
 * password session (or signs out) so the client is not left authenticated as the wrong user. If the
 * **initial** `getSession()` user id does not match `userId`, clears the bundle and **signs out**
 * (there is no safe pre-restore token pair for the expected user).
 *
 * @param supabase - Browser Supabase client.
 * @param userId - Authenticated user id from the new password session.
 * @returns Discriminated result — see {@link TryRestoreTrustedMfaSessionResult}.
 */
export async function tryRestoreTrustedMfaSession(
  supabase: UserBrowserClient,
  userId: string,
): Promise<TryRestoreTrustedMfaSessionResult> {
  const bundle = readBundle();
  if (!bundle) {
    return { status: 'not_restored' };
  }
  if (bundle.userId !== userId) {
    clearMfaTrustBundle();
    return { status: 'not_restored' };
  }
  if (bundle.trustedUntilMs <= Date.now()) {
    clearMfaTrustBundle();
    return { status: 'not_restored' };
  }

  const preUserResult = await supabase.auth.getUser();
  if (preUserResult.error) {
    clearMfaTrustBundle();
    if (isAuthSessionMissingError(preUserResult.error)) {
      await supabase.auth.signOut();
      return { status: 'signed_out' };
    }
    return { status: 'not_restored' };
  }

  if (preUserResult.data.user?.id !== userId) {
    clearMfaTrustBundle();
    await supabase.auth.signOut();
    return { status: 'signed_out' };
  }

  const preSessionResult = await supabase.auth.getSession();
  if (preSessionResult.error) {
    clearMfaTrustBundle();
    if (isAuthSessionMissingError(preSessionResult.error)) {
      await supabase.auth.signOut();
      return { status: 'signed_out' };
    }
    return { status: 'not_restored' };
  }

  const preRestoreSession = preSessionResult.data.session;
  if (!preRestoreSession) {
    clearMfaTrustBundle();
    await supabase.auth.signOut();
    return { status: 'signed_out' };
  }

  const preSessionTokens =
    preRestoreSession.refresh_token &&
    preRestoreSession.refresh_token !== '' &&
    preRestoreSession.access_token &&
    preRestoreSession.access_token !== ''
      ? {
          refresh_token: preRestoreSession.refresh_token,
          access_token: preRestoreSession.access_token,
        }
      : null;

  /**
   * Always exchange the stored **refresh** token via the refresh endpoint — do not use
   * `setSession({ access_token, refresh_token })` alone: if the access JWT is still within expiry,
   * GoTrue **skips** `_callRefreshToken` and persists the **same** refresh token from the bundle.
   * After normal use, Supabase may have rotated that refresh token, so the stored pair is stale and
   * restore fails (and the bundle was cleared). `refreshSession({ refresh_token })` always refreshes.
   */
  const { data: refreshData, error: refreshError } =
    await supabase.auth.refreshSession({
      refresh_token: bundle.refresh_token,
    });
  if (refreshError || refreshData?.session == null) {
    return finishFailedBundleRestore(supabase, preSessionTokens);
  }

  const refreshedUserResult = await supabase.auth.getUser();
  if (
    refreshedUserResult.error ||
    refreshedUserResult.data.user?.id == null ||
    refreshedUserResult.data.user.id !== userId
  ) {
    return finishFailedBundleRestore(supabase, preSessionTokens);
  }

  const assurance = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (assurance.error) {
    return finishFailedBundleRestore(supabase, preSessionTokens);
  }
  if (assurance.data.currentLevel !== 'aal2') {
    return finishFailedBundleRestore(supabase, preSessionTokens);
  }

  const { data: verified, error: verifiedError } =
    await getVerifiedAuthSession(supabase);
  if (verifiedError || verified.session == null) {
    return finishFailedBundleRestore(supabase, preSessionTokens);
  }

  saveMfaTrustBundle(verified.session, bundle.trustedUntilMs);

  return { status: 'restored' };
}

/**
 * Full sign-out: clears the MFA trust bundle and browser `sb-*` auth storage, then POSTs to
 * `/api/auth/logout?scope=global` so the server revokes refresh tokens on all devices and clears
 * auth cookies. Prefer this on shared machines, after credential compromise, or whenever all
 * sessions must end. Navigation happens via the redirect response (this function does not return
 * in normal browsers).
 *
 * @param redirectTo - Optional allowlisted destination (`/login` or practitioner `/login`).
 */
export function userSignOutEverywhere(redirectTo?: string): void {
  if (typeof document === 'undefined') {
    return;
  }
  clearMfaTrustBundle();
  try {
    clearSupabaseBrowserAuthStorage();
  } catch {
    // ignore
  }
  const next = resolveUserWebLogoutRedirect(redirectTo);
  const logoutUrl = new URL('/api/auth/logout', window.location.origin);
  logoutUrl.searchParams.set('scope', 'global');
  if (next !== '/login') {
    logoutUrl.searchParams.set('next', next);
  }
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = `${logoutUrl.pathname}${logoutUrl.search}`;
  form.setAttribute('aria-hidden', 'true');
  form.style.display = 'none';
  document.body.appendChild(form);
  form.submit();
}

/**
 * Ends the current user-web session on the server (clears auth cookies) and follows the
 * logout redirect. Use when leaving this origin, including practitioner wrong-account logout.
 * Unlike {@link userSignOut}, this always clears cookies the practitioner app can also read
 * on `localhost` (ports are not part of cookie scope).
 *
 * @param redirectTo - Optional allowlisted destination (`/login` or practitioner `/login`).
 */
export function userSignOutOnServer(redirectTo?: string): void {
  if (typeof document === 'undefined') {
    return;
  }
  clearMfaTrustBundle();
  try {
    clearSupabaseBrowserAuthStorage();
  } catch {
    // ignore
  }
  const next = resolveUserWebLogoutRedirect(redirectTo);
  const logoutUrl = new URL('/api/auth/logout', window.location.origin);
  if (next !== '/login') {
    logoutUrl.searchParams.set('next', next);
  }
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = `${logoutUrl.pathname}${logoutUrl.search}`;
  form.setAttribute('aria-hidden', 'true');
  form.style.display = 'none';
  document.body.appendChild(form);
  form.submit();
}

/**
 * Reads `user.id` from persisted Supabase auth JSON in browser storage without calling
 * `getSession()` (avoids relying on an unverified `session.user` from the client API).
 *
 * @param supabase - Browser Supabase client.
 * @returns Non-empty user id, or `null` when storage is unavailable or unreadable.
 */
async function readUserIdFromPersistedAuthStorage(
  supabase: UserBrowserClient,
): Promise<string | null> {
  const auth = supabase.auth as unknown as {
    storage?: {
      getItem: (key: string) => Promise<string | null> | string | null;
    };
    storageKey?: string;
  };
  const { storage, storageKey } = auth;
  if (!storage?.getItem || !storageKey) {
    return null;
  }
  try {
    const raw = await storage.getItem(storageKey);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as { user?: { id?: unknown } };
    const id = parsed.user?.id;
    return typeof id === 'string' && id.trim() !== '' ? id.trim() : null;
  } catch {
    return null;
  }
}

/**
 * Resolves the current user id for soft vs full sign-out when matching the MFA trust bundle.
 * Prefers verified {@link AbstrackSupabaseClient.auth.getUser}; on failure, reads `user.id`
 * from persisted auth storage when available, then `getSession()` only if storage is missing.
 *
 * @param supabase - Browser Supabase client.
 * @returns User id string, or `null` when none can be resolved.
 */
async function resolveUserIdForMfaTrustSignOut(
  supabase: UserBrowserClient,
): Promise<string | null> {
  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (!userError) {
    const id = userData.user?.id;
    return id != null && id !== '' ? id : null;
  }
  console.warn(
    'userSignOut: getUser failed; reading user id from persisted auth storage for trust-bundle check',
    userError,
  );
  const persistedId = await readUserIdFromPersistedAuthStorage(supabase);
  if (persistedId != null) {
    return persistedId;
  }
  const auth = supabase.auth as unknown as {
    storage?: { getItem: (key: string) => unknown };
    storageKey?: string;
  };
  if (auth.storage?.getItem && auth.storageKey) {
    return null;
  }
  try {
    const { data: sessionData, error: sessionError } =
      await supabase.auth.getSession();
    if (sessionError) {
      return null;
    }
    const id = sessionData.session?.user?.id;
    return id != null && id !== '' ? id : null;
  } catch {
    return null;
  }
}

/**
 * Clears the browser auth session **without** calling GoTrue’s `POST /logout` endpoint.
 *
 * **`signOut({ scope: 'local' })` still revokes the current session’s refresh token on the server**
 * (`GoTrueClient._signOut` → `admin.signOut(jwt, scope)`). The MFA trust bundle stores a copy of
 * that refresh token; if it is revoked, `refreshSession` / restore fails on the next sign-in — the
 * “same issue” loop users saw after “soft” logout.
 *
 * This mirrors the storage half of `GoTrueClient`’s private `_removeSession` (cookie chunks via
 * `@supabase/ssr`), then navigation reloads the app with an empty session while the bundle’s token
 * remains valid until natural expiry or {@link userSignOutEverywhere}.
 *
 * @param supabase - Browser Supabase client (`createBrowserClient`).
 */
async function clearBrowserSessionWithoutServerLogout(
  supabase: UserBrowserClient,
): Promise<void> {
  const auth = supabase.auth as unknown as {
    storage?: { removeItem: (key: string) => Promise<void> };
    storageKey: string;
    userStorage?: { removeItem: (key: string) => Promise<void> };
  };
  const { storage, storageKey, userStorage } = auth;
  if (!storage?.removeItem || !storageKey) {
    throw new Error('Supabase auth storage API unavailable for soft sign-out');
  }
  await storage.removeItem(storageKey);
  await storage.removeItem(`${storageKey}-code-verifier`);
  await storage.removeItem(`${storageKey}-user`);
  if (userStorage?.removeItem) {
    await userStorage.removeItem(`${storageKey}-user`);
  }
}

/**
 * Signs the user out. If MFA device trust is still valid, clears only **browser** session storage
 * (no `POST /logout`) so the refresh token kept in the trust bundle stays valid for the next
 * visit; then navigates to the resolved logout destination. Otherwise performs a full Supabase
 * `signOut()` and clears the bundle. For a **full** server revoke while trust is active, use
 * {@link userSignOutEverywhere}.
 *
 * If the soft session clear fails, falls back to {@link userSignOutEverywhere} in the browser.
 *
 * Navigation via `location.assign` runs after soft clear or full sign-out when `window`
 * is present. Default destination is user-web `/login`. Pass the practitioner login URL to
 * leave this app after a wrong-account sign-out.
 *
 * @param supabase - Browser Supabase client.
 * @param redirectTo - Optional allowlisted destination (`/login` or practitioner `/login`).
 */
export async function userSignOut(
  supabase: UserBrowserClient,
  redirectTo?: string,
): Promise<void> {
  const next = resolveUserWebLogoutRedirect(redirectTo);
  const userId = await resolveUserIdForMfaTrustSignOut(supabase);
  const bundle = readBundle();
  const trustActiveForUser =
    userId != null &&
    bundle != null &&
    bundle.userId === userId &&
    bundle.trustedUntilMs > Date.now();

  if (trustActiveForUser) {
    try {
      await clearBrowserSessionWithoutServerLogout(supabase);
    } catch (err) {
      console.error(
        'userSignOut: soft session clear failed; falling back to full logout',
        err,
      );
      if (typeof document !== 'undefined') {
        userSignOutEverywhere(next);
      } else {
        console.error(
          'userSignOut: cannot fall back to server logout without a document.',
        );
      }
      return;
    }
    if (typeof window !== 'undefined') {
      window.location.assign(next);
    }
    return;
  }

  clearMfaTrustBundle();
  const { error: signOutError } = await supabase.auth.signOut();
  if (signOutError) {
    if (typeof document !== 'undefined') {
      userSignOutEverywhere(next);
    } else {
      console.error(
        'userSignOut: sign-out failed; cannot fall back to server logout without a document.',
        signOutError,
      );
    }
    return;
  }
  if (typeof window !== 'undefined') {
    window.location.assign(next);
  }
}

/**
 * Default trust window (30 days) for callers that do not expose duration choice.
 *
 * @returns Milliseconds since epoch when trust expires.
 */
export function getTrustedUntilMsAfterVerification(): number {
  return getTrustedUntilMsForDuration('30_days');
}
