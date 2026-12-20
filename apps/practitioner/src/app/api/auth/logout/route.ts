import { createSupabaseServerClient } from '@abstrack/supabase/server';
import { NextRequest, NextResponse } from 'next/server';
import { getSameOriginLogoutPostFailure } from '@/lib/same-origin-logout-post';
import { resolvePractitionerLogoutRedirect } from '@/lib/user-web-origin';

/**
 * Signs out the current practitioner session and clears auth cookies (full Supabase sign-out).
 * Supports optional `?scope=global` to revoke refresh tokens on all devices, and optional
 * allowlisted `?next=` (`/login` or the user-web `/login` URL). The MFA “trusted device” bundle
 * in `localStorage` may be stale until the next sign-in attempt clears it. Prefer the in-app
 * Log out control for trust-aware sign-out when available.
 *
 * Rejects cross-site `POST` requests (same-origin / `Sec-Fetch-Site` / `Referer` checks) before
 * mutating session state, to mitigate CSRF-driven logouts.
 *
 * @param request - Incoming request with current cookies.
 * @returns Redirect response to login, or **400** (e.g. malformed `Referer`) / **403**
 *   when same-origin validation fails — see {@link getSameOriginLogoutPostFailure}.
 */
export async function POST(request: NextRequest) {
  const csrfFailure = getSameOriginLogoutPostFailure(request);
  if (csrfFailure) {
    return NextResponse.json(
      { error: csrfFailure.error },
      { status: csrfFailure.status },
    );
  }

  const next = resolvePractitionerLogoutRedirect(
    request.nextUrl.searchParams.get('next'),
  );
  const redirectUrl =
    next === '/login' ? new URL('/login', request.url) : new URL(next);
  const response = NextResponse.redirect(redirectUrl, 303);

  const supabase = createSupabaseServerClient({
    getAll() {
      return request.cookies.getAll();
    },
    setAll(cookiesToSet, headers) {
      cookiesToSet.forEach(({ name, value, options }) => {
        response.cookies.set(name, value, options);
      });
      Object.entries(headers ?? {}).forEach(([key, value]) => {
        response.headers.set(key, value);
      });
    },
  });

  const scopeParam = request.nextUrl.searchParams.get('scope');
  const scope = scopeParam === 'global' ? 'global' : undefined;

  await supabase.auth.signOut(scope ? { scope } : undefined);

  return response;
}
