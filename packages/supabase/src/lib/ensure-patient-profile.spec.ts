import { describe, expect, it, vi } from 'vitest';
import {
  ensurePatientProfileRow,
  ensureProfileRow,
  isPostgresUniqueViolation,
} from './ensure-patient-profile.js';

describe('isPostgresUniqueViolation', () => {
  it('detects code 23505', () => {
    expect(isPostgresUniqueViolation({ code: '23505' })).toBe(true);
    expect(isPostgresUniqueViolation({ code: '42501' })).toBe(false);
  });
});

describe('ensurePatientProfileRow', () => {
  it('returns ok when profile already exists', async () => {
    const client = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: { id: 'u1', display_name: null },
              error: null,
            }),
          }),
        }),
      }),
    } as never;

    await expect(ensurePatientProfileRow(client, 'u1')).resolves.toEqual({
      ok: true,
    });
  });

  it('inserts patient profile when absent', async () => {
    const insert = vi.fn(async () => ({ error: null }));
    const client = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
        insert,
      }),
    } as never;

    const result = await ensurePatientProfileRow(client, 'u1');
    expect(result).toEqual({ ok: true });
    expect(insert).toHaveBeenCalledWith({ id: 'u1', app_role: 'patient' });
  });

  it('writes display_name when inserting a patient profile', async () => {
    const insert = vi.fn(async () => ({ error: null }));
    const client = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
        insert,
      }),
    } as never;

    const result = await ensurePatientProfileRow(client, 'u1', {
      displayName: 'Ada Lovelace',
    });
    expect(result).toEqual({ ok: true });
    expect(insert).toHaveBeenCalledWith({
      id: 'u1',
      app_role: 'patient',
      display_name: 'Ada Lovelace',
    });
  });
});

describe('ensureProfileRow', () => {
  it('inserts caretaker profile when absent', async () => {
    const insert = vi.fn(async () => ({ error: null }));
    const client = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
        insert,
      }),
    } as never;

    const result = await ensureProfileRow(client, 'u1', 'caretaker');
    expect(result).toEqual({ ok: true });
    expect(insert).toHaveBeenCalledWith({ id: 'u1', app_role: 'caretaker' });
  });

  it('returns safe message and cause when profile read fails', async () => {
    const client = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: null,
              error: {
                message: 'permission denied for table profiles',
                code: '42501',
              },
            }),
          }),
        }),
      }),
    } as never;

    await expect(ensureProfileRow(client, 'u1', 'patient')).resolves.toEqual({
      ok: false,
      message: 'Unable to load your profile. Try again in a moment.',
      cause: 'permission denied for table profiles',
    });
  });

  it('returns safe message and cause when profile insert fails', async () => {
    const client = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
        insert: async () => ({
          error: {
            message: 'new row violates row-level security policy',
            code: '42501',
          },
        }),
      }),
    } as never;

    await expect(ensureProfileRow(client, 'u1', 'caretaker')).resolves.toEqual({
      ok: false,
      message:
        'Unable to create your caretaker profile. Try again or contact support.',
      cause: 'new row violates row-level security policy',
    });
  });
});
