/** Número com até três casas, em milésimos: "5,899" → 5899 e "11.5" → 11500. `null` se não for maior que zero. */
export function parseThousandths(input: string): number | null {
  const match = /^(\d{1,4})(?:[.,](\d{1,3}))?$/.exec(input.trim().replace(/^R\$\s*/, ""));
  if (!match) return null;
  const [, whole = "0", fraction = ""] = match;
  const value = Number(whole) * 1000 + Number(fraction.padEnd(3, "0"));
  return value > 0 ? value : null;
}

/** Inteiro de 1 a `max`, ou `null`. */
export function wholeUpTo(input: string, max: number): number | null {
  const value = Number(input.trim());
  return Number.isInteger(value) && value >= 1 && value <= max ? value : null;
}
