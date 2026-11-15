/**
 * Money is stored in the currency's minor unit: cents for USD and GBP (2 decimals), yen for JPY (0), fils for
 * KWD (3). These helpers give the compiler (messages it writes, demo data it makes) the same rule the
 * runtimes use (S9: every currency used to be divided by 100).
 */
export function moneyDigits(currency: string): number {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    return 2;
  }
}

/** How many minor units make one major unit (100 for USD, 1 for JPY, 1000 for KWD). */
export function minorPerMajor(currency: string): number {
  return 10 ** moneyDigits(currency);
}
