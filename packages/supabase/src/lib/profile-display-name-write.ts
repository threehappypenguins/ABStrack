import type { AbstrackSupabaseClient } from './supabase-client-type.js';

/** Result when a profile display-name write cannot complete. */
export type UpdateOwnProfileDisplayNameResult =
  { ok: true } | { ok: false; message: string; cause?: string };

const PROFILE_DISPLAY_NAME_SAVE_ERROR = 'Unable to save your name. Try again.';

/**
 * Updates `profiles.display_name` for the signed-in user's own row.
 *
 * @param client - Supabase client with the user's session.
 * @param userId - `auth.users.id`.
 * @param displayName - Combined display name, or `null` to clear.
 * @returns Success or a safe UI error message.
 */
export async function updateOwnProfileDisplayName(
  client: AbstrackSupabaseClient,
  userId: string,
  displayName: string | null,
): Promise<UpdateOwnProfileDisplayNameResult> {
  const trimmedUserId = userId.trim();
  if (trimmedUserId === '') {
    return { ok: false, message: 'Missing user id.' };
  }

  const { error } = await client
    .from('profiles')
    .update({ display_name: displayName })
    .eq('id', trimmedUserId);

  if (error) {
    const cause = error.message?.trim();
    return {
      ok: false,
      message: PROFILE_DISPLAY_NAME_SAVE_ERROR,
      cause: cause === '' ? undefined : cause,
    };
  }

  return { ok: true };
}
