import { Injectable, Logger } from "@nestjs/common";
import type { OnModuleInit } from "@nestjs/common";

import { PrismaService } from "../database/prisma.service";
import { SchedulerService } from "../scheduler/scheduler.service";
import { daysBefore, monthsBefore, RETENTION } from "./retention";

export const DATA_RETENTION_JOB = "privacy.data-retention";
const EVERY_MS = 60 * 60_000;
export const RETENTION_BATCH = 500;

export interface DataRetentionRun {
  loginCodes: number;
  sessions: number;
  historyEntries: number;
}

/**
 * Apaga os dados vencidos, pelo agendador (M7-10, RNF-SEG-34), com os prazos de `retention.ts`.
 * Apaga em lotes e é seguro rodar de novo ou em duas instâncias: o que já saiu não volta a aparecer.
 * No log, só quantas linhas saíram. Conta parada fica em `inactive-accounts.service.ts`.
 */
@Injectable()
export class DataRetentionService implements OnModuleInit {
  private readonly logger = new Logger(DataRetentionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly scheduler: SchedulerService,
  ) {}

  onModuleInit(): void {
    this.scheduler.register({ name: DATA_RETENTION_JOB, everyMs: EVERY_MS, run: () => this.run() });
  }

  async run(now = new Date()): Promise<DataRetentionRun> {
    const result = {
      loginCodes: await this.deleteLoginCodes(now),
      sessions: await this.deleteEndedSessions(now),
      historyEntries: await this.deleteOldHistory(now),
    };
    if (result.loginCodes + result.sessions + result.historyEntries > 0) {
      this.logger.log(result, "Dados vencidos apagados.");
    }
    return result;
  }

  private deleteLoginCodes(now: Date): Promise<number> {
    const where = { expiresAt: { lte: daysBefore(now, RETENTION.loginCodeAfterExpiryDays) } };
    return this.inBatches(async () => {
      const rows = await this.prisma.loginCode.findMany({
        where,
        select: { id: true },
        take: RETENTION_BATCH,
      });
      const { count } = await this.prisma.loginCode.deleteMany({
        where: { id: { in: rows.map((r) => r.id) } },
      });
      return { found: rows.length, deleted: count };
    });
  }

  /**
   * Antes de apagar a sessão, guarda em `users.last_used_at` o último uso dela: é por ele que a conta
   * parada é contada, e sem isso quem usou e saiu pareceria parado há muito tempo.
   */
  private deleteEndedSessions(now: Date): Promise<number> {
    const cutoff = daysBefore(now, RETENTION.endedSessionDays);
    // Saiu há 30 dias ou venceu há 30 dias: nos dois casos a sessão acabou há 30 dias ou mais.
    const ended = { OR: [{ revokedAt: { lte: cutoff } }, { expiresAt: { lte: cutoff } }] };
    return this.inBatches(async () => {
      const rows = await this.prisma.session.findMany({
        where: ended,
        select: { id: true, userId: true, lastUsedAt: true },
        take: RETENTION_BATCH,
      });
      const lastUse = new Map<string, Date>();
      for (const { userId, lastUsedAt } of rows) {
        const current = lastUse.get(userId);
        if (!current || lastUsedAt > current) lastUse.set(userId, lastUsedAt);
      }
      // Primeiro guarda, depois apaga. Sem transação de propósito: o valor só anda para a frente, então
      // parar no meio não perde nada, e um lote grande não estoura o tempo da transação.
      for (const [userId, lastUsedAt] of lastUse) {
        await this.prisma.user.updateMany({
          where: { id: userId, OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: lastUsedAt } }] },
          data: { lastUsedAt },
        });
      }
      const { count } = await this.prisma.session.deleteMany({
        where: { id: { in: rows.map((r) => r.id) }, ...ended },
      });
      return { found: rows.length, deleted: count };
    });
  }

  private deleteOldHistory(now: Date): Promise<number> {
    const where = { createdAt: { lte: monthsBefore(now, RETENTION.changeHistoryMonths) } };
    return this.inBatches(async () => {
      const rows = await this.prisma.auditLog.findMany({
        where,
        select: { id: true },
        take: RETENTION_BATCH,
      });
      const { count } = await this.prisma.auditLog.deleteMany({
        where: { id: { in: rows.map((r) => r.id) } },
      });
      return { found: rows.length, deleted: count };
    });
  }

  /** Repete enquanto vier lote cheio. Devolve o total apagado. */
  private async inBatches(batch: () => Promise<{ found: number; deleted: number }>) {
    let total = 0;
    for (;;) {
      const { found, deleted } = await batch();
      total += deleted;
      if (found < RETENTION_BATCH) return total;
    }
  }
}
