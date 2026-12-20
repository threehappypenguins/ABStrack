import React, { useState } from 'react';
import {
  signUpWithEmailPassword,
  ensurePatientProfileRow,
} from '@abstrack/supabase';
import {
  combineNameFieldsIntoDisplayName,
  getRequiredProfileNameValidationError,
  signupNameUserMetadata,
} from '@abstrack/types';
import { getMobileSupabaseClient } from '../../lib/supabase-wiring';
import { AuthForm } from '../components/AuthForm';
import {
  mapAuthError,
  validateEmailPassword,
  validateSignupPassword,
} from '../auth-helpers';

/**
 * Patient self-service sign-up on mobile.
 *
 * @param props.onGoToLogin - Navigate to the login screen.
 * @returns Sign-up screen.
 */
export function SignupScreen({ onGoToLogin }: { onGoToLogin: () => void }) {
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleSignup = async () => {
    const validationError =
      getRequiredProfileNameValidationError({ firstName, lastName }) ??
      validateEmailPassword(email, password) ??
      validateSignupPassword(password);
    if (validationError) {
      setErrorMessage(validationError);
      setStatusMessage(null);
      return;
    }

    const displayName = combineNameFieldsIntoDisplayName({
      firstName,
      lastName,
    });
    const mobileSupabase = getMobileSupabaseClient();
    setLoading(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const { data, error: authError } = await signUpWithEmailPassword(
        mobileSupabase,
        email.trim(),
        password,
        {
          data: signupNameUserMetadata({ firstName, lastName }),
        },
      );

      if (authError) {
        setErrorMessage(mapAuthError(authError.message));
      } else if (data.session && data.user?.id) {
        const ensured = await ensurePatientProfileRow(
          mobileSupabase,
          data.user.id,
          { displayName },
        );
        if (!ensured.ok) {
          setErrorMessage(
            'Account created, but we could not finish setting up your profile. Try signing in again.',
          );
        }
      } else if (!data.session) {
        setStatusMessage(
          'Account created. Check your email to confirm your account.',
        );
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unexpected authentication error';
      setErrorMessage(mapAuthError(message));
      setStatusMessage(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <AuthForm
      title="Sign up"
      firstName={firstName}
      lastName={lastName}
      email={email}
      password={password}
      loading={loading}
      errorMessage={errorMessage}
      statusMessage={statusMessage}
      submitDisabled={
        !firstName.trim() ||
        !lastName.trim() ||
        !email.trim() ||
        !password.trim()
      }
      firstNameTestId="signup-first-name"
      lastNameTestId="signup-last-name"
      emailTestId="signup-email"
      passwordTestId="signup-password"
      idleSubmitLabel="Create account"
      loadingSubmitLabel="Creating account..."
      alternateLabel="Already have an account? Login"
      onFirstNameChange={setFirstName}
      onLastNameChange={setLastName}
      onEmailChange={setEmail}
      onPasswordChange={setPassword}
      onSubmit={handleSignup}
      onAlternateAction={onGoToLogin}
    />
  );
}
