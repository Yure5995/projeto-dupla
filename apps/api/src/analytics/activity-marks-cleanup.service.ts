import { Injectable, Logger } from "@nestjs/common";
import type { OnModuleInit } from "@nestjs/common";

import { todayInSaoPaulo } from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { SchedulerService } from "../scheduler/scheduler.service";

export const ACTIVITY_MARKS_CLEANUP_JOB = "analytics.activity-marks-cleanup";
const EVERY_MS = 60 * 60_000;

/**
 * Apaga, pelo agendador, as marcas de `activity_marks` de período que já fechou (M7-05, RNF-SEG-34), para
 * não ficar um histórico de uso por pessoa: `week:N` depois que a semana N desde o cadastro acabou (da
 * semana 9 em diante nem se marca) e `month:AAAA-MM` dos meses antes do mês corrente em São Paulo. Nenhuma
 * conta muda: o evento já saiu e a marca de um período fechado não volta a ser lida. `diagnosis`, `plan` e
 * `path_change` ficam, para o marco contar uma vez por pessoa. Seguro rodar de novo ou em duas instâncias.
 */
@Injectable()
export class ActivityMarksCleanupService implements OnModuleInit {
  private readonly logger = new Logger(ActivityMarksCleanupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly scheduler: SchedulerService,
  ) {}

  onModuleInit(): void {
    this.scheduler.register({
      name: ACTIVITY_MARKS_CLEANUP_JOB,
      everyMs: EVERY_MS,
      run: () => this.run(),
    });
  }

  async run(now = new Date()): Promise<{ weeks: number; months: number }> {
    const weeks = await this.prisma.$executeRaw`
      DELETE FROM "activity_marks" AS m
      USING "users" AS u
      WHERE m."user_id" = u."id"
        AND m."mark" LIKE 'week:%'
        AND u."created_at" + make_interval(days => 7 * CAST(substring(m."mark" FROM 6) AS integer)) <= ${now}`;
    const currentMonth = `month:${todayInSaoPaulo(now).slice(0, 7)}`;
    const months = await this.prisma.$executeRaw`
      DELETE FROM "activity_marks"
      WHERE "mark" LIKE 'month:%' AND "mark" < ${currentMonth}`;
    // No log, só quantas saíram.
    if (weeks + months > 0)
      this.logger.log({ weeks, months }, "Marcas de período fechado apagadas.");
    return { weeks, months };
  }
}
