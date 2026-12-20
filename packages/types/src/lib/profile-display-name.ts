/** Auth `user_metadata` key for the given name collected at patient sign-up. */
export const SIGNUP_FIRST_NAME_USER_METADATA_KEY = 'first_name';

/** Auth `user_metadata` key for the family name collected at patient sign-up. */
export const SIGNUP_LAST_NAME_USER_METADATA_KEY = 'last_name';

/** Maximum characters accepted for a single name field. */
export const PROFILE_NAME_FIELD_MAX_LENGTH = 80;

export type ProfileNameFields = {
  firstName: string;
  lastName: string;
};

/**
 * Auth metadata written at patient sign-up so `handle_new_user` can set
 * `profiles.display_name` even when email confirmation delays the session.
 *
 * @param fields - First and last name from the sign-up form.
 * @returns Metadata object for `signUp` `options.data`.
 */
export function signupNameUserMetadata(
  fields: ProfileNameFields,
): Record<string, string> {
  return {
    [SIGNUP_FIRST_NAME_USER_METADATA_KEY]: fields.firstName.trim(),
    [SIGNUP_LAST_NAME_USER_METADATA_KEY]: fields.lastName.trim(),
  };
}

/**
 * Splits `profiles.display_name` into first and last name fields.
 * Uses the first whitespace-delimited token as the first name and the remainder as last name.
 *
 * @param displayName - Stored profile display name.
 * @returns Editable first/last name fields.
 */
export function splitDisplayNameIntoNameFields(
  displayName: string | null | undefined,
): ProfileNameFields {
  const trimmed = displayName?.trim() ?? '';
  if (trimmed === '') {
    return { firstName: '', lastName: '' };
  }
  const parts = trimmed.split(/\s+/);
  const firstName = parts[0] ?? '';
  const lastName = parts.slice(1).join(' ');
  return { firstName, lastName };
}

/**
 * Combines first and last name fields into the single `profiles.display_name` value.
 *
 * @param fields - Form first/last name values.
 * @returns Trimmed display name, or `null` when both fields are empty.
 */
export function combineNameFieldsIntoDisplayName(
  fields: ProfileNameFields,
): string | null {
  const firstName = fields.firstName.trim();
  const lastName = fields.lastName.trim();
  const combined = [firstName, lastName].filter(Boolean).join(' ');
  return combined === '' ? null : combined;
}

/**
 * True when a stored display name is missing or only whitespace.
 *
 * @param displayName - `profiles.display_name`.
 * @returns Whether the profile still needs a name.
 */
export function profileDisplayNameIsMissing(
  displayName: string | null | undefined,
): boolean {
  return (displayName?.trim() ?? '') === '';
}

/**
 * Validates required first and last name fields for sign-up and invite completion.
 *
 * @param fields - Form first/last name values.
 * @returns User-facing error, or `null` when both names are present and within length.
 */
export function getRequiredProfileNameValidationError(
  fields: ProfileNameFields,
): string | null {
  const firstName = fields.firstName.trim();
  const lastName = fields.lastName.trim();
  if (firstName === '' || lastName === '') {
    return 'Enter your first and last name.';
  }
  if (
    firstName.length > PROFILE_NAME_FIELD_MAX_LENGTH ||
    lastName.length > PROFILE_NAME_FIELD_MAX_LENGTH
  ) {
    return `First and last name must be ${PROFILE_NAME_FIELD_MAX_LENGTH} characters or fewer.`;
  }
  return null;
}

/**
 * Clamps a name field to {@link PROFILE_NAME_FIELD_MAX_LENGTH}.
 *
 * @param value - Raw input value.
 * @returns Value truncated to the maximum length.
 */
export function clampProfileNameFieldInput(value: string): string {
  return value.slice(0, PROFILE_NAME_FIELD_MAX_LENGTH);
}
