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

/**
 * O que a pessoa digitou na busca (RF-BUS-01) vira texto ou valor. "45,90" acha esse valor exato;
 * "45" (sem centavos) acha de R$ 45,00 a R$ 45,99. Qualquer outra coisa busca como texto.
 * Vazio devolve `null`.
 */
export function parseSearch(
  input: string,
): { q: string } | { amountMin: number; amountMax: number } | null {
  const term = input.trim();
  if (!term) return null;
  const cents = parseCents(term);
  if (cents === null) return { q: term.slice(0, 100) };
  return term.includes(",")
    ? { amountMin: cents, amountMax: cents }
    : { amountMin: cents, amountMax: cents + 99 };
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

/** O dia anterior a "AAAA-MM-DD". */
export function previousDay(date: string): string {
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - 1);
  return day.toISOString().slice(0, 10);
}

const dayNames = new Intl.DateTimeFormat("pt-BR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "UTC",
});

/** "2026-12-10" → "quinta-feira, 10 de dezembro"; com o ano quando não é o de `today`. */
export function dayLabel(date: string, today: string): string {
  const label = dayNames.format(new Date(`${date}T00:00:00Z`));
  return date.slice(0, 4) === today.slice(0, 4) ? label : `${label} de ${date.slice(0, 4)}`;
}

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
