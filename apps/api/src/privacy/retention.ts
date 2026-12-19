// Prazos para guardar dados (D-20, issue #196). Os números moram só aqui.

export const RETENTION = {
  /** Código de login: some este tempo depois de vencer. */
  loginCodeAfterExpiryDays: 1,
  /** Sessão encerrada (saída ou vencimento). */
  endedSessionDays: 30,
  /** Histórico de mudanças em valores (`audit_logs`). */
  changeHistoryMonths: 12,
  /** Conta parada: sem uso por este tempo, é apagada. */
  inactiveAccountMonths: 24,
  /** O aviso sai pelo menos este tempo antes de apagar. */
  inactiveNoticeDays: 30,
  /**
   * Aviso mais velho que isto não vale mais: quem ficou sem ser apagado (tarefa desligada ou com
   * falha) é avisado de novo antes. Não é prazo da D-20: é uma folga para errar pelo lado de guardar.
   */
  inactiveNoticeExpiresDays: 60,
} as const;

const DAY_MS = 86_400_000;

export const daysBefore = (date: Date, days: number) => new Date(date.getTime() - days * DAY_MS);

export const daysAfter = (date: Date, days: number) => new Date(date.getTime() + days * DAY_MS);

/** Meses de calendário antes, sem passar do fim do mês: 29/02/2028 menos 12 meses é 28/02/2027. */
export function monthsBefore(date: Date, months: number): Date {
  const result = new Date(date);
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() - months);
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0));
  result.setUTCDate(Math.min(date.getUTCDate(), lastDay.getUTCDate()));
  return result;
}
