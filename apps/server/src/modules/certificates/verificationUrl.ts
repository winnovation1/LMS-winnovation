// Where certificate QR codes and verification links point.
//
// The link is `${base}/verify/${token}`: the client app's public
// /verify/:token page (read-only, calls the rate-limited
// GET /api/certificates/verify/:token). The token is the certificate's
// existing one — this module never creates or changes tokens.
//
// Configuration (apps/server env):
//   PUBLIC_VERIFY_BASE_URL  the public origin of the client app, e.g.
//                           https://lms.your-domain  (or a temporary HTTPS
//                           tunnel URL while testing on a phone)
//   PUBLIC_APP_URL          older name, still honoured if the new one is unset
//
// Production: one of them is REQUIRED and must be a public https:// origin.
// Without it, issuing (or regenerating) a certificate fails with a clear 503
// instead of printing an unusable QR code.
// Development: falls back to CLIENT_ORIGIN (normally http://localhost:5173)
// and is flagged local-only — such a QR code only opens on this computer.

export class VerifyUrlConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VerifyUrlConfigError';
  }
}

export interface VerifyBaseUrl {
  /** Normalised origin (plus optional path prefix), no trailing slash. */
  baseUrl: string;
  /** Loopback or private-network host: other devices / the internet can't open it. */
  localOnly: boolean;
  source: 'configured' | 'development-fallback';
}

export interface VerifyUrlSettings {
  nodeEnv: string;
  /** PUBLIC_VERIFY_BASE_URL ?? PUBLIC_APP_URL, '' when neither is set. */
  configured: string;
  /** Development only: CLIENT_ORIGIN. */
  developmentFallback: string;
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0']);

/** Loopback, private-LAN or .local hosts — not reachable from the public internet. */
export function isLocalOnlyHost(hostname: string): boolean {
  const host = hostname.toLowerCase();
  if (LOOPBACK_HOSTS.has(host) || host.endsWith('.localhost') || host.endsWith('.local')) {
    return true;
  }
  const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (!ipv4) return false;
  const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
  return (
    a === 10 ||
    a === 127 ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254)
  );
}

function parseBase(raw: string, name: string): URL {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new VerifyUrlConfigError(`${name} is not a valid URL: "${raw}".`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new VerifyUrlConfigError(`${name} must start with https:// (got ${url.protocol}).`);
  }
  if (url.username || url.password) {
    throw new VerifyUrlConfigError(`${name} must not contain credentials.`);
  }
  if (url.search || url.hash) {
    throw new VerifyUrlConfigError(`${name} must not contain a query string or #fragment.`);
  }
  return url;
}

function normalise(url: URL): string {
  return `${url.origin}${url.pathname}`.replace(/\/+$/, '');
}

export function resolveVerifyBaseUrl(settings: VerifyUrlSettings): VerifyBaseUrl {
  const production = settings.nodeEnv === 'production';
  const configured = settings.configured.trim();

  if (configured) {
    const url = parseBase(configured, 'PUBLIC_VERIFY_BASE_URL');
    const localOnly = isLocalOnlyHost(url.hostname);
    if (production && url.protocol !== 'https:') {
      throw new VerifyUrlConfigError(
        'PUBLIC_VERIFY_BASE_URL must use https:// in production — phones and browsers warn on plain http.'
      );
    }
    if (production && localOnly) {
      throw new VerifyUrlConfigError(
        `PUBLIC_VERIFY_BASE_URL points to ${url.hostname}, which only works on a local machine or network. Set it to the app's public https:// address.`
      );
    }
    return { baseUrl: normalise(url), localOnly, source: 'configured' };
  }

  if (production) {
    throw new VerifyUrlConfigError(
      "PUBLIC_VERIFY_BASE_URL is not set. Certificates need the client app's public https:// address for their QR codes."
    );
  }

  const fallback = parseBase(
    settings.developmentFallback || 'http://localhost:5173',
    'CLIENT_ORIGIN'
  );
  return {
    baseUrl: normalise(fallback),
    localOnly: isLocalOnlyHost(fallback.hostname),
    source: 'development-fallback',
  };
}

/** The public verification link for an existing certificate token. */
export function certificateVerifyUrl(baseUrl: string, token: string): string {
  return `${baseUrl}/verify/${encodeURIComponent(token)}`;
}

/** One-line description for the startup log. */
export function describeVerifyUrlSetting(settings: VerifyUrlSettings): string {
  try {
    const resolved = resolveVerifyBaseUrl(settings);
    const where = `${resolved.baseUrl}/verify/<token>`;
    if (resolved.source === 'development-fallback') {
      return `Certificate QR codes → ${where} (development fallback from CLIENT_ORIGIN${
        resolved.localOnly
          ? ' — LOCAL ONLY: phones and other devices cannot open it; set PUBLIC_VERIFY_BASE_URL to test scanning'
          : ''
      }).`;
    }
    return `Certificate QR codes → ${where}${resolved.localOnly ? ' (local network only)' : ''}.`;
  } catch (err) {
    return `Certificate issuing is DISABLED: ${(err as Error).message}`;
  }
}
