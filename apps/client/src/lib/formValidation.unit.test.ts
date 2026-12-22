import { describe, expect, it } from 'vitest';
import {
  isValidEmail,
  isValidHttpUrl,
  parseAndValidateHttpUrls,
  parseLocalDateTime,
  validateFutureDateTime,
} from './formValidation';

describe('formValidation helpers', () => {
  it('validates email addresses with whitespace trimming', () => {
    expect(isValidEmail('mentor1@forgeloom.dev')).toBe(true);
    expect(isValidEmail('  student1@forgeloom.dev  ')).toBe(true);
    expect(isValidEmail('')).toBe(false);
    expect(isValidEmail('not-an-email')).toBe(false);
    expect(isValidEmail('missing@domain')).toBe(false);
  });

  it('accepts only http and https URLs with a hostname', () => {
    expect(isValidHttpUrl('https://github.com/forgeloom/repo')).toBe(true);
    expect(isValidHttpUrl('http://localhost:5173/demo')).toBe(true);
    expect(isValidHttpUrl('   ')).toBe(false);
    expect(isValidHttpUrl('javascript:alert(1)')).toBe(false);
    expect(isValidHttpUrl('ftp://example.com/file')).toBe(false);
    expect(isValidHttpUrl('github.com/missing-scheme')).toBe(false);
  });

  it('splits valid deliverable URLs from invalid entries', () => {
    const result = parseAndValidateHttpUrls(
      'https://github.com/org/repo, bad-link\nhttps://figma.com/file/abc'
    );
    expect(result.urls).toEqual([
      'https://github.com/org/repo',
      'https://figma.com/file/abc',
    ]);
    expect(result.invalidUrls).toEqual(['bad-link']);
  });

  it('rejects malformed or rolled-over calendar dates', () => {
    expect(parseLocalDateTime('2026-12-11', '14:30')).not.toBeNull();
    expect(parseLocalDateTime('2026-02-30', '10:00')).toBeNull();
    expect(parseLocalDateTime('bad-date', '10:00')).toBeNull();
    expect(parseLocalDateTime('2026-12-11', '99:99')).toBeNull();
  });

  it('enforces future scheduling relative to nowMs', () => {
    const now = new Date('2026-12-10T12:00:00').getTime();
    expect(validateFutureDateTime('2026-12-10', '11:59', now)).toEqual({
      scheduledAt: null,
      error: 'Please choose a future date and time.',
    });
    expect(validateFutureDateTime('2026-02-30', '11:59', now)).toEqual({
      scheduledAt: null,
      error: 'Please enter a valid date and time.',
    });
    const future = validateFutureDateTime('2026-12-11', '15:00', now);
    expect(future.error).toBeNull();
    expect(future.scheduledAt?.getFullYear()).toBe(2026);
  });
});
