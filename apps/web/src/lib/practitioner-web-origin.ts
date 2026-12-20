/** Canonical production origin for practitioner web. */
export const PRODUCTION_PRACTITIONER_WEB_ORIGIN =
  'https://practitioner.abstrack.org';

/**
 * Resolves the practitioner-web origin for cross-app redirects from user web.
 * Prefer `NEXT_PUBLIC_PRACTITIONER_WEB_ORIGIN` when set (local, staging, or production).
 *
 * Access uses static `process.env.NEXT_PUBLIC_PRACTITIONER_WEB_ORIGIN` so Next.js can
 * inline the value into the browser bundle.
 *
 * @returns Origin without trailing slash (e.g. `https://practitioner.abstrack.org`).
 */
export function getPractitionerWebOrigin(): string {
  const fromEnv = process.env.NEXT_PUBLIC_PRACTITIONER_WEB_ORIGIN?.trim();
  if (fromEnv) {
    return fromEnv.replace(/\/$/, '');
  }
  if (process.env.NODE_ENV === 'production') {
    return PRODUCTION_PRACTITIONER_WEB_ORIGIN;
  }
  return 'http://localhost:3001';
}

/**
 * Practitioner sign-in URL used after a practitioner logs out of user web.
 *
 * @returns Absolute `/login` URL on the practitioner origin.
 */
export function getPractitionerLoginUrl(): string {
  return `${getPractitionerWebOrigin()}/login`;
}

/**
 * Allowlisted post-logout destinations for user web.
 *
 * @param redirectTo - Candidate path or absolute URL after sign-out.
 * @returns `/login` on user web, or the practitioner login URL when that exact URL is requested.
 */
export function resolveUserWebLogoutRedirect(
  redirectTo?: string | null,
): string {
  if (redirectTo === getPractitionerLoginUrl()) {
    return redirectTo;
  }
  return '/login';
}
