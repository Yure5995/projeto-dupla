// Valores e datas da tela de lançamentos.

/**
 * Valor em reais digitado, em centavos: "1.200,50", "R$ 1200,5" ou "45"; `null` se não for um valor.
 * O ponto só separa milhar em grupos de três ("1.234" é R$ 1.234,00). Com um ou dois números depois e
 * sem vírgula, ele vale como vírgula: "45.90" é R$ 45,90, e nunca R$ 4.590,00.
 */
export function parseReais(input: string): number | null {
  const plain = input.trim().replace(/^R\$\s*/, "");
  const match =
    /^(\d{1,10}|\d{1,3}(?:\.\d{3}){1,3})(?:,(\d{1,2}))?$/.exec(plain) ??
    /^(\d{1,10})\.(\d{1,2})$/.exec(plain);
  if (!match) return null;
  const [, whole = "0", fraction = ""] = match;
  return Number(whole.replaceAll(".", "")) * 100 + Number(fraction.padEnd(2, "0"));
}

/** O mesmo que `parseReais`, para os campos que não aceitam zero. */
export function parseCents(input: string): number | null {
  const cents = parseReais(input);
  return cents !== null && cents > 0 ? cents : null;
}

/**
 * O que a pessoa digitou na busca (RF-BUS-01) vira texto ou valor. "45,90" ou "45.90" acha esse valor exato;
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
  return /[.,]\d{1,2}$/.test(term)
    ? { amountMin: cents, amountMax: cents }
    : { amountMin: cents, amountMax: cents + 99 };
}

/** Centavos de volta para o campo do formulário: 4590 → "45,90". */
export function centsToInput(cents: number): string {
  return `${Math.floor(cents / 100)},${String(cents % 100).padStart(2, "0")}`;
}

/**
 * Quantidade digitada, em milésimos: "2" → 2000 e "0,532" → 532; `null` se não for uma quantidade.
 * O ponto só vale como vírgula quando não dá para confundir com milhar: "0.532" e "1.5", mas não "1.500".
 */
export function parseQuantity(input: string): number | null {
  const plain = input.trim();
  const match =
    /^(\d{1,4})(?:,(\d{1,3}))?$/.exec(plain) ??
    /^(\d{1,4})\.(\d{1,2})$/.exec(plain) ??
    /^(0)\.(\d{3})$/.exec(plain);
  if (!match) return null;
  const [, whole = "0", fraction = ""] = match;
  const milli = Number(whole) * 1_000 + Number(fraction.padEnd(3, "0"));
  return milli > 0 ? milli : null;
}

/** Milésimos de volta para o campo: 2000 → "2" e 532 → "0,532". */
export function quantityToInput(milli: number): string {
  const fraction = String(milli % 1_000)
    .padStart(3, "0")
    .replace(/0+$/, "");
  return `${Math.floor(milli / 1_000)}${fraction && `,${fraction}`}`;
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
