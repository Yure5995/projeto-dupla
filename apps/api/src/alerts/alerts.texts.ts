import { formatBRL } from "@rumo/motor";
import type { MoneyCents } from "@rumo/tipos";

// Textos dos alertas, para a pessoa ler. O Início (M3-13) mostra `message` sem precisar montar a frase.
const brDate = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
const percent = (basisPoints: number) => `${Math.floor(basisPoints / 100)}%`;

export const ALERT_TEXTS = {
  negativeBalance: (date: string, balance: MoneyCents) =>
    `Pelo previsto, o saldo fica negativo em ${brDate(date)}: ${formatBRL(balance)}.`,
  budgetExceeded: (name: string, spent: MoneyCents, limit: MoneyCents) =>
    `${name} passou do limite do mês: ${formatBRL(spent)} de ${formatBRL(limit)}.`,
  budgetWarning: (name: string, used: number, spent: MoneyCents, limit: MoneyCents) =>
    `${name} chegou a ${percent(used)} do limite do mês: ${formatBRL(spent)} de ${formatBRL(limit)}.`,
  unusualBill: (
    name: string | null,
    above: number,
    amount: MoneyCents,
    average: MoneyCents,
    bills: number,
  ) =>
    `${name ?? "Uma conta do mês"} veio ${percent(above)} acima do normal: ${formatBRL(amount)}. A média das últimas ${bills} contas é ${formatBRL(average)}.`,
} as const;
