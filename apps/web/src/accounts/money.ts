/**
 * Saldo digitado, em centavos: "1.200,50", "R$ 1200,5", "0" ou "-45,90"; `null` se não for um valor em
 * reais. "10.50" é recusado, para não virar R$ 1.050,00 sem a pessoa perceber.
 */
export function parseBalance(input: string, negative = false): number | null {
  const match = /^(-?)\s*(?:R\$\s*)?(\d{1,10}|\d{1,3}(?:\.\d{3}){1,3})(?:,(\d{1,2}))?$/.exec(
    input.trim(),
  );
  if (!match) return null;
  const [, sign, whole = "0", fraction = ""] = match;
  const cents = Number(whole.replaceAll(".", "")) * 100 + Number(fraction.padEnd(2, "0"));
  if (cents > 999_999_999_999) return null;
  return cents !== 0 && (sign === "-" || negative) ? -cents : cents;
}
