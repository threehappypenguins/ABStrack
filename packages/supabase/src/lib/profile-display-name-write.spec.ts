import { describe, expect, it, vi } from 'vitest';
import { updateOwnProfileDisplayName } from './profile-display-name-write.js';

describe('updateOwnProfileDisplayName', () => {
  it('updates display_name for the user', async () => {
    const eq = vi.fn(async () => ({ error: null }));
    const update = vi.fn(() => ({ eq }));
    const client = {
      from: () => ({ update }),
    } as never;

    await expect(
      updateOwnProfileDisplayName(client, 'u1', 'Ada Lovelace'),
    ).resolves.toEqual({ ok: true });
    expect(update).toHaveBeenCalledWith({ display_name: 'Ada Lovelace' });
    expect(eq).toHaveBeenCalledWith('id', 'u1');
  });

  it('returns a safe message when the update fails', async () => {
    const client = {
      from: () => ({
        update: () => ({
          eq: async () => ({
            error: { message: 'permission denied for table profiles' },
          }),
        }),
      }),
    } as never;

    await expect(
      updateOwnProfileDisplayName(client, 'u1', 'Ada Lovelace'),
    ).resolves.toEqual({
      ok: false,
      message: 'Unable to save your name. Try again.',
      cause: 'permission denied for table profiles',
    });
  });
});
