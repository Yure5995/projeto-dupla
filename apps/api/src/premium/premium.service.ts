import { Injectable, Logger } from "@nestjs/common";

import { UsageEventsService } from "../analytics/usage-events.service";
import { civilDateToDb, firstOfMonth, todayInSaoPaulo } from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { PREMIUM_PLAN_IDS, PREMIUM_PRICE_CENTS, type PremiumPlanId } from "./premium.offer";

export interface PremiumView {
  /** Os planos na ordem da tela, com o preço por mês em centavos (D-19). Nada é cobrado. */
  plans: { id: PremiumPlanId; priceCents: number }[];
  /** A pessoa já escolheu um plano neste mês (fuso de São Paulo). */
  interestedThisMonth: boolean;
}

/** Teste do Premium (M6-11, RF-PRE-01): registra o interesse e agradece. Sem cartão, checkout ou cobrança. */
@Injectable()
export class PremiumService {
  private readonly logger = new Logger(PremiumService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly usage: UsageEventsService,
  ) {}

  async get(userId: string, now = new Date()): Promise<PremiumView> {
    const row = await this.prisma.premiumInterest.findUnique({
      where: { userId_month: { userId, month: monthOf(now) } },
    });
    return viewOf(row !== null);
  }

  /** Escolher de novo no mesmo mês (clique duplo, dois aparelhos, outro plano) não conta outro evento. */
  async registerInterest(
    userId: string,
    plan: PremiumPlanId,
    now = new Date(),
  ): Promise<PremiumView> {
    const { count } = await this.prisma.premiumInterest.createMany({
      data: [{ userId, month: monthOf(now) }],
      skipDuplicates: true,
    });
    if (count > 0) await this.trackInterest(plan);
    return viewOf(true);
  }

  /** Conta o plano e o preço que a pessoa viu, nunca quem. Falha na métrica não desfaz o clique. */
  private async trackInterest(plan: PremiumPlanId): Promise<void> {
    await this.usage
      .track("premium_interest", { plan, priceCents: PREMIUM_PRICE_CENTS[plan] })
      .catch(() =>
        this.logger.warn("Não foi possível registrar o evento de interesse no Premium."),
      );
  }
}

function viewOf(interestedThisMonth: boolean): PremiumView {
  const plans = PREMIUM_PLAN_IDS.map((id) => ({ id, priceCents: PREMIUM_PRICE_CENTS[id] }));
  return { plans, interestedThisMonth };
}

function monthOf(now: Date): Date {
  return civilDateToDb(firstOfMonth(todayInSaoPaulo(now)));
}
