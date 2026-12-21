import { formatBRL } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";

// Taxas e valores das telas de encaminhamentos e parceiros (M7-08). A API manda taxa em pontos-base (1% = 100)
// e valor em centavos; a tela mostra e recebe em % e R$, no formato brasileiro.

/** 150 → "1,5%". */
export function formatRate(basisPoints: number): string {
  const whole = Math.floor(basisPoints / 100);
  const fraction = String(basisPoints % 100)
    .padStart(2, "0")
    .replace(/0+$/, "");
  return `${whole}${fraction ? `,${fraction}` : ""}%`;
}

/** "1,5", "1,50%" ou "2" em pontos-base; `null` se não for uma taxa de 0% a 100% com até 2 casas. */
export function parseRate(input: string): number | null {
  const plain = input.trim().replace(/\s*%$/, "");
  if (!/^\d{1,3}(,\d{1,2})?$/.test(plain)) return null;
  const [whole = "0", fraction = ""] = plain.split(",");
  const value = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return value <= 10_000 ? value : null;
}

/** Pontos-base de volta para o campo: 150 → "1,5". */
export const rateToInput = (basisPoints: number) => formatRate(basisPoints).slice(0, -1);

/** "R$ 1.000,00", "1000" ou "0" em centavos; `null` se não for um valor em reais. Zero vale (taxa sem tarifa). */
export function parseFee(input: string): number | null {
  const plain = input
    .trim()
    .replace(/^R\$\s*/, "")
    .replace(/\./g, "");
  if (!/^\d{1,10}(,\d{1,2})?$/.test(plain)) return null;
  const [whole = "0", fraction = ""] = plain.split(",");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export const brl = (cents: number) => formatBRL(moneyCentsSchema.parse(cents));

/** "2026-12-05" → "05/12/2026". */
export const civilDate = (date: string) => date.split("-").reverse().join("/");

const dateTime = new Intl.DateTimeFormat("pt-BR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "America/Sao_Paulo",
});

/** Instante da API ("2026-12-05T13:00:00.000Z") no horário de Brasília. */
export const instant = (iso: string) => dateTime.format(new Date(iso));
