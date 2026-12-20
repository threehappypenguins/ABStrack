'use client';

import { useId, useState } from 'react';
import {
  clampProfileNameFieldInput,
  getRequiredProfileNameValidationError,
} from '@abstrack/types';

/** Props for {@link InviteProfileNameForm}. */
type InviteProfileNameFormProps = {
  heading: string;
  description: string;
  submitLabel: string;
  submitting: boolean;
  error: string | null;
  onSubmit: (fields: { firstName: string; lastName: string }) => void;
};

/**
 * Collects required first and last name after a caretaker opens an invite link.
 *
 * @param props - Copy, submit state, and submit handler.
 * @returns Name form.
 */
export function InviteProfileNameForm({
  heading,
  description,
  submitLabel,
  submitting,
  error,
  onSubmit,
}: InviteProfileNameFormProps) {
  const formId = useId();
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);
  const shownError = localError ?? error;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const validationError = getRequiredProfileNameValidationError({
          firstName,
          lastName,
        });
        if (validationError) {
          setLocalError(validationError);
          return;
        }
        setLocalError(null);
        onSubmit({ firstName, lastName });
      }}
      noValidate
    >
      <h2 className="text-lg font-semibold text-app-ink">{heading}</h2>
      <p className="text-sm text-app-muted">{description}</p>
      <div className="space-y-2">
        <label
          htmlFor={`${formId}-first-name`}
          className="text-sm font-medium text-app-ink"
        >
          First name
        </label>
        <input
          id={`${formId}-first-name`}
          type="text"
          autoComplete="given-name"
          value={firstName}
          onChange={(e) => {
            setLocalError(null);
            setFirstName(clampProfileNameFieldInput(e.target.value));
          }}
          required
          className="mt-1 block w-full min-h-[44px] rounded-md border border-app-border bg-app-bg px-3 py-2 text-app-ink shadow-sm focus:border-app-primary focus:outline-none focus:ring-2 focus:ring-app-ring"
        />
      </div>
      <div className="space-y-2">
        <label
          htmlFor={`${formId}-last-name`}
          className="text-sm font-medium text-app-ink"
        >
          Last name
        </label>
        <input
          id={`${formId}-last-name`}
          type="text"
          autoComplete="family-name"
          value={lastName}
          onChange={(e) => {
            setLocalError(null);
            setLastName(clampProfileNameFieldInput(e.target.value));
          }}
          required
          className="mt-1 block w-full min-h-[44px] rounded-md border border-app-border bg-app-bg px-3 py-2 text-app-ink shadow-sm focus:border-app-primary focus:outline-none focus:ring-2 focus:ring-app-ring"
        />
      </div>
      {shownError ? (
        <p role="alert" className="text-sm text-red-700 dark:text-red-300">
          {shownError}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={submitting}
        className="min-h-[44px] rounded-full bg-app-primary-solid px-5 py-3 text-center text-sm font-semibold text-app-on-primary-solid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-app-ring disabled:opacity-50"
      >
        {submitting ? 'Saving…' : submitLabel}
      </button>
    </form>
  );
}
