import { ApiClientError } from '../../lib/apiClient';

/** This app's public verification page for a certificate token. */
export function verifyPath(token: string): string {
  return `/verify/${encodeURIComponent(token)}`;
}

/**
 * The link a student shares (and the one printed in the QR code): the
 * server's absolute verifyUrl when it has a public base configured; otherwise
 * this app's own /verify page on the current origin.
 */
export function shareableVerifyLink(
  certificate: { token: string; verifyUrl: string },
  origin: string
): string {
  if (/^https?:\/\//i.test(certificate.verifyUrl)) return certificate.verifyUrl;
  return `${origin.replace(/\/+$/, '')}${verifyPath(certificate.token)}`;
}

/**
 * Short readable reference derived from the token — the same one printed on
 * the PDF ("FL-1A2B-3C4D-5E6F").
 */
export function certificateReference(token: string): string {
  const head = token
    .replace(/[^0-9a-z]/gi, '')
    .slice(0, 12)
    .toUpperCase();
  return `FL-${head.match(/.{1,4}/g)?.join('-') ?? head}`;
}

/** "7 December 2026" — matches the date printed on the certificate. */
export function formatIssueDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
}

export type VerificationProblem = 'rate-limited' | 'unavailable';

/**
 * Why a verification lookup failed. An unknown token is NOT an error (the
 * API answers { valid: false }), so any thrown error means we couldn't check
 * — never claim the certificate is fake in that case.
 */
export function verificationProblem(error: unknown): VerificationProblem {
  return error instanceof ApiClientError && error.status === 429 ? 'rate-limited' : 'unavailable';
}
