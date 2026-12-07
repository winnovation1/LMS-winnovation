/**
 * Smallest chargeable price per currency, in major units. Razorpay's Orders
 * API rejects INR orders under 100 paise (₹1.00) — checked against Razorpay's
 * Orders API docs, Dec 2026. A price of exactly 0 is a free course and never
 * reaches the gateway. Currencies without an entry aren't checked here.
 */
export const MIN_PAID_COURSE_PRICE: Readonly<Record<string, number>> = { INR: 1 };

/**
 * Currencies a PAID course can be charged in. The server sends course prices
 * to Razorpay as amount × 100 (two-decimal minor units) and the account is
 * configured for INR, so any other currency would fail at checkout — or be
 * charged the wrong amount for currencies without two decimals. Free courses
 * never reach the gateway, so their currency isn't restricted.
 */
export const SUPPORTED_PAID_COURSE_CURRENCIES: readonly string[] = ['INR'];

/**
 * Why a course price can't be used, or null if it can. Shared by the course
 * editor (inline message) and the server (authoritative check).
 */
export function coursePriceProblem(price: number, currency: string): string | null {
  if (!Number.isFinite(price)) return 'Price must be a number';
  if (price < 0) return "Price can't be negative";
  if (price === 0) return null;
  const code = currency.trim().toUpperCase();
  if (!SUPPORTED_PAID_COURSE_CURRENCIES.includes(code)) {
    return `Paid courses must be priced in ${SUPPORTED_PAID_COURSE_CURRENCIES.join(' or ')} — the payment gateway isn't set up for ${code || 'that currency'}. Set the price to 0 to make it free.`;
  }
  const minimum = MIN_PAID_COURSE_PRICE[code];
  if (minimum !== undefined && price < minimum) {
    return `A paid course must cost at least ${code} ${minimum.toFixed(2)} (the payment gateway's minimum). Set the price to 0 to make it free.`;
  }
  return null;
}
