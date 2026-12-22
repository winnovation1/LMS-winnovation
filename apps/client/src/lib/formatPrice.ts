/** "Free" for a zero price, otherwise a localized amount in the course's currency. */
export function formatCoursePrice(amount: number, currency: string): string {
  if (amount === 0) return 'Free';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
  } catch {
    // Currency is free text on a course; fall back on unknown codes.
    return `${currency} ${amount.toLocaleString()}`;
  }
}
