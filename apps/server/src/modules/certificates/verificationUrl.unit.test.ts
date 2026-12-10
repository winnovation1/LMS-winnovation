import { describe, expect, it } from 'vitest';
import {
  VerifyUrlConfigError,
  certificateVerifyUrl,
  describeVerifyUrlSetting,
  isLocalOnlyHost,
  resolveVerifyBaseUrl,
} from './verificationUrl.js';

const dev = (configured = '', developmentFallback = 'http://localhost:5173') => ({
  nodeEnv: 'development',
  configured,
  developmentFallback,
});
const prod = (configured = '') => ({
  nodeEnv: 'production',
  configured,
  developmentFallback: 'http://localhost:5173',
});

describe('resolveVerifyBaseUrl — production', () => {
  it('accepts a public https origin and normalises a trailing slash', () => {
    expect(resolveVerifyBaseUrl(prod('https://lms.example.org/'))).toEqual({
      baseUrl: 'https://lms.example.org',
      localOnly: false,
      source: 'configured',
    });
  });

  it('keeps a path prefix when the app is served under one', () => {
    expect(resolveVerifyBaseUrl(prod('https://example.org/lms//')).baseUrl).toBe(
      'https://example.org/lms'
    );
  });

  it('accepts an HTTPS tunnel URL', () => {
    expect(resolveVerifyBaseUrl(prod('https://abc-123.trycloudflare.com')).baseUrl).toBe(
      'https://abc-123.trycloudflare.com'
    );
  });

  it('fails clearly when it is missing — never falls back to localhost', () => {
    expect(() => resolveVerifyBaseUrl(prod(''))).toThrow(VerifyUrlConfigError);
    expect(() => resolveVerifyBaseUrl(prod('   '))).toThrow(/PUBLIC_VERIFY_BASE_URL is not set/);
  });

  it('refuses plain http', () => {
    expect(() => resolveVerifyBaseUrl(prod('http://lms.example.org'))).toThrow(/https/);
  });

  it.each([
    'https://localhost:5173',
    'https://127.0.0.1',
    'https://192.168.1.20:5173',
    'https://10.0.0.5',
    'https://172.20.1.1',
    'https://my-laptop.local',
  ])('refuses the local-only address %s', (url) => {
    expect(() => resolveVerifyBaseUrl(prod(url))).toThrow(/only works on a local machine/);
  });
});

describe('resolveVerifyBaseUrl — development', () => {
  it('falls back to CLIENT_ORIGIN and flags it as local-only', () => {
    expect(resolveVerifyBaseUrl(dev())).toEqual({
      baseUrl: 'http://localhost:5173',
      localOnly: true,
      source: 'development-fallback',
    });
  });

  it('uses http://localhost:5173 when CLIENT_ORIGIN is empty too', () => {
    expect(resolveVerifyBaseUrl(dev('', '')).baseUrl).toBe('http://localhost:5173');
  });

  it('allows a LAN address over http for phone testing on the same Wi-Fi', () => {
    expect(resolveVerifyBaseUrl(dev('http://192.168.1.20:5173'))).toEqual({
      baseUrl: 'http://192.168.1.20:5173',
      localOnly: true,
      source: 'configured',
    });
  });

  it('prefers the configured URL over the fallback', () => {
    expect(resolveVerifyBaseUrl(dev('https://abc.ngrok-free.app')).baseUrl).toBe(
      'https://abc.ngrok-free.app'
    );
  });
});

describe('resolveVerifyBaseUrl — malformed values (any environment)', () => {
  it.each([
    ['not a url', /not a valid URL/],
    ['ftp://lms.example.org', /must start with https/],
    ['javascript:alert(1)', /must start with https/],
    ['https://user:pass@lms.example.org', /credentials/],
    ['https://lms.example.org/?next=x', /query string/],
    ['https://lms.example.org/#top', /fragment/],
  ])('rejects %s', (value, message) => {
    expect(() => resolveVerifyBaseUrl(dev(value))).toThrow(message);
    expect(() => resolveVerifyBaseUrl(prod(value))).toThrow(VerifyUrlConfigError);
  });
});

describe('certificateVerifyUrl', () => {
  it('points at the public /verify/:token page with the existing token', () => {
    expect(certificateVerifyUrl('https://lms.example.org', 'a3f9c21b')).toBe(
      'https://lms.example.org/verify/a3f9c21b'
    );
  });

  it('encodes the token so it cannot change the path', () => {
    expect(certificateVerifyUrl('https://lms.example.org', '../x?y#z')).toBe(
      'https://lms.example.org/verify/..%2Fx%3Fy%23z'
    );
  });
});

describe('isLocalOnlyHost', () => {
  it.each(['localhost', 'app.localhost', '127.0.0.1', '::1', '[::1]', '169.254.1.1', '172.31.0.1'])(
    '%s is local-only',
    (host) => expect(isLocalOnlyHost(host)).toBe(true)
  );

  it.each(['lms.example.org', '8.8.8.8', '172.32.0.1', '11.0.0.1', 'localhost.example.org'])(
    '%s is public',
    (host) => expect(isLocalOnlyHost(host)).toBe(false)
  );
});

describe('describeVerifyUrlSetting (startup log)', () => {
  it('warns that the development fallback cannot be scanned from a phone', () => {
    expect(describeVerifyUrlSetting(dev())).toMatch(/LOCAL ONLY/);
  });

  it('says issuing is disabled when production is misconfigured', () => {
    expect(describeVerifyUrlSetting(prod(''))).toMatch(/^Certificate issuing is DISABLED/);
  });

  it('shows the resolved pattern when configured', () => {
    expect(describeVerifyUrlSetting(prod('https://lms.example.org'))).toBe(
      'Certificate QR codes → https://lms.example.org/verify/<token>.'
    );
  });
});
