import { Injectable } from "@nestjs/common";

import { todayInSaoPaulo } from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";

/** Uma reserva feita antes de chamar a IA. Volta no `settle`, com o custo de verdade. */
export interface AiReservation {
  day: string;
  micros: bigint;
  userId: string;
}

/** Os dois tetos do dia, em milionésimos de real. */
export interface AiCaps {
  /** Teto de todo mundo junto (M5-02). */
  dailyCapMicros: bigint;
  /** Teto de cada pessoa (M7-14, RNF-OPE-04). */
  userDailyCapMicros: bigint;
}

/** Retrato do custo por pessoa num período, sem dizer quem é quem (M7-14). */
export interface AiCostSummary {
  /** Quantas pessoas usaram a IA no período. */
  users: number;
  requests: number;
  totalMicros: bigint;
  /** Média por pessoa que usou; 0 sem ninguém. */
  averagePerUserMicros: bigint;
  /** O maior gasto de uma pessoa num dia só. */
  maxUserDayMicros: bigint;
  /** Quantas vezes alguém chegou ao teto pessoal do dia (sobrou menos que um pedido). */
  userDaysAtCap: number;
}

/** O pedido passaria de um dos tetos: nada foi reservado. */
class OverCap extends Error {}

/**
 * Tetos de gasto com a IA por dia, em São Paulo: um de todo mundo (M5-02) e um por pessoa (M7-14).
 * Antes de cada pedido, reserva o máximo que ele pode custar nos dois, numa transação: pedidos ao mesmo
 * tempo não passam de nenhum teto, mesmo em duas instâncias. Depois, troca a reserva pelo custo de verdade.
 */
@Injectable()
export class AiBudgetService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * `null` quando o pedido passaria do teto da pessoa ou do teto de todo mundo. `requests` conta cada
   * reserva feita, de propósito: pedido que o provedor recusou também é tentativa e também custa. Pedido
   * barrado por um dos tetos não conta (a transação desfaz).
   */
  async reserve(
    userId: string,
    micros: bigint,
    caps: AiCaps,
    now = new Date(),
  ): Promise<AiReservation | null> {
    if (micros < 0n || micros > caps.dailyCapMicros || micros > caps.userDailyCapMicros) {
      return null;
    }
    const day = todayInSaoPaulo(now);
    try {
      await this.prisma.$transaction(async (tx) => {
        const mine = await tx.$executeRaw`
          INSERT INTO ai_user_spend_days (id, user_id, day, reserved_micros, requests)
          VALUES (gen_random_uuid(), ${userId}::uuid, ${day}::date, ${micros}, 1)
          ON CONFLICT (user_id, day) DO UPDATE
            SET reserved_micros = ai_user_spend_days.reserved_micros + EXCLUDED.reserved_micros,
                requests = ai_user_spend_days.requests + 1
            WHERE ai_user_spend_days.reserved_micros + ai_user_spend_days.spent_micros
              + EXCLUDED.reserved_micros <= ${caps.userDailyCapMicros}`;
        if (mine === 0) throw new OverCap();
        const everyone = await tx.$executeRaw`
          INSERT INTO ai_spend_days (id, day, reserved_micros)
          VALUES (gen_random_uuid(), ${day}::date, ${micros})
          ON CONFLICT (day) DO UPDATE
            SET reserved_micros = ai_spend_days.reserved_micros + EXCLUDED.reserved_micros
            WHERE ai_spend_days.reserved_micros + ai_spend_days.spent_micros + EXCLUDED.reserved_micros
              <= ${caps.dailyCapMicros}`;
        // Desfaz a reserva da pessoa: o pedido não sai.
        if (everyone === 0) throw new OverCap();
      });
    } catch (error) {
      if (error instanceof OverCap) return null;
      throw error;
    }
    return { day, micros, userId };
  }

  /** Solta a reserva e soma o custo de verdade. Fica no dia da reserva, mesmo depois da meia-noite. */
  async settle(reservation: AiReservation, spentMicros: bigint): Promise<void> {
    const spent = spentMicros < 0n ? 0n : spentMicros;
    await this.prisma.$transaction([
      this.prisma.$executeRaw`
        UPDATE ai_user_spend_days
        SET reserved_micros = GREATEST(reserved_micros - ${reservation.micros}, 0),
            spent_micros = spent_micros + ${spent}
        WHERE user_id = ${reservation.userId}::uuid AND day = ${reservation.day}::date`,
      this.prisma.$executeRaw`
        UPDATE ai_spend_days
        SET reserved_micros = GREATEST(reserved_micros - ${reservation.micros}, 0),
            spent_micros = spent_micros + ${spent}
        WHERE day = ${reservation.day}::date`,
    ]);
  }

  /** Quanto o dia já gastou, em milionésimos de real. Com `userId`, só o da pessoa. */
  async spentToday(now = new Date(), userId?: string): Promise<bigint> {
    const day = new Date(`${todayInSaoPaulo(now)}T00:00:00Z`);
    if (userId) {
      const mine = await this.prisma.aiUserSpendDay.findUnique({
        where: { userId_day: { userId, day } },
      });
      return mine?.spentMicros ?? 0n;
    }
    const row = await this.prisma.aiSpendDay.findUnique({ where: { day } });
    return row?.spentMicros ?? 0n;
  }

  /**
   * Custo por pessoa entre dois dias (`AAAA-MM-DD`, os dois inclusos), para medir antes e durante o beta
   * (RNF-OPE-04). Devolve só números de todo mundo junto: nenhum id sai daqui.
   */
  async costSummary(from: string, to: string, userDailyCapMicros: bigint): Promise<AiCostSummary> {
    const [row] = await this.prisma.$queryRaw<
      {
        users: bigint;
        requests: bigint | null;
        total: bigint | null;
        max_day: bigint | null;
        at_cap: bigint;
      }[]
    >`
      WITH per_user AS (
        SELECT user_id, SUM(spent_micros) AS spent, SUM(requests) AS requests
        FROM ai_user_spend_days
        WHERE day BETWEEN ${from}::date AND ${to}::date
        GROUP BY user_id
      )
      SELECT
        (SELECT COUNT(*) FROM per_user) AS users,
        (SELECT SUM(requests) FROM per_user)::bigint AS requests,
        (SELECT SUM(spent) FROM per_user)::bigint AS total,
        (SELECT MAX(spent_micros) FROM ai_user_spend_days
          WHERE day BETWEEN ${from}::date AND ${to}::date) AS max_day,
        (SELECT COUNT(*) FROM ai_user_spend_days
          WHERE day BETWEEN ${from}::date AND ${to}::date
            AND spent_micros * (requests + 1) >= ${userDailyCapMicros} * requests) AS at_cap`;
    const users = Number(row?.users ?? 0n);
    const total = row?.total ?? 0n;
    return {
      users,
      requests: Number(row?.requests ?? 0n),
      totalMicros: total,
      averagePerUserMicros: users > 0 ? total / BigInt(users) : 0n,
      maxUserDayMicros: row?.max_day ?? 0n,
      userDaysAtCap: Number(row?.at_cap ?? 0n),
    };
  }
}
