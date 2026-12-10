const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Checks whether a trimmed string matches a standard email address shape.
 */
export function isValidEmail(email: string): boolean {
  return SIMPLE_EMAIL_RE.test(email.trim());
}

/**
 * Checks whether a trimmed string is a valid HTTP or HTTPS URL with a hostname.
 */
export function isValidHttpUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return false;
  try {
    const url = new URL(trimmed);
    return (url.protocol === 'http:' || url.protocol === 'https:') && Boolean(url.hostname);
  } catch {
    return false;
  }
}

/**
 * Splits comma- or newline-separated deliverable links into valid http(s) URLs
 * and invalid entries for inline validation feedback.
 */
export function parseAndValidateHttpUrls(rawText: string): {
  urls: string[];
  invalidUrls: string[];
} {
  const tokens = rawText
    .split(/\r?\n|,/)
    .map((entry) => entry.trim())
    .filter(Boolean);

  const urls: string[] = [];
  const invalidUrls: string[] = [];
  for (const token of tokens) {
    if (isValidHttpUrl(token)) {
      urls.push(token);
    } else {
      invalidUrls.push(token);
    }
  }
  return { urls, invalidUrls };
}

/**
 * Parses HTML date (`YYYY-MM-DD`) and time (`HH:MM` or `HH:MM:SS`) inputs in
 * local time, rejecting rolled-over calendar dates such as February 30.
 */
export function parseLocalDateTime(date: string, time: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}(?::\d{2})?$/.test(time)) {
    return null;
  }
  const [year, month, day] = date.split('-').map(Number);
  const parsed = new Date(`${date}T${time}`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() + 1 !== month ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return parsed;
}

/**
 * Validates that a local date+time slot is well-formed and strictly in the future.
 */
export function validateFutureDateTime(
  date: string,
  time: string,
  nowMs: number = Date.now()
): { scheduledAt: Date | null; error: string | null } {
  const parsed = parseLocalDateTime(date, time);
  if (!parsed) {
    return { scheduledAt: null, error: 'Please enter a valid date and time.' };
  }
  if (parsed.getTime() <= nowMs) {
    return { scheduledAt: null, error: 'Please choose a future date and time.' };
  }
  return { scheduledAt: parsed, error: null };
}
