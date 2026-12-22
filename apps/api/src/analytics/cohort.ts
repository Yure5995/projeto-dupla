import { addDaysCivil, civilDateToDb, todayInSaoPaulo } from "../common/civil-date";

// Turma = semana do cadastro, de segunda a domingo, no fuso de São Paulo (D-16, seção 8 do REQUISITOS).

const DAY_MS = 86_400_000;

/** Segunda-feira da semana da data (`AAAA-MM-DD`). */
export function mondayOf(date: string): string {
  const weekday = civilDateToDb(date).getUTCDay(); // 0 = domingo
  return addDaysCivil(date, -((weekday + 6) % 7));
}

/** A turma de quem se cadastrou nesse instante: a segunda-feira da semana, em São Paulo. */
export function cohortOf(signedUpAt: Date): string {
  return mondayOf(todayInSaoPaulo(signedUpAt));
}

/** Dias inteiros desde o cadastro: 0 nas primeiras 24 horas. */
export function daysSince(signedUpAt: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - signedUpAt.getTime()) / DAY_MS));
}

/** Semana desde o cadastro, contando de 1: dias 0 a 6 são a semana 1, dias 21 a 27 a semana 4. */
export function weekSince(signedUpAt: Date, now: Date): number {
  return Math.floor(daysSince(signedUpAt, now) / 7) + 1;
}
