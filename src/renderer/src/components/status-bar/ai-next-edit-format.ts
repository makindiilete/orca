export function usd(value: number): string {
  return `$${value < 0.1 && value > 0 ? value.toFixed(3) : value.toFixed(2)}`
}

/** For per-guess amounts, which are often under a tenth of a cent. */
export function usdFine(value: number): string {
  return value > 0 && value < 0.01 ? `$${value.toFixed(4)}` : usd(value)
}
