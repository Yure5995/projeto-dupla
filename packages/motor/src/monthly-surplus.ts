import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";
import type { CivilDate, Entry, MoneyCents, RecurrenceRule } from "@rumo/tipos";
import type { PathOption } from "./comparator.js";
import { monthRange, monthSummary } from "./month-summary.js";
import { occurrencesBetween } from "./recurrence.js";
import { roundRatio } from "./rounding.js";

// Quanto sobra por mês para a meta e se a parcela de cada caminho cabe (M4-02, RF-CMP-03).
//
// A base é a média da sobra (entra menos sai) do retrato dos 3 meses anteriores ao mês do plano.
// Meses antes de a pessoa começar a usar o app ficam de fora; mês acompanhado sem nada entra como zero.
//
// As contas recorrentes corrigem essa média, porque o passado não diz o que muda daqui para a frente:
// um aluguel que começou neste mês ainda não está na média, e uma assinatura cancelada ainda está.
// Para cada recorrente, tira o quanto ela pesou, por mês, nos meses da média e põe o quanto vai pesar,
// por mês, nos próximos 12 meses. Usar 12 meses espalha o que é anual (IPVA, seguro) em vez de cair
// inteiro no mês do plano. Só pesou no passado o que virou lançamento: pela regra do M2-07, a conta
// recorrente só gera a partir do mês em que foi criada (começo antigo não gera o passado). Por isso
// cada recorrente diz desde quando gera (`generatedFrom`), e as ocorrências de antes não saem da média.

export const surplusMonths = 3;
const forwardMonths = 12;

export type SurplusRecurrence = {
  rule: RecurrenceRule;
  // Com sinal: positivo entra, negativo sai.
  amount: MoneyCents;
  // Desde quando as ocorrências viram lançamento: o 1º dia do mês em que a recorrente foi criada (M2-07).
  generatedFrom: CivilDate;
};

export type MonthlySurplusInput = {
  entries: readonly Entry[];
  // Mês do plano (AAAA-MM), normalmente o atual. A média usa os 3 meses antes dele.
  month: string;
  // Desde quando a pessoa usa o app. Sem a data, entram os 3 meses.
  trackingSince?: CivilDate;
  recurrences?: readonly SurplusRecurrence[];
};

export type MonthlySurplus = {
  // Meses usados na média, do mais novo para o mais antigo. Vazio quando a pessoa começou neste mês.
  months: string[];
  // Média da sobra desses meses. Zero sem meses.
  averageSurplus: MoneyCents;
  // Quanto as recorrentes mudam a média: positivo quando sobra mais daqui para a frente.
  recurringChange: MoneyCents;
  // O que sobra por mês para a meta: média mais a correção. Negativo quando o mês fecha no vermelho.
  available: MoneyCents;
};

function cents(value: bigint): MoneyCents {
  const amount = Number(value);
  if (!Number.isSafeInteger(amount)) throw new RangeError("Valor grande demais para centavos.");
  return moneyCentsSchema.parse(amount);
}

function shiftMonth(month: string, delta: number): string {
  const [year, number] = month.split("-").map(Number) as [number, number];
  const index = year * 12 + number - 1 + delta;
  const pad = (value: number, size: number) => String(value).padStart(size, "0");
  return `${pad(Math.floor(index / 12), 4)}-${pad((index % 12) + 1, 2)}`;
}

function recurringTotal(
  recurrences: readonly SurplusRecurrence[],
  from: CivilDate,
  to: CivilDate,
  onlyGenerated = false,
): bigint {
  let total = 0n;
  for (const { rule, amount, generatedFrom } of recurrences) {
    if (!Number.isSafeInteger(amount))
      throw new RangeError("O valor da recorrente deve ser inteiro.");
    const start = onlyGenerated ? civilDateSchema.parse(generatedFrom) : from;
    const first = start > from ? start : from;
    if (first > to) continue;
    total += BigInt(occurrencesBetween(rule, first, to).length) * BigInt(amount);
  }
  return total;
}

/** Quanto sobra por mês para a meta, pela média dos 3 meses anteriores corrigida pelas recorrentes. */
export function monthlySurplus(input: MonthlySurplusInput): MonthlySurplus {
  const { from: planStart } = monthRange(input.month);
  const since = input.trackingSince
    ? civilDateSchema.parse(input.trackingSince).slice(0, 7)
    : undefined;
  const months: string[] = [];
  for (let step = 1; step <= surplusMonths; step++) {
    const month = shiftMonth(input.month, -step);
    if (since === undefined || month >= since) months.push(month);
  }

  let surplusSum = 0n;
  for (const month of months) surplusSum += BigInt(monthSummary(input.entries, month).surplus);
  const used = BigInt(months.length);
  const average = used > 0n ? roundRatio(surplusSum, used) : 0n;

  const recurrences = input.recurrences ?? [];
  const ahead = recurringTotal(
    recurrences,
    planStart,
    monthRange(shiftMonth(input.month, forwardMonths - 1)).to,
  );
  const pastAverage =
    used > 0n
      ? roundRatio(
          recurringTotal(
            recurrences,
            monthRange(months.at(-1)!).from,
            monthRange(months[0]!).to,
            true,
          ),
          used,
        )
      : 0n;
  const change = roundRatio(ahead, BigInt(forwardMonths)) - pastAverage;

  return {
    months,
    averageSurplus: cents(average),
    recurringChange: cents(change),
    available: cents(average + change),
  };
}

export type PathFit = {
  path: PathOption["path"];
  // A maior parcela do caminho (a 1ª ou a última). Null quando não tem parcela.
  highestPayment: MoneyCents | null;
  // Se a maior parcela cabe na sobra. Null quando o caminho não chega ao bem ou não tem parcela.
  fits: boolean | null;
  // Sobra menos a maior parcela: negativo é quanto falta por mês.
  margin: MoneyCents | null;
};

/**
 * Se a parcela de cada caminho cabe no que sobra por mês (RF-CMP-03). Mantém a ordem do comparador,
 * que é a do menor custo total (RF-CMP-04): caber ou não é informação, não muda a ordem.
 * Olha a maior parcela, porque no SAC e no consórcio com lance a parcela muda com o tempo.
 */
export function fitPaths(options: readonly PathOption[], available: MoneyCents): PathFit[] {
  if (!Number.isSafeInteger(available)) throw new RangeError("A sobra deve ser um inteiro.");
  return options.map((option) => {
    const payments = [option.firstPayment, option.lastPayment].filter(
      (payment): payment is MoneyCents => payment !== null,
    );
    if (!option.reachable || payments.length === 0) {
      return { path: option.path, highestPayment: null, fits: null, margin: null };
    }
    const highest = payments.reduce((a, b) => (b > a ? b : a));
    const margin = BigInt(available) - BigInt(highest);
    return {
      path: option.path,
      highestPayment: highest,
      fits: margin >= 0n,
      margin: cents(margin),
    };
  });
}
