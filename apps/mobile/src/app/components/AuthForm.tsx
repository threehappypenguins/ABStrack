import React, { useRef } from 'react';
import {
  Pressable,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import { ScreenShell } from './ScreenShell';
import { nw } from '../theme/app-nativewind-classes';
import { clampProfileNameFieldInput } from '@abstrack/types';

export type AuthFormProps = {
  title: string;
  email: string;
  password: string;
  loading: boolean;
  errorMessage: string | null;
  statusMessage?: string | null;
  submitDisabled?: boolean;
  emailTestId: string;
  passwordTestId: string;
  idleSubmitLabel: string;
  loadingSubmitLabel: string;
  alternateLabel: string;
  tertiaryLabel?: string;
  firstName?: string;
  lastName?: string;
  firstNameTestId?: string;
  lastNameTestId?: string;
  onFirstNameChange?: (value: string) => void;
  onLastNameChange?: (value: string) => void;
  onEmailChange: (value: string) => void;
  onPasswordChange: (value: string) => void;
  onSubmit: () => void;
  onAlternateAction: () => void;
  onTertiaryAction?: () => void;
};

const inputClassName = `min-h-[52px] rounded-lg px-3 py-2.5 text-base ${nw.input}`;

/**
 * Shared email/password form for login and sign-up. Sign-up also collects first and last name.
 *
 * @param props - Field values, labels, and handlers.
 * @returns Auth form.
 */
export function AuthForm({
  title,
  email,
  password,
  loading,
  errorMessage,
  statusMessage,
  submitDisabled,
  emailTestId,
  passwordTestId,
  idleSubmitLabel,
  loadingSubmitLabel,
  alternateLabel,
  tertiaryLabel,
  firstName,
  lastName,
  firstNameTestId,
  lastNameTestId,
  onFirstNameChange,
  onLastNameChange,
  onEmailChange,
  onPasswordChange,
  onSubmit,
  onAlternateAction,
  onTertiaryAction,
}: AuthFormProps) {
  const lastNameInputRef = useRef<TextInputInstance>(null);
  const emailInputRef = useRef<TextInputInstance>(null);
  const passwordInputRef = useRef<TextInputInstance>(null);
  const collectName =
    typeof firstName === 'string' &&
    typeof lastName === 'string' &&
    typeof onFirstNameChange === 'function' &&
    typeof onLastNameChange === 'function';
  const primaryDisabled = loading || Boolean(submitDisabled);
  const handleSubmit = () => {
    if (primaryDisabled) {
      return;
    }

    onSubmit();
  };

  return (
    <ScreenShell>
      <Text className={`text-[22px] font-semibold ${nw.textInk}`}>{title}</Text>
      {collectName ? (
        <>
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
              onFirstNameChange(clampProfileNameFieldInput(value))
            }
            placeholder="First name"
            className={inputClassName}
            accessibilityLabel="First name"
            accessibilityHint="Enter your first name"
            returnKeyType="next"
            blurOnSubmit={false}
            onSubmitEditing={() => lastNameInputRef.current?.focus()}
            testID={firstNameTestId}
          />
          <Text className={`text-base font-semibold ${nw.textInk}`}>
            Last name
          </Text>
          <TextInput
            ref={lastNameInputRef}
            autoCapitalize="words"
            autoComplete="family-name"
            autoCorrect={false}
            textContentType="familyName"
            value={lastName}
            onChangeText={(value) =>
              onLastNameChange(clampProfileNameFieldInput(value))
            }
            placeholder="Last name"
            className={inputClassName}
            accessibilityLabel="Last name"
            accessibilityHint="Enter your last name"
            returnKeyType="next"
            blurOnSubmit={false}
            onSubmitEditing={() => emailInputRef.current?.focus()}
            testID={lastNameTestId}
          />
        </>
      ) : null}
      <Text className={`text-base font-semibold ${nw.textInk}`}>Email</Text>
      <TextInput
        ref={emailInputRef}
        autoCapitalize="none"
        autoComplete="email"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="emailAddress"
        value={email}
        onChangeText={onEmailChange}
        placeholder="you@example.com"
        className={inputClassName}
        accessibilityLabel="Email address"
        accessibilityHint="Enter your account email"
        returnKeyType="next"
        blurOnSubmit={false}
        onSubmitEditing={() => passwordInputRef.current?.focus()}
        testID={emailTestId}
      />
      <Text className={`text-base font-semibold ${nw.textInk}`}>Password</Text>
      <TextInput
        ref={passwordInputRef}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="password"
        textContentType="password"
        value={password}
        onChangeText={onPasswordChange}
        placeholder="Password"
        className={inputClassName}
        accessibilityLabel="Password"
        accessibilityHint="Enter your account password"
        returnKeyType="done"
        onSubmitEditing={handleSubmit}
        testID={passwordTestId}
      />

      {errorMessage ? (
        <Text className={`text-sm ${nw.textError}`} accessibilityRole="alert">
          {errorMessage}
        </Text>
      ) : null}

      {statusMessage ? (
        <Text className={`text-sm ${nw.textInfo}`} accessibilityRole="alert">
          {statusMessage}
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={loading ? loadingSubmitLabel : idleSubmitLabel}
        onPress={handleSubmit}
        disabled={primaryDisabled}
        className={`min-h-[52px] items-center justify-center rounded-[10px] px-4 ${nw.btnPrimary} ${primaryDisabled ? 'opacity-60' : ''}`}
      >
        <Text className={`text-lg font-bold ${nw.textOnPrimary}`}>
          {loading ? loadingSubmitLabel : idleSubmitLabel}
        </Text>
      </Pressable>

      <View className="h-2" />
      {tertiaryLabel && onTertiaryAction ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tertiaryLabel}
          onPress={onTertiaryAction}
          disabled={loading}
          className="min-h-8 items-center justify-center"
        >
          <Text
            className={`text-center text-[15px] font-medium ${nw.textPrimary}`}
          >
            {tertiaryLabel}
          </Text>
        </Pressable>
      ) : null}
      {tertiaryLabel && onTertiaryAction ? <View className="h-2" /> : null}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={alternateLabel}
        onPress={onAlternateAction}
        disabled={loading}
        className={`min-h-[52px] items-center justify-center rounded-[10px] px-4 ${nw.btnSecondary}`}
      >
        <Text
          className={`text-center text-[17px] font-semibold ${nw.textPrimary}`}
        >
          {alternateLabel}
        </Text>
      </Pressable>
    </ScreenShell>
  );
}
