import { Injectable, Logger } from "@nestjs/common";

import { UsageEventsService } from "../analytics/usage-events.service";
import { civilDateToDb, firstOfMonth, todayInSaoPaulo } from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { PREMIUM_PRICE_CENTS } from "./premium.offer";

export interface PremiumView {
  /** Preço por mês que o botão mostra, em centavos (D-19). Nada é cobrado. */
  priceCents: number;
  /** A pessoa já clicou em "Quero o Premium" neste mês (fuso de São Paulo). */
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
    return { priceCents: PREMIUM_PRICE_CENTS, interestedThisMonth: row !== null };
  }

  /** Clicar de novo no mesmo mês (clique duplo, dois aparelhos) não conta outro evento. */
  async registerInterest(userId: string, now = new Date()): Promise<PremiumView> {
    const { count } = await this.prisma.premiumInterest.createMany({
      data: [{ userId, month: monthOf(now) }],
      skipDuplicates: true,
    });
    if (count > 0) await this.trackInterest();
    return { priceCents: PREMIUM_PRICE_CENTS, interestedThisMonth: true };
  }

  /** Conta o preço que a pessoa viu, nunca quem. Falha na métrica não desfaz o clique. */
  private async trackInterest(): Promise<void> {
    await this.usage
      .track("premium_interest", { priceCents: PREMIUM_PRICE_CENTS })
      .catch(() =>
        this.logger.warn("Não foi possível registrar o evento de interesse no Premium."),
      );
  }
}

function monthOf(now: Date): Date {
  return civilDateToDb(firstOfMonth(todayInSaoPaulo(now)));
}
