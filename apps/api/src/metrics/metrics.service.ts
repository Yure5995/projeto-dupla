import { Injectable } from "@nestjs/common";

import { mondayOf } from "../analytics/cohort";
import {
  addDaysCivil,
  addMonthsCivil,
  civilDateToDb,
  firstOfMonth,
  todayInSaoPaulo,
} from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { MIN_PEOPLE, TARGETS } from "./metrics.targets";

export interface Rate {
  count: number;
  /** Fração de 0 a 1, com 4 casas. `null` quando a base tem menos de 30 pessoas (D-16). */
  rate: number | null;
  target: number;
}

export interface CohortMetrics {
  /** Segunda-feira da semana do cadastro (`AAAA-MM-DD`), em São Paulo. */
  cohort: string;
  signups: number;
  /** Concluíram o diagnóstico em até 7 dias depois do cadastro. `final` quando a turma inteira já passou do 7º dia. */
  diagnosisIn7Days: Rate & { final: boolean };
  /** Fizeram uma ação nos dias 21 a 27 depois do cadastro. `final` quando a turma inteira já passou da semana 4. */
  activeInWeek4: Rate & { final: boolean };
  /** Entre quem escolheu um plano, quem trocou de caminho pelo menos uma vez. */
  pathChange: Rate & { planners: number };
}

export interface MonthMetrics {
  /** `AAAA-MM`, em São Paulo. `final` quando o mês já acabou. */
  month: string;
  final: boolean;
  /** Pessoas que fizeram pelo menos uma ação no app no mês. */
  active: number;
  /** Cliques em "Quero o Premium" (uma vez por pessoa no mês) sobre os ativos. */
  premiumClicks: Rate;
  /** Pedidos mandados aos parceiros e os que viraram contrato no mês. */
  leadsSent: number;
  contracts: number;
  /** Contratos sobre os primeiros planos escolhidos no mês. */
  contractsPerPlan: Rate & { plans: number };
  /** Contratos sobre os ativos no mês. */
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

interface CohortRow {
  name: string;
  cohort: string | null;
  week: string | null;
  within7: bigint;
  total: bigint;
}

interface DatedRow {
  name: string;
  occurredAt: Date;
  to: string | null;
}

/** Eventos que já levam a turma (M7-05). */
const COHORT_EVENTS = ["active_week", "first_diagnosis", "first_plan", "first_path_change"];
/** Eventos contados pelo dia em que aconteceram. */
const DATED_EVENTS = [
  "signup_completed",
  "premium_interest",
  "partner_lead_sent",
  "partner_lead_status_changed",
  "first_plan",
];

const rateOf = (count: number, base: number, target: number): Rate => ({
  count,
  rate: base >= MIN_PEOPLE ? Math.round((count / base) * 10_000) / 10_000 : null,
  target,
});

/**
 * Agregados da seção 8 a partir dos eventos de uso (M7-05, RF-ADM-02, RNF-OPE-05). Os eventos não dizem quem:
 * aqui só se soma. Turma = semana do cadastro; taxa só com 30 pessoas ou mais na base (D-16).
 */
@Injectable()
export class MetricsService {
  constructor(private readonly prisma: PrismaService) {}

  async report(
    options: { cohorts: number; months: number },
    now = new Date(),
  ): Promise<MetricsReport> {
    const today = todayInSaoPaulo(now);
    const cohorts = Array.from({ length: options.cohorts }, (_, i) =>
      addDaysCivil(mondayOf(today), -7 * i),
    );
    const months = Array.from({ length: options.months }, (_, i) =>
      addMonthsCivil(firstOfMonth(today), -i).slice(0, 7),
    );
    const oldestCohort = cohorts.at(-1)!;
    const oldestMonth = `${months.at(-1)!}-01`;
    const start = oldestCohort < oldestMonth ? oldestCohort : oldestMonth;
    // Um dia de folga por causa do fuso: o corte fino é feito pelo dia em São Paulo.
    const since = civilDateToDb(addDaysCivil(start, -1));

    const [cohortRows, activeRows, datedRows] = await Promise.all([
      this.prisma.$queryRaw<CohortRow[]>`
        SELECT name,
               properties->>'cohort' AS cohort,
               properties->>'week' AS week,
               COUNT(*) FILTER (WHERE (properties->>'days')::int < 7) AS within7,
               COUNT(*) AS total
        FROM usage_events
        WHERE name = ANY(${COHORT_EVENTS}) AND occurred_at >= ${since}
          AND properties->>'cohort' >= ${oldestCohort}
        GROUP BY 1, 2, 3`,
      this.prisma.$queryRaw<{ month: string | null; total: bigint }[]>`
        SELECT properties->>'month' AS month, COUNT(*) AS total
        FROM usage_events
        WHERE name = 'active_month' AND occurred_at >= ${since}
          AND properties->>'month' >= ${months.at(-1)!}
        GROUP BY 1`,
      this.prisma.$queryRaw<DatedRow[]>`
        SELECT name, occurred_at AS "occurredAt", properties->>'to' AS "to"
        FROM usage_events
        WHERE name = ANY(${DATED_EVENTS}) AND occurred_at >= ${since}`,
    ]);

    const byCohort = (
      name: string,
      cohort: string,
      pick: (row: CohortRow) => bigint,
      week?: string,
    ) =>
      cohortRows
        .filter(
          (r) => r.name === name && r.cohort === cohort && (week === undefined || r.week === week),
        )
        .reduce((sum, r) => sum + Number(pick(r)), 0);
    const total = (r: CohortRow) => r.total;

    const signupsByCohort = new Map<string, number>();
    const byMonth = new Map<string, Record<string, number>>();
    for (const row of datedRows) {
      const day = todayInSaoPaulo(row.occurredAt);
      if (row.name === "signup_completed") {
        const cohort = mondayOf(day);
        signupsByCohort.set(cohort, (signupsByCohort.get(cohort) ?? 0) + 1);
        continue;
      }
      const name =
        row.name === "partner_lead_status_changed"
          ? row.to === "contracted"
            ? "contracts"
            : null
          : row.name;
      if (!name) continue;
      const month = byMonth.get(day.slice(0, 7)) ?? {};
      month[name] = (month[name] ?? 0) + 1;
      byMonth.set(day.slice(0, 7), month);
    }

    return {
      generatedAt: now.toISOString(),
      minPeople: MIN_PEOPLE,
      cohorts: cohorts.map((cohort): CohortMetrics => {
        const signups = signupsByCohort.get(cohort) ?? 0;
        const planners = byCohort("first_plan", cohort, total);
        return {
          cohort,
          signups,
          diagnosisIn7Days: {
            ...rateOf(
              byCohort("first_diagnosis", cohort, (r) => r.within7),
              signups,
              TARGETS.diagnosisIn7Days,
            ),
            final: today >= addDaysCivil(cohort, 14),
          },
          activeInWeek4: {
            ...rateOf(byCohort("active_week", cohort, total, "4"), signups, TARGETS.activeInWeek4),
            final: today >= addDaysCivil(cohort, 35),
          },
          pathChange: {
            ...rateOf(byCohort("first_path_change", cohort, total), planners, TARGETS.pathChange),
            planners,
          },
        };
      }),
      months: months.map((month): MonthMetrics => {
        const counts = byMonth.get(month) ?? {};
        const active = Number(activeRows.find((r) => r.month === month)?.total ?? 0);
        const contracts = counts.contracts ?? 0;
        const plans = counts.first_plan ?? 0;
        return {
          month,
          final: month < today.slice(0, 7),
          active,
          premiumClicks: rateOf(counts.premium_interest ?? 0, active, TARGETS.premiumClicks),
          leadsSent: counts.partner_lead_sent ?? 0,
          contracts,
          contractsPerPlan: { ...rateOf(contracts, plans, TARGETS.contractsPerPlan), plans },
          contractsPerActive: rateOf(contracts, active, TARGETS.contractsPerActive),
        };
      }),
    };
  }
}
