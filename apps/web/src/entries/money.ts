// Valores e datas da tela de lançamentos.

/** "1.200,50", "1200,5" ou "45" em centavos; `null` se não for um valor em reais maior que zero. */
export function parseCents(input: string): number | null {
  const plain = input
    .trim()
    .replace(/^R\$\s*/, "")
    .replace(/\./g, "");
  if (!/^\d{1,10}(,\d{1,2})?$/.test(plain)) return null;
  const [whole = "0", fraction = ""] = plain.split(",");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return cents > 0 ? cents : null;
}

/** Centavos de volta para o campo do formulário: 4590 → "45,90". */
export function centsToInput(cents: number): string {
  return `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, "0")}`;
}

/** "2026-12-05" → "05/12/2026". */
export const brDate = (date: string) => date.split("-").reverse().join("/");

const monthNames = new Intl.DateTimeFormat("pt-BR", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});

/** "2026-12" → "dezembro de 2026". */
export const monthLabel = (month: string) => monthNames.format(new Date(`${month}-01T00:00:00Z`));

/** Soma meses a "AAAA-MM". */
export function addMonths(month: string, delta: number): string {
  const [year, number] = month.split("-").map(Number) as [number, number];
  const index = year * 12 + number - 1 + delta;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** Primeiro e último dia de "AAAA-MM". */
export function monthBounds(month: string): { from: string; to: string } {
  const [year, number] = month.split("-").map(Number) as [number, number];
  const last = new Date(Date.UTC(year, number, 0)).getUTCDate();
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
}
