export const INR_SYMBOL = "₹";
export const INR_CODE = "INR";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrCompactFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  notation: "compact",
  maximumFractionDigits: 2,
});

/**
 * Parse a backend numeric or string decimal into a finite number for formatting.
 * Stored database values remain numeric; this utility only formats for display.
 */
export function toNumericAmount(value: number | string | null | undefined): number {
  if (value === null || value === undefined || value === "") {
    return 0;
  }
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? num : 0;
}

/** Format a monetary value in Indian Rupees (e.g., ₹12,45,680.50). */
export function formatINR(value: number | string | null | undefined): string {
  return inrFormatter.format(toNumericAmount(value));
}

/** Format a compact Indian Rupee amount for dense chart axes (e.g., ₹12.5L). */
export function formatINRCompact(value: number | string | null | undefined): string {
  return inrCompactFormatter.format(toNumericAmount(value));
}

/** Format a signed transaction amount (+₹... for Income, -₹... for Expense). */
export function formatSignedINR(
  value: number | string | null | undefined,
  kind: "Income" | "Expense",
): string {
  const formatted = formatINR(Math.abs(toNumericAmount(value)));
  return kind === "Income" ? `+${formatted}` : `-${formatted}`;
}
