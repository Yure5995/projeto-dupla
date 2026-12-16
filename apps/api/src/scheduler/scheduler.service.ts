import { Injectable, Logger } from "@nestjs/common";
import type { OnApplicationBootstrap, OnModuleDestroy } from "@nestjs/common";

import { readEnv } from "../config/env";

export interface ScheduledJob {
  /** Nome curto e único, ex.: "recurrences.generate". */
  name: string;
  /** De quanto em quanto tempo roda, em milissegundos. */
  everyMs: number;
  run: () => Promise<unknown>;
}

/**
 * Agendador único da API (RNF-DAD-13): recorrências agora; lembretes, avisos de orçamento e fechamento do
 * mês depois. Cada área registra a sua tarefa no `onModuleInit`. As tarefas têm que ser seguras para
 * rodar duas vezes ou em duas instâncias ao mesmo tempo (por exemplo, com índice único e trava de linha):
 * aqui só se garante que a mesma tarefa não roda de novo, nesta instância, antes de a anterior acabar.
 *
 * Liga na subida, menos nos testes (ou com `SCHEDULER_ENABLED=false`). O teste chama `runNow`.
 */
@Injectable()
export class SchedulerService implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(SchedulerService.name);
  private readonly jobs = new Map<string, ScheduledJob>();
  private readonly running = new Set<string>();
  private readonly timers: NodeJS.Timeout[] = [];

  register(job: ScheduledJob): void {
    if (this.jobs.has(job.name)) throw new Error(`Tarefa repetida no agendador: ${job.name}`);
    this.jobs.set(job.name, job);
  }

  /** Roda agora. Devolve `false` se a mesma tarefa ainda está rodando. Erros vão para o log. */
  async runNow(name: string): Promise<boolean> {
    const job = this.jobs.get(name);
    if (!job) throw new Error(`Tarefa desconhecida no agendador: ${name}`);
    if (this.running.has(name)) return false;
    this.running.add(name);
    try {
      await job.run();
      return true;
    } catch (error) {
      // Só o tipo e a pilha, nunca dado de pessoa (RNF-SEG-39). A próxima rodada tenta de novo.
      this.logger.error(
        `Tarefa ${name} falhou: ${error instanceof Error ? error.stack : String(error)}`,
      );
      return false;
    } finally {
      this.running.delete(name);
    }
  }

  onApplicationBootstrap(): void {
    const env = readEnv();
    const enabled = env.SCHEDULER_ENABLED
      ? env.SCHEDULER_ENABLED === "true"
      : env.NODE_ENV !== "test";
    if (!enabled) return;
    for (const job of this.jobs.values()) {
      // Primeira rodada logo na subida, depois no intervalo.
      void this.runNow(job.name);
      const timer = setInterval(() => void this.runNow(job.name), job.everyMs);
      timer.unref();
      this.timers.push(timer);
    }
  }

  onModuleDestroy(): void {
    for (const timer of this.timers) clearInterval(timer);
    this.timers.length = 0;
  }
}
