import { describe, expect, it } from 'vitest';
import { ApiClientError } from '../../lib/apiClient';
import {
  certificateReference,
  formatIssueDate,
  shareableVerifyLink,
  verificationProblem,
  verifyPath,
} from './verifyLinks';

describe('verify links', () => {
  it('builds the in-app verification path with an encoded token', () => {
    expect(verifyPath('abc123')).toBe('/verify/abc123');
    expect(verifyPath('a/b?c')).toBe('/verify/a%2Fb%3Fc');
  });

  it('shares the server’s absolute public URL when configured', () => {
    expect(
      shareableVerifyLink(
        { token: 'tok', verifyUrl: 'https://lms.example.org/verify/tok' },
        'http://localhost:5173'
      )
    ).toBe('https://lms.example.org/verify/tok');
  });

  it('falls back to this origin when the server only has a relative link', () => {
    expect(
      shareableVerifyLink({ token: 'tok', verifyUrl: '/verify/tok' }, 'http://localhost:5173/')
    ).toBe('http://localhost:5173/verify/tok');
  });

  it('matches the reference printed on the PDF', () => {
    expect(certificateReference('a3f9c21b7e4d5f60812a9bc3d4e5f607')).toBe('FL-A3F9-C21B-7E4D');
    expect(certificateReference('tok123')).toBe('FL-TOK1-23');
  });

  it('formats the issue date like the certificate', () => {
    expect(formatIssueDate('2026-12-07T10:00:00Z')).toBe('7 December 2026');
    expect(formatIssueDate('not a date')).toBe('');
  });

  it('separates rate limiting from other failures (never reported as "not found")', () => {
    expect(verificationProblem(new ApiClientError(429, 'Too many'))).toBe('rate-limited');
    expect(verificationProblem(new ApiClientError(500, 'boom'))).toBe('unavailable');
    expect(verificationProblem(new TypeError('Failed to fetch'))).toBe('unavailable');
  });
});
