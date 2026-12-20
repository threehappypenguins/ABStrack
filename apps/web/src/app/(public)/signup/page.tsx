'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAnnounce } from '@abstrack/ui/a11y-web';
import {
  clampProfileNameFieldInput,
  combineNameFieldsIntoDisplayName,
  getRequiredProfileNameValidationError,
  signupNameUserMetadata,
} from '@abstrack/types';
import { createBrowserClient } from '@/lib/supabase/browser-client';
import {
  signUpWithEmailPassword,
  ensurePatientProfileRow,
} from '@abstrack/supabase';
import {
  USER_PASSWORD_SET_USER_METADATA_KEY,
  clampAuthPasswordInput,
  getAuthPasswordValidationError,
} from '@/lib/user-password-sign-in';
import { PUBLIC_PAGE_CENTER_CLASS } from '@/components/app-shell/public-page-layout-classes';

const NAME_INPUT_CLASS =
  'mt-1 block w-full rounded-md border border-app-border bg-app-bg px-3 py-2 text-app-ink shadow-sm focus:border-app-primary focus:outline-none focus:ring-2 focus:ring-app-ring';

/**
 * Patient self-service sign-up: first name, last name, email, and password.
 *
 * @returns Sign-up form page.
 */
export default function SignupPage() {
  const { announce } = useAnnounce();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  const showError = (message: string) => {
    setError(message);
    announce(message, { politeness: 'assertive' });
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    const nameValidationError = getRequiredProfileNameValidationError({
      firstName,
      lastName,
    });
    if (nameValidationError) {
      showError(nameValidationError);
      setLoading(false);
      return;
    }

    const passwordValidationError = getAuthPasswordValidationError(password);
    if (passwordValidationError) {
      showError(passwordValidationError);
      setLoading(false);
      return;
    }

    if (password !== confirmPassword) {
      showError('Passwords do not match');
      setLoading(false);
      return;
    }

    const displayName = combineNameFieldsIntoDisplayName({
      firstName,
      lastName,
    });

    try {
      const supabase = createBrowserClient();
      const { data, error: authError } = await signUpWithEmailPassword(
        supabase,
        email,
        password,
        {
          data: {
            [USER_PASSWORD_SET_USER_METADATA_KEY]: true,
            ...signupNameUserMetadata({ firstName, lastName }),
          },
        },
      );

      if (authError) {
        showError(authError.message);
      } else if (data.session && data.user?.id) {
        const ensured = await ensurePatientProfileRow(supabase, data.user.id, {
          displayName,
        });
        if (!ensured.ok) {
          showError(
            'Account created, but we could not finish setting up your profile. Try signing in, or contact support.',
          );
          return;
        }
        router.push('/dashboard');
      } else {
        router.push('/dashboard');
      }
    } catch (err) {
      showError('An unexpected error occurred');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className={PUBLIC_PAGE_CENTER_CLASS}>
      <div className="w-full max-w-md rounded-2xl border border-app-border/90 bg-app-surface p-8 shadow-soft ring-1 ring-[color:var(--app-ring-slate)]">
        <h1 className="mb-6 text-center text-2xl font-bold text-app-ink">
          Sign up
        </h1>

        {error && (
          <div
            role="alert"
            className="mb-4 rounded border border-red-200 bg-red-50 p-4 text-red-700 dark:border-red-800/60 dark:bg-red-950/35 dark:text-red-200"
          >
            {error}
          </div>
        )}

        <form onSubmit={handleSignup} className="space-y-4">
          <div>
            <label
              htmlFor="firstName"
              className="block text-sm font-medium text-app-muted"
            >
              First name
            </label>
            <input
              id="firstName"
              type="text"
              autoComplete="given-name"
              value={firstName}
              onChange={(e) =>
                setFirstName(clampProfileNameFieldInput(e.target.value))
              }
              required
              className={NAME_INPUT_CLASS}
            />
          </div>

          <div>
            <label
              htmlFor="lastName"
              className="block text-sm font-medium text-app-muted"
            >
              Last name
            </label>
            <input
              id="lastName"
              type="text"
              autoComplete="family-name"
              value={lastName}
              onChange={(e) =>
                setLastName(clampProfileNameFieldInput(e.target.value))
              }
              required
              className={NAME_INPUT_CLASS}
            />
          </div>

          <div>
            <label
              htmlFor="email"
              className="block text-sm font-medium text-app-muted"
            >
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              className={NAME_INPUT_CLASS}
              placeholder="you@example.com"
            />
          </div>

          <div>
            <label
              htmlFor="password"
              className="block text-sm font-medium text-app-muted"
            >
              Password
            </label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              value={password}
              onChange={(e) =>
                setPassword(clampAuthPasswordInput(e.target.value))
              }
              required
              className={NAME_INPUT_CLASS}
              placeholder="••••••••"
            />
          </div>

          <div>
            <label
              htmlFor="confirmPassword"
              className="block text-sm font-medium text-app-muted"
            >
              Confirm Password
            </label>
            <input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) =>
                setConfirmPassword(clampAuthPasswordInput(e.target.value))
              }
              required
              className={NAME_INPUT_CLASS}
              placeholder="••••••••"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-md bg-app-primary-solid px-4 py-2 text-app-on-primary-solid transition hover:brightness-105 disabled:opacity-50"
          >
            {loading ? 'Signing up...' : 'Sign up'}
          </button>
        </form>

        <p className="mt-4 text-center text-sm text-app-muted">
          Already have an account?{' '}
          <a href="/login" className="text-app-primary hover:underline">
            Login
          </a>
        </p>
      </div>
    </div>
  );
}
