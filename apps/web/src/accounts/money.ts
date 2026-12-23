import { parseReais } from "../entries/money";

/**
 * Saldo digitado, em centavos: "1.200,50", "R$ 1200,5", "0" ou "-45,90"; `null` se não for um valor em
 * reais. O ponto segue a regra de `parseReais`: "10.50" é R$ 10,50.
 */
export function parseBalance(input: string, negative = false): number | null {
  const [, sign, amount = ""] = /^(-?)\s*(.*)$/.exec(input.trim()) ?? [];
  const cents = parseReais(amount);
  if (cents === null || cents > 999_999_999_999) return null;
  return cents !== 0 && (sign === "-" || negative) ? -cents : cents;
}
