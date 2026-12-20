import {
  PRODUCTION_PRACTITIONER_WEB_ORIGIN,
  getPractitionerLoginUrl,
  getPractitionerWebOrigin,
  resolveUserWebLogoutRedirect,
} from './practitioner-web-origin';

describe('getPractitionerWebOrigin', () => {
  const prevOrigin = process.env.NEXT_PUBLIC_PRACTITIONER_WEB_ORIGIN;
  const prevNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    if (prevOrigin === undefined) {
      delete process.env.NEXT_PUBLIC_PRACTITIONER_WEB_ORIGIN;
    } else {
      process.env.NEXT_PUBLIC_PRACTITIONER_WEB_ORIGIN = prevOrigin;
    }
    process.env.NODE_ENV = prevNodeEnv;
  });

  it('uses NEXT_PUBLIC_PRACTITIONER_WEB_ORIGIN when set', () => {
    process.env.NEXT_PUBLIC_PRACTITIONER_WEB_ORIGIN =
      'https://practitioner.example.com/';
    expect(getPractitionerWebOrigin()).toBe('https://practitioner.example.com');
    expect(getPractitionerLoginUrl()).toBe(
      'https://practitioner.example.com/login',
    );
  });

  it('defaults to production origin in production when env is unset', () => {
    delete process.env.NEXT_PUBLIC_PRACTITIONER_WEB_ORIGIN;
    process.env.NODE_ENV = 'production';
    expect(getPractitionerWebOrigin()).toBe(PRODUCTION_PRACTITIONER_WEB_ORIGIN);
  });

  it('defaults to localhost practitioner port in non-production when env is unset', () => {
    delete process.env.NEXT_PUBLIC_PRACTITIONER_WEB_ORIGIN;
    process.env.NODE_ENV = 'development';
    expect(getPractitionerWebOrigin()).toBe('http://localhost:3001');
  });
});

describe('resolveUserWebLogoutRedirect', () => {
  const prevOrigin = process.env.NEXT_PUBLIC_PRACTITIONER_WEB_ORIGIN;
  const prevNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    if (prevOrigin === undefined) {
      delete process.env.NEXT_PUBLIC_PRACTITIONER_WEB_ORIGIN;
    } else {
      process.env.NEXT_PUBLIC_PRACTITIONER_WEB_ORIGIN = prevOrigin;
    }
    process.env.NODE_ENV = prevNodeEnv;
  });

  it('allows only the practitioner login URL besides user-web /login', () => {
    process.env.NODE_ENV = 'development';
    delete process.env.NEXT_PUBLIC_PRACTITIONER_WEB_ORIGIN;

    expect(resolveUserWebLogoutRedirect()).toBe('/login');
    expect(resolveUserWebLogoutRedirect('/login')).toBe('/login');
    expect(resolveUserWebLogoutRedirect('http://localhost:3001/login')).toBe(
      'http://localhost:3001/login',
    );
    expect(resolveUserWebLogoutRedirect('https://evil.example/login')).toBe(
      '/login',
    );
  });
});
