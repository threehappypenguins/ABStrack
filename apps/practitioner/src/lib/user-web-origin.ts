/** Canonical production origin for user web. */
export const PRODUCTION_USER_WEB_ORIGIN = 'https://abstrack.org';

/**
 * Resolves the user-web origin for cross-app redirects from practitioner web.
 * Prefer `NEXT_PUBLIC_USER_WEB_ORIGIN` when set (local, staging, or production).
 *
 * Access uses static `process.env.NEXT_PUBLIC_USER_WEB_ORIGIN` so Next.js can
 * inline the value into the browser bundle.
 *
 * @returns Origin without trailing slash (e.g. `https://abstrack.org`).
 */
export function getUserWebOrigin(): string {
  const fromEnv = process.env.NEXT_PUBLIC_USER_WEB_ORIGIN?.trim();
  if (fromEnv) {
    return fromEnv.replace(/\/$/, '');
  }
  if (process.env.NODE_ENV === 'production') {
    return PRODUCTION_USER_WEB_ORIGIN;
  }
  return 'http://localhost:3000';
}

/**
 * User-web sign-in URL used after a patient or caretaker logs out of practitioner web.
 *
 * @returns Absolute `/login` URL on the user-web origin.
 */
export function getUserWebLoginUrl(): string {
  return `${getUserWebOrigin()}/login`;
}

/**
 * Allowlisted post-logout destinations for practitioner web.
 *
 * @param redirectTo - Candidate path or absolute URL after sign-out.
 * @returns `/login` on practitioner web, or the user-web login URL when that exact URL is requested.
 */
export function resolvePractitionerLogoutRedirect(
  redirectTo?: string | null,
): string {
  if (redirectTo === getUserWebLoginUrl()) {
    return redirectTo;
  }
  return '/login';
}
