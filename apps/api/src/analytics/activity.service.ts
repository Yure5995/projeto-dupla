import { Injectable, Logger } from "@nestjs/common";

import { todayInSaoPaulo } from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { cohortOf, daysSince, weekSince } from "./cohort";
import { UsageEventsService } from "./usage-events.service";

/** Só as 8 primeiras semanas desde o cadastro entram na conta das turmas (a meta é a semana 4). */
export const TRACKED_WEEKS = 8;

/** Marcos que contam uma vez por pessoa, cada um com o seu evento de uso. */
export type FirstMilestone = "diagnosis" | "plan" | "path_change";

const MILESTONE_EVENT: Record<FirstMilestone, string> = {
  diagnosis: "first_diagnosis",
  plan: "first_plan",
  path_change: "first_path_change",
};

/** Quantas pessoas a memória guarda antes de recomeçar. Só evita ir ao banco a cada pedido. */
const SEEN_LIMIT = 50_000;

/**
 * Métricas por pessoa sem guardar quem no evento (M7-05, RNF-OPE-05). A tabela `activity_marks` lembra que a
 * pessoa já contou; o evento sai só da primeira vez, com a turma (semana do cadastro) e nunca com quem.
 * Tudo aqui é melhor esforço: falha na métrica nunca derruba o pedido da pessoa.
 */
@Injectable()
export class ActivityService {
  private readonly logger = new Logger(ActivityService.name);
  /** Quem já foi marcado hoje, para ir ao banco no máximo uma vez por pessoa e dia. */
  private seen = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly usage: UsageEventsService,
  ) {}

  /** A pessoa fez uma ação no app: conta como ativa na semana desde o cadastro e no mês (seção 8). */
  async markActive(userId: string, now = new Date()): Promise<void> {
    const key = `${userId}|${todayInSaoPaulo(now)}`;
    if (this.seen.has(key)) return;
    try {
      const signedUpAt = await this.signedUpAt(userId);
      if (!signedUpAt) return;
      const cohort = cohortOf(signedUpAt);
      const month = todayInSaoPaulo(now).slice(0, 7);
      if (await this.markOnce(userId, `month:${month}`)) {
        await this.usage.track("active_month", { month });
      }
      const week = weekSince(signedUpAt, now);
      if (week <= TRACKED_WEEKS && (await this.markOnce(userId, `week:${week}`))) {
        await this.usage.track("active_week", { cohort, week });
      }
      if (this.seen.size >= SEEN_LIMIT) this.seen = new Set();
      this.seen.add(key);
    } catch (error) {
      this.logger.warn({ err: error }, "Não foi possível marcar a pessoa como ativa.");
    }
  }

  /** Primeiro diagnóstico, primeiro plano ou primeira troca de caminho da pessoa. Repetir não conta de novo. */
  async markFirst(userId: string, milestone: FirstMilestone, now = new Date()): Promise<void> {
    try {
      const signedUpAt = await this.signedUpAt(userId);
      if (!signedUpAt || !(await this.markOnce(userId, milestone))) return;
      await this.usage.track(MILESTONE_EVENT[milestone], {
        cohort: cohortOf(signedUpAt),
        days: daysSince(signedUpAt, now),
      });
    } catch (error) {
      this.logger.warn({ err: error, milestone }, "Não foi possível registrar o marco da métrica.");
    }
  }

  private async signedUpAt(userId: string): Promise<Date | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { createdAt: true, deletedAt: true },
    });
    return user && user.deletedAt === null ? user.createdAt : null;
  }

  /** Verdadeiro só para quem grava a marca: dois pedidos ao mesmo tempo não contam duas vezes. */
  private async markOnce(userId: string, mark: string): Promise<boolean> {
    const { count } = await this.prisma.activityMark.createMany({
      data: [{ userId, mark }],
      skipDuplicates: true,
    });
    return count > 0;
  }
}
