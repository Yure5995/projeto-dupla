// Datas sem hora (`AAAA-MM-DD`), sempre no fuso de São Paulo (RNF-DAD-05).

const formatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** "Hoje" em São Paulo, no formato `AAAA-MM-DD`. */
export function todayInSaoPaulo(now: Date = new Date()): string {
  return formatter.format(now);
}

/** `AAAA-MM-DD` para o `Date` que o Prisma grava numa coluna `@db.Date`. */
export function civilDateToDb(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

/** `Date` de uma coluna `@db.Date` de volta para `AAAA-MM-DD`. */
export function dbToCivilDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Soma dias a uma data sem hora. */
export function addDaysCivil(date: string, days: number): string {
  const base = civilDateToDb(date);
  base.setUTCDate(base.getUTCDate() + days);
  return dbToCivilDate(base);
}

/** Soma meses; o dia fica no último do mês quando ele não existe (31 de janeiro + 1 = 28/29 de fevereiro). */
export function addMonthsCivil(date: string, months: number): string {
  const [year, month, day] = date.split("-").map(Number) as [number, number, number];
  const index = year * 12 + (month - 1) + months;
  const y = Math.floor(index / 12);
  const m = (index % 12) + 1;
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

/** Primeiro dia do mês da data. */
export function firstOfMonth(date: string): string {
  return `${date.slice(0, 8)}01`;
}
