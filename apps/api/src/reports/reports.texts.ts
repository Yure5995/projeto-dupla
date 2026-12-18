import { formatBRL } from "@rumo/motor";
import type { MoneyCents } from "@rumo/tipos";

const monthNames = new Intl.DateTimeFormat("pt-BR", { month: "long", timeZone: "UTC" });

/** Nome do mês em português, minúsculo: "2026-11" vira "novembro". */
export const monthName = (month: string) => monthNames.format(new Date(`${month}-01T00:00:00Z`));

// Textos da área de relatórios, para a pessoa ler.
export const REPORT_TEXTS = {
  invalidMonth: "Escolha o mês no formato AAAA-MM.",
  invalidId: "Filtro inválido.",
  tooManyIds: "Escolha no máximo 50 itens em cada filtro.",
  accountNotFound: "Não encontramos essa conta.",
  cardNotFound: "Não encontramos esse cartão.",
  categoryNotFound: "Não encontramos essa categoria.",
  tagNotFound: "Não encontramos essa tag.",
  uncategorized: "Sem categoria",
  // Fechamento do mês (M3-30): a tela mostra as frases prontas, como os alertas do Início.
  closingMoves: (month: string, income: MoneyCents, expense: MoneyCents) =>
    `Em ${monthName(month)}, entrou ${formatBRL(income)} e saiu ${formatBRL(expense)}.`,
  closingSurplus: (surplus: MoneyCents) => `Sobrou ${formatBRL(surplus)}.`,
  closingShortfall: (shortfall: MoneyCents) =>
    `Faltou ${formatBRL(shortfall)}: saiu mais do que entrou.`,
  closingTop: (items: { name: string; amount: MoneyCents }[]) =>
    `Onde mais gastou: ${items.map((i) => `${i.name} (${formatBRL(i.amount)})`).join(", ")}.`,
  closingEmpty: (month: string) => `Nenhuma entrada ou gasto lançado em ${monthName(month)}.`,
} as const;
