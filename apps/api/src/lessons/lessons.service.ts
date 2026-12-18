import { Injectable, Logger } from "@nestjs/common";

import { UsageEventsService } from "../analytics/usage-events.service";
import { PrismaService } from "../database/prisma.service";
import { LESSONS } from "./lessons.schemas";
import type { Lesson, LessonView } from "./lessons.schemas";

/** Progresso nas lições (M6-04, RF-EDU-03). É da pessoa, não do espaço: vale em qualquer aparelho dela. */
@Injectable()
export class LessonsService {
  private readonly logger = new Logger(LessonsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly usage: UsageEventsService,
  ) {}

  async list(userId: string): Promise<{ items: LessonView[] }> {
    const rows = await this.prisma.lessonCompletion.findMany({ where: { userId } });
    const doneAt = new Map(rows.map((row) => [row.lesson, row.completedAt.toISOString()]));
    return {
      items: LESSONS.map((lesson) => ({ lesson, completedAt: doneAt.get(lesson) ?? null })),
    };
  }

  /** Marcar de novo não muda a data nem conta outro evento (clique duplo, dois aparelhos). */
  async complete(userId: string, lesson: Lesson): Promise<LessonView> {
    const { count } = await this.prisma.lessonCompletion.createMany({
      data: [{ userId, lesson }],
      skipDuplicates: true,
    });
    if (count > 0) await this.trackCompleted(lesson);
    const row = await this.prisma.lessonCompletion.findUnique({
      where: { userId_lesson: { userId, lesson } },
    });
    // Sem linha aqui, outro aparelho desmarcou no mesmo instante.
    return { lesson, completedAt: row?.completedAt.toISOString() ?? null };
  }

  /** Desmarcar o que não estava marcado também dá certo. */
  async uncomplete(userId: string, lesson: Lesson): Promise<void> {
    await this.prisma.lessonCompletion.deleteMany({ where: { userId, lesson } });
  }

  /** Conta qual lição, nunca quem. Falha na métrica não desfaz a conclusão. */
  private async trackCompleted(lesson: Lesson): Promise<void> {
    await this.usage
      .track("lesson_completed", { lesson })
      .catch(() => this.logger.warn("Não foi possível registrar o evento de lição concluída."));
  }
}
