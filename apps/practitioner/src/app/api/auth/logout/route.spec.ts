import { createSupabaseServerClient } from '@abstrack/supabase/server';
import { POST } from './route';
import type { NextRequest } from 'next/server';

jest.mock('@abstrack/supabase/server', () => ({
  createSupabaseServerClient: jest.fn(),
}));

jest.mock('next/server', () => ({
  NextResponse: {
    json: jest.fn((body: unknown, init?: { status?: number }) => ({
      type: 'json',
      body,
      status: init?.status ?? 200,
    })),
    redirect: jest.fn((url: URL, status?: number) => ({
      type: 'redirect',
      location: url.toString(),
      status,
      cookies: { set: jest.fn() },
    })),
  },
}));

const mockedCreate = jest.mocked(createSupabaseServerClient);

describe('POST /api/auth/logout', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedCreate.mockReturnValue({
      auth: {
        signOut: jest.fn().mockResolvedValue(undefined),
      },
    } as never);
  });

  it('returns 403 and does not sign out when Origin is wrong', async () => {
    const request = {
      url: 'https://practitioner.example.com/api/auth/logout',
      headers: new Headers({
        Origin: 'https://evil.example',
      }),
      cookies: { getAll: jest.fn(() => []) },
    } as unknown as NextRequest;

    const response = await POST(request);

    expect(response).toEqual(
      expect.objectContaining({ type: 'json', status: 403 }),
    );
    expect(mockedCreate).not.toHaveBeenCalled();
  });

  it('redirects and signs out when Origin matches', async () => {
    const signOut = jest.fn().mockResolvedValue(undefined);
    mockedCreate.mockReturnValue({
      auth: { signOut },
    } as never);

    const request = {
      url: 'https://practitioner.example.com/api/auth/logout',
      headers: new Headers({
        Origin: 'https://practitioner.example.com',
      }),
      cookies: { getAll: jest.fn(() => []) },
      nextUrl: { searchParams: new URLSearchParams() },
    } as unknown as NextRequest;

    const response = await POST(request);

    expect(mockedCreate).toHaveBeenCalled();
    expect(signOut).toHaveBeenCalledWith(undefined);
    expect(response).toEqual(
      expect.objectContaining({
        type: 'redirect',
        status: 303,
        location: expect.stringContaining('/login'),
      }),
    );
  });

  it('passes global scope when requested', async () => {
    const signOut = jest.fn().mockResolvedValue(undefined);
    mockedCreate.mockReturnValue({
      auth: { signOut },
    } as never);

    const request = {
      url: 'https://practitioner.example.com/api/auth/logout?scope=global',
      headers: new Headers({
        Origin: 'https://practitioner.example.com',
      }),
      cookies: { getAll: jest.fn(() => []) },
      nextUrl: { searchParams: new URLSearchParams('scope=global') },
    } as unknown as NextRequest;

    await POST(request);

    expect(signOut).toHaveBeenCalledWith({ scope: 'global' });
  });

  it('redirects to the user-web login URL when next is allowlisted', async () => {
    const prevOrigin = process.env.NEXT_PUBLIC_USER_WEB_ORIGIN;
    process.env.NEXT_PUBLIC_USER_WEB_ORIGIN = 'http://localhost:3000';
    const signOut = jest.fn().mockResolvedValue(undefined);
    mockedCreate.mockReturnValue({
      auth: { signOut },
    } as never);

    const request = {
      url:
        'https://practitioner.example.com/api/auth/logout?next=' +
        encodeURIComponent('http://localhost:3000/login'),
      headers: new Headers({
        Origin: 'https://practitioner.example.com',
      }),
      cookies: { getAll: jest.fn(() => []) },
      nextUrl: new URL(
        'https://practitioner.example.com/api/auth/logout?next=' +
          encodeURIComponent('http://localhost:3000/login'),
      ),
    } as unknown as NextRequest;

    const response = await POST(request);

    expect(signOut).toHaveBeenCalledWith(undefined);
    expect(response).toEqual(
      expect.objectContaining({
        type: 'redirect',
        status: 303,
        location: 'http://localhost:3000/login',
      }),
    );

    if (prevOrigin === undefined) {
      delete process.env.NEXT_PUBLIC_USER_WEB_ORIGIN;
    } else {
      process.env.NEXT_PUBLIC_USER_WEB_ORIGIN = prevOrigin;
    }
  });

  it('ignores a next URL that is not the user-web login page', async () => {
    const prevOrigin = process.env.NEXT_PUBLIC_USER_WEB_ORIGIN;
    process.env.NEXT_PUBLIC_USER_WEB_ORIGIN = 'http://localhost:3000';
    const signOut = jest.fn().mockResolvedValue(undefined);
    mockedCreate.mockReturnValue({
      auth: { signOut },
    } as never);

    const request = {
      url:
        'https://practitioner.example.com/api/auth/logout?next=' +
        encodeURIComponent('https://evil.example/login'),
      headers: new Headers({
        Origin: 'https://practitioner.example.com',
      }),
      cookies: { getAll: jest.fn(() => []) },
      nextUrl: new URL(
        'https://practitioner.example.com/api/auth/logout?next=' +
          encodeURIComponent('https://evil.example/login'),
      ),
    } as unknown as NextRequest;

    const response = await POST(request);

    expect(response).toEqual(
      expect.objectContaining({
        type: 'redirect',
        status: 303,
        location: expect.stringContaining('/login'),
      }),
    );
    expect(
      (response as unknown as { location: string }).location,
    ).not.toContain('evil.example');

    if (prevOrigin === undefined) {
      delete process.env.NEXT_PUBLIC_USER_WEB_ORIGIN;
    } else {
      process.env.NEXT_PUBLIC_USER_WEB_ORIGIN = prevOrigin;
    }
  });
});
