import {
  PRODUCTION_USER_WEB_ORIGIN,
  getUserWebLoginUrl,
  getUserWebOrigin,
  resolvePractitionerLogoutRedirect,
} from './user-web-origin';

describe('getUserWebOrigin', () => {
  const prevOrigin = process.env.NEXT_PUBLIC_USER_WEB_ORIGIN;
  const prevNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    if (prevOrigin === undefined) {
      delete process.env.NEXT_PUBLIC_USER_WEB_ORIGIN;
    } else {
      process.env.NEXT_PUBLIC_USER_WEB_ORIGIN = prevOrigin;
    }
    process.env.NODE_ENV = prevNodeEnv;
  });

  it('uses NEXT_PUBLIC_USER_WEB_ORIGIN when set', () => {
    process.env.NEXT_PUBLIC_USER_WEB_ORIGIN = 'https://user.example.com/';
    expect(getUserWebOrigin()).toBe('https://user.example.com');
    expect(getUserWebLoginUrl()).toBe('https://user.example.com/login');
  });

  it('defaults to production origin in production when env is unset', () => {
    delete process.env.NEXT_PUBLIC_USER_WEB_ORIGIN;
    process.env.NODE_ENV = 'production';
    expect(getUserWebOrigin()).toBe(PRODUCTION_USER_WEB_ORIGIN);
  });

  it('defaults to localhost user-web port in non-production when env is unset', () => {
    delete process.env.NEXT_PUBLIC_USER_WEB_ORIGIN;
    process.env.NODE_ENV = 'development';
    expect(getUserWebOrigin()).toBe('http://localhost:3000');
  });
});

describe('resolvePractitionerLogoutRedirect', () => {
  const prevOrigin = process.env.NEXT_PUBLIC_USER_WEB_ORIGIN;
  const prevNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    if (prevOrigin === undefined) {
      delete process.env.NEXT_PUBLIC_USER_WEB_ORIGIN;
    } else {
      process.env.NEXT_PUBLIC_USER_WEB_ORIGIN = prevOrigin;
    }
    process.env.NODE_ENV = prevNodeEnv;
  });

  it('allows only the user-web login URL besides practitioner /login', () => {
    process.env.NODE_ENV = 'development';
    delete process.env.NEXT_PUBLIC_USER_WEB_ORIGIN;

    expect(resolvePractitionerLogoutRedirect()).toBe('/login');
    expect(resolvePractitionerLogoutRedirect('/login')).toBe('/login');
    expect(
      resolvePractitionerLogoutRedirect('http://localhost:3000/login'),
    ).toBe('http://localhost:3000/login');
    expect(
      resolvePractitionerLogoutRedirect('https://evil.example/login'),
    ).toBe('/login');
  });
});
