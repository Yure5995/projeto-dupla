import { Injectable } from "@nestjs/common";

import { todayInSaoPaulo } from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";

/** Uma reserva feita antes de chamar a IA. Volta no `settle`, com o custo de verdade. */
export interface AiReservation {
  day: string;
  micros: bigint;
}

/**
 * Teto de gasto com a IA por dia, em São Paulo (M5-02). Antes de cada pedido, reserva o máximo que ele
 * pode custar, num comando só: pedidos ao mesmo tempo não passam do teto, mesmo em duas instâncias.
 * Depois, troca a reserva pelo custo de verdade.
 */
@Injectable()
export class AiBudgetService {
  constructor(private readonly prisma: PrismaService) {}

  /** `null` quando o pedido passaria do teto do dia. */
  async reserve(
    micros: bigint,
    dailyCapMicros: bigint,
    now = new Date(),
  ): Promise<AiReservation | null> {
    if (micros < 0n || micros > dailyCapMicros) return null;
    const day = todayInSaoPaulo(now);
    const rows = await this.prisma.$executeRaw`
      INSERT INTO ai_spend_days (id, day, reserved_micros)
      VALUES (gen_random_uuid(), ${day}::date, ${micros})
      ON CONFLICT (day) DO UPDATE
        SET reserved_micros = ai_spend_days.reserved_micros + EXCLUDED.reserved_micros
        WHERE ai_spend_days.reserved_micros + ai_spend_days.spent_micros + EXCLUDED.reserved_micros
          <= ${dailyCapMicros}`;
    return rows > 0 ? { day, micros } : null;
  }

  /** Solta a reserva e soma o custo de verdade. Fica no dia da reserva, mesmo depois da meia-noite. */
  async settle(reservation: AiReservation, spentMicros: bigint): Promise<void> {
    await this.prisma.$executeRaw`
      UPDATE ai_spend_days
      SET reserved_micros = GREATEST(reserved_micros - ${reservation.micros}, 0),
          spent_micros = spent_micros + ${spentMicros < 0n ? 0n : spentMicros}
      WHERE day = ${reservation.day}::date`;
  }

  /** Quanto o dia já gastou, em milionésimos de real. */
  async spentToday(now = new Date()): Promise<bigint> {
    const row = await this.prisma.aiSpendDay.findUnique({
      where: { day: new Date(`${todayInSaoPaulo(now)}T00:00:00Z`) },
    });
    return row?.spentMicros ?? 0n;
  }
}
