import { describe, expect, it } from 'vitest';
import {
  PROFILE_NAME_FIELD_MAX_LENGTH,
  clampProfileNameFieldInput,
  combineNameFieldsIntoDisplayName,
  getRequiredProfileNameValidationError,
  profileDisplayNameIsMissing,
  signupNameUserMetadata,
  splitDisplayNameIntoNameFields,
} from './profile-display-name.js';

describe('profile-display-name', () => {
  it('splits display name into first and last', () => {
    expect(splitDisplayNameIntoNameFields('Jordan Lee')).toEqual({
      firstName: 'Jordan',
      lastName: 'Lee',
    });
  });

  it('returns empty fields for null display name', () => {
    expect(splitDisplayNameIntoNameFields(null)).toEqual({
      firstName: '',
      lastName: '',
    });
  });

  it('combines trimmed name fields into display name', () => {
    expect(
      combineNameFieldsIntoDisplayName({
        firstName: '  Sam  ',
        lastName: ' Taylor ',
      }),
    ).toBe('Sam Taylor');
  });

  it('returns null when both name fields are empty', () => {
    expect(
      combineNameFieldsIntoDisplayName({ firstName: ' ', lastName: '' }),
    ).toBeNull();
  });

  it('builds signup metadata from trimmed names', () => {
    expect(
      signupNameUserMetadata({ firstName: '  Ada ', lastName: ' Lovelace ' }),
    ).toEqual({
      first_name: 'Ada',
      last_name: 'Lovelace',
    });
  });

  it('treats blank display names as missing', () => {
    expect(profileDisplayNameIsMissing(null)).toBe(true);
    expect(profileDisplayNameIsMissing('  ')).toBe(true);
    expect(profileDisplayNameIsMissing('Ada Lovelace')).toBe(false);
  });

  it('requires both first and last name', () => {
    expect(
      getRequiredProfileNameValidationError({
        firstName: 'Ada',
        lastName: '',
      }),
    ).toBe('Enter your first and last name.');
    expect(
      getRequiredProfileNameValidationError({
        firstName: 'Ada',
        lastName: 'Lovelace',
      }),
    ).toBeNull();
  });

  it('clamps name field input to the maximum length', () => {
    const tooLong = 'a'.repeat(PROFILE_NAME_FIELD_MAX_LENGTH + 5);
    expect(clampProfileNameFieldInput(tooLong)).toHaveLength(
      PROFILE_NAME_FIELD_MAX_LENGTH,
    );
  });
});
