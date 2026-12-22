import { Inject, Injectable } from "@nestjs/common";

import { addDaysCivil, todayInSaoPaulo } from "../../common/civil-date";
import { PrismaService } from "../../database/prisma.service";

export const AI_MESSAGE_LIMIT = Symbol("AI_MESSAGE_LIMIT");

/** Um lugar reservado no limite do dia. Volta no `release` se a IA não respondeu. */
export interface MessageSlot {
  day: string;
  /** Quantas a pessoa já usou no dia, contando esta. */
  used: number;
}

/**
 * Limite de mensagens por pessoa por dia em São Paulo (RNF-SEG-42, D-18: 30). Conta num comando só, então
 * duas mensagens ao mesmo tempo (ou em duas instâncias) não passam do limite. A contagem fica numa tabela
 * própria: apagar a conversa não devolve mensagens ao dia.
 */
@Injectable()
export class MessageLimitService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(AI_MESSAGE_LIMIT) readonly perDay: number,
  ) {}

  /** `null` quando a pessoa já mandou todas as mensagens do dia. */
  async reserve(userId: string, now = new Date()): Promise<MessageSlot | null> {
    const day = todayInSaoPaulo(now);
    const rows = await this.prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO ai_message_days (user_id, day, count)
      VALUES (${userId}::uuid, ${day}::date, 1)
      ON CONFLICT (user_id, day) DO UPDATE
        SET count = ai_message_days.count + 1
        WHERE ai_message_days.count < ${this.perDay}
      RETURNING count`;
    const used = rows[0]?.count;
    return used === undefined || used > this.perDay ? null : { day, used };
  }

  /** Devolve o lugar quando a IA não respondeu: a pessoa não perde a mensagem do dia. */
  async release(userId: string, slot: MessageSlot): Promise<void> {
    await this.prisma.$executeRaw`
      UPDATE ai_message_days SET count = GREATEST(count - 1, 0)
      WHERE user_id = ${userId}::uuid AND day = ${slot.day}::date`;
  }

  /** Segundos até a meia-noite de São Paulo (UTC−3, sem horário de verão desde 2019). */
  secondsUntilTomorrow(now = new Date()): number {
    const tomorrow = Date.parse(`${addDaysCivil(todayInSaoPaulo(now), 1)}T00:00:00-03:00`);
    return Math.max(1, Math.ceil((tomorrow - now.getTime()) / 1000));
  }
}
