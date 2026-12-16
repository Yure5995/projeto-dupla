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
