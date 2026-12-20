import React, { useRef, useState } from 'react';
import {
  Pressable,
  Text,
  TextInput,
  type TextInputInstance,
} from 'react-native';
import {
  clampProfileNameFieldInput,
  combineNameFieldsIntoDisplayName,
  getRequiredProfileNameValidationError,
} from '@abstrack/types';
import {
  ensureProfileRow,
  updateOwnProfileDisplayName,
} from '@abstrack/supabase';
import { announce } from '@abstrack/ui/native';
import { getMobileSupabaseClient } from '../../lib/supabase-wiring';
import { completeCaretakerInviteAfterAuth } from '../../lib/caretaker-invite-complete';
import { ScreenShell } from '../components/ScreenShell';
import { nw } from '../theme/app-nativewind-classes';

const inputClassName = `min-h-[52px] rounded-lg px-3 py-2.5 text-base ${nw.input}`;

/**
 * Collects caretaker first and last name after an invite deep link, then finishes linking.
 *
 * @param props.userId - Signed-in caretaker auth id.
 * @param props.onCompleted - Called after the name is saved and the invite is finalized.
 * @param props.onFailed - Called with a user-visible error when finalize fails after saving the name.
 * @returns Name collection screen.
 */
export function CaretakerInviteNameScreen({
  userId,
  onCompleted,
  onFailed,
}: {
  userId: string;
  onCompleted: () => void;
  onFailed: (message: string) => void;
}) {
  const lastNameInputRef = useRef<TextInputInstance>(null);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleSubmit = async () => {
    const validationError = getRequiredProfileNameValidationError({
      firstName,
      lastName,
    });
    if (validationError) {
      setErrorMessage(validationError);
      announce(validationError, { politeness: 'assertive' });
      return;
    }

    setLoading(true);
    setErrorMessage(null);
    const displayName = combineNameFieldsIntoDisplayName({
      firstName,
      lastName,
    });
    const supabase = getMobileSupabaseClient();
    const ensured = await ensureProfileRow(supabase, userId, 'caretaker', {
      displayName,
    });
    if (!ensured.ok) {
      setLoading(false);
      setErrorMessage(ensured.message);
      announce(ensured.message, { politeness: 'assertive' });
      return;
    }
    const saved = await updateOwnProfileDisplayName(
      supabase,
      userId,
      displayName,
    );
    if (!saved.ok) {
      setLoading(false);
      setErrorMessage(saved.message);
      announce(saved.message, { politeness: 'assertive' });
      return;
    }

    const result = await completeCaretakerInviteAfterAuth();
    setLoading(false);
    if (!result.ok) {
      onFailed(result.message);
      return;
    }
    onCompleted();
  };

  return (
    <ScreenShell>
      <Text className={`text-[22px] font-semibold ${nw.textInk}`}>
        Add your name
      </Text>
      <Text className={`text-base ${nw.textMuted}`}>
        Your patient may see this name. Enter your first and last name to finish
        joining as a caretaker.
      </Text>
      <Text className={`text-base font-semibold ${nw.textInk}`}>
        First name
      </Text>
      <TextInput
        autoCapitalize="words"
        autoComplete="given-name"
        autoCorrect={false}
        textContentType="givenName"
        value={firstName}
        onChangeText={(value) =>
          setFirstName(clampProfileNameFieldInput(value))
        }
        placeholder="First name"
        className={inputClassName}
        accessibilityLabel="First name"
        accessibilityHint="Enter your first name"
        returnKeyType="next"
        blurOnSubmit={false}
        onSubmitEditing={() => lastNameInputRef.current?.focus()}
        testID="caretaker-invite-first-name"
      />
      <Text className={`text-base font-semibold ${nw.textInk}`}>Last name</Text>
      <TextInput
        ref={lastNameInputRef}
        autoCapitalize="words"
        autoComplete="family-name"
        autoCorrect={false}
        textContentType="familyName"
        value={lastName}
        onChangeText={(value) => setLastName(clampProfileNameFieldInput(value))}
        placeholder="Last name"
        className={inputClassName}
        accessibilityLabel="Last name"
        accessibilityHint="Enter your last name"
        returnKeyType="done"
        onSubmitEditing={() => {
          void handleSubmit();
        }}
        testID="caretaker-invite-last-name"
      />
      {errorMessage ? (
        <Text className={`text-sm ${nw.textError}`} accessibilityRole="alert">
          {errorMessage}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={loading ? 'Saving name' : 'Continue'}
        onPress={() => {
          void handleSubmit();
        }}
        disabled={loading}
        className={`min-h-[52px] items-center justify-center rounded-[10px] px-4 ${nw.btnPrimary} ${loading ? 'opacity-60' : ''}`}
      >
        <Text className={`text-lg font-bold ${nw.textOnPrimary}`}>
          {loading ? 'Saving…' : 'Continue'}
        </Text>
      </Pressable>
    </ScreenShell>
  );
}
