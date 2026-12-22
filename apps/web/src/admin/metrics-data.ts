// Métricas das hipóteses no formato de `GET /v1/admin/metrics` (M7-05, docs/PAINEL-ADMIN.md), para a tela do M7-06.
// Os tipos repetem os da API de propósito: a web não importa código do apps/api.

export interface Rate {
  count: number;
  /** Fração de 0 a 1. `null` quando a base tem menos de `minPeople` pessoas (D-16). */
  rate: number | null;
  /** Meta da D-16, em fração. */
  target: number;
}

export interface CohortMetrics {
  /** Segunda-feira da semana do cadastro (`AAAA-MM-DD`), em São Paulo. */
  cohort: string;
  signups: number;
  diagnosisIn7Days: Rate & { final: boolean };
  activeInWeek4: Rate & { final: boolean };
  pathChange: Rate & { planners: number };
}

export interface MonthMetrics {
  /** `AAAA-MM`, em São Paulo. */
  month: string;
  /** `false` enquanto o mês não acabou. */
  final: boolean;
  active: number;
  premiumClicks: Rate;
  leadsSent: number;
  contracts: number;
  contractsPerPlan: Rate & { plans: number };
  contractsPerActive: Rate;
}

export interface MetricsReport {
  generatedAt: string;
  minPeople: number;
  /** Da turma mais nova para a mais antiga. */
  cohorts: CohortMetrics[];
  /** Do mês atual para o mais antigo. */
  months: MonthMetrics[];
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 0;
const isFraction = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;

function isRate(value: unknown, extra: string[] = []): boolean {
  if (!isObject(value)) return false;
  if (!isCount(value.count) || !isFraction(value.target)) return false;
  if (value.rate !== null && !isFraction(value.rate)) return false;
  return extra.every((key) =>
    key === "final" ? typeof value[key] === "boolean" : isCount(value[key]),
  );
}

const isCohort = (value: unknown): value is CohortMetrics =>
  isObject(value) &&
  typeof value.cohort === "string" &&
  /^\d{4}-\d{2}-\d{2}$/.test(value.cohort) &&
  isCount(value.signups) &&
  isRate(value.diagnosisIn7Days, ["final"]) &&
  isRate(value.activeInWeek4, ["final"]) &&
  isRate(value.pathChange, ["planners"]);

const isMonth = (value: unknown): value is MonthMetrics =>
  isObject(value) &&
  typeof value.month === "string" &&
  /^\d{4}-\d{2}$/.test(value.month) &&
  typeof value.final === "boolean" &&
  isCount(value.active) &&
  isCount(value.leadsSent) &&
  isCount(value.contracts) &&
  isRate(value.premiumClicks) &&
  isRate(value.contractsPerPlan, ["plans"]) &&
  isRate(value.contractsPerActive);

/** Confere a resposta da API. Qualquer campo fora do contrato devolve `null`: a tela mostra erro, não um número errado. */
export function parseMetrics(data: Json): MetricsReport | null {
  const { generatedAt, minPeople, cohorts, months } = data;
  if (typeof generatedAt !== "string" || Number.isNaN(Date.parse(generatedAt))) return null;
  if (!isCount(minPeople) || !Array.isArray(cohorts) || !Array.isArray(months)) return null;
  if (!cohorts.every(isCohort) || !months.every(isMonth)) return null;
  return { generatedAt, minPeople, cohorts, months };
}

// ---------------------------------------------------------------------------------------------------------------
// Dados de exemplo (modo de teste, sem servidor), com as mesmas metas da API (metrics.targets.ts no M7-05).

const TARGETS = {
  diagnosisIn7Days: 0.6,
  activeInWeek4: 0.25,
  pathChange: 0.25,
  contractsPerPlan: 0.02,
  contractsPerActive: 0.005,
  premiumClicks: 0.05,
};
const MIN_PEOPLE = 30;

const DAY = 86_400_000;
const civil = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const ms = (date: string) => Date.parse(`${date}T00:00:00Z`);

/** Segunda-feira da semana de `date` ("AAAA-MM-DD"). */
export function mondayOf(date: string): string {
  const weekday = new Date(ms(date)).getUTCDay(); // 0 = domingo
  return civil(ms(date) - ((weekday + 6) % 7) * DAY);
}

function monthsBack(date: string, back: number): string {
  const [year, month] = date.split("-").map(Number) as [number, number];
  const index = year * 12 + (month - 1) - back;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

const rateOf = (count: number, base: number, target: number): Rate => ({
  count,
  rate: base >= MIN_PEOPLE ? Math.round((count / base) * 10_000) / 10_000 : null,
  target,
});

/**
 * Números de exemplo, sempre os mesmos para a mesma data. A turma desta semana e o mês atual têm pouca gente, para a
 * tela mostrar o caso "menos de 30 pessoas".
 */
export function exampleMetrics(options: {
  cohorts: number;
  months: number;
  today: string;
  now: Date;
}): MetricsReport {
  const signupsOf = [14, 52, 61, 47, 70, 38, 55, 66, 43, 58, 49, 63];
  const cohorts = Array.from({ length: options.cohorts }, (_, i): CohortMetrics => {
    const cohort = civil(ms(mondayOf(options.today)) - 7 * i * DAY);
    const signups = signupsOf[i % signupsOf.length]!;
    const planners = Math.round(signups * 0.6);
    const age = (ms(options.today) - ms(cohort)) / DAY;
    return {
      cohort,
      signups,
      diagnosisIn7Days: {
        ...rateOf(Math.round(signups * (0.5 + (i % 3) * 0.06)), signups, TARGETS.diagnosisIn7Days),
        final: age >= 14,
      },
      activeInWeek4: {
        ...rateOf(
          age >= 21 ? Math.round(signups * (0.18 + (i % 4) * 0.03)) : 0,
          signups,
          TARGETS.activeInWeek4,
        ),
        final: age >= 35,
      },
      pathChange: {
        ...rateOf(Math.round(planners * (0.2 + (i % 2) * 0.1)), planners, TARGETS.pathChange),
        planners,
      },
    };
  });
  const activeOf = [26, 310, 280, 240, 190, 150, 120, 90, 70, 55, 40, 32];
  const months = Array.from({ length: options.months }, (_, i): MonthMetrics => {
    const active = activeOf[i % activeOf.length]!;
    const plans = Math.round(active * 0.4);
    const contracts = i === 0 ? 0 : Math.max(1, Math.round(active * 0.006));
    return {
      month: monthsBack(options.today, i),
      final: i > 0,
      active,
      premiumClicks: rateOf(Math.round(active * 0.04), active, TARGETS.premiumClicks),
      leadsSent: Math.round(plans * 0.3),
      contracts,
      contractsPerPlan: { ...rateOf(contracts, plans, TARGETS.contractsPerPlan), plans },
      contractsPerActive: rateOf(contracts, active, TARGETS.contractsPerActive),
    };
  });
  return { generatedAt: options.now.toISOString(), minPeople: MIN_PEOPLE, cohorts, months };
}
