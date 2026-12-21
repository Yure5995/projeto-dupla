import { Injectable, Logger } from "@nestjs/common";
import type { OnModuleInit } from "@nestjs/common";
import { monthRange } from "@rumo/motor";
import { moneyCentsSchema } from "@rumo/tipos";
import type { BasisPoints, MoneyCents } from "@rumo/tipos";

import { EMAIL_CONTEXT } from "../auth/auth.constants";
import { addMonthsCivil, civilDateToDb, firstOfMonth, todayInSaoPaulo } from "../common/civil-date";
import { FieldCipher } from "../common/crypto/field-cipher";
import { PrismaService } from "../database/prisma.service";
import { Mailer } from "../mail/mailer";
import { SchedulerService } from "../scheduler/scheduler.service";
import { ReportsService } from "./reports.service";
import { monthName, REPORT_TEXTS as T } from "./reports.texts";

export const MONTH_CLOSING_JOB = "reports.monthClosing";
/** O agendador confere a cada hora; cada espaço recebe o aviso uma vez só por mês fechado. */
const EVERY_MS = 60 * 60 * 1000;
/** Antes dessa hora (São Paulo), não manda: o mesmo horário do lembrete de conta (M3-14). */
export const SEND_FROM_HOUR = 8;
/**
 * O aviso sai no dia 1. Se a API ficou parada no dia 1 (o plano grátis do Render dorme), ainda manda
 * até o dia 7; depois disso, o mês fica sem aviso, porque um "fechamento de novembro" no fim de
 * dezembro mais confunde do que ajuda. O resumo continua na rota.
 */
export const LAST_SEND_DAY = 7;
/** Quantas categorias entram em "onde mais gastou". */
export const CLOSING_TOP = 3;

export interface MonthClosingRun {
  /** O mês fechado que a rodada olhou, ou `null` fora da janela (antes das 8h ou depois do dia 7). */
  month: string | null;
  /** Espaços avisados nesta rodada. */
  spaces: number;
  /** Pessoas que receberam o e-mail. */
  emails: number;
  /** Envios que falharam e ficam para a próxima rodada. */
  failed: number;
}

/** Resumo do mês fechado (RF-REL-05): quanto entrou, saiu, sobrou e onde mais gastou. */
export interface MonthClosingView {
  month: string;
  income: MoneyCents;
  expense: MoneyCents;
  /** Entrou menos saiu. Negativo quando o mês fechou no vermelho. */
  surplus: MoneyCents;
  /** As categorias principais com mais gasto, até 3, da maior para a menor. */
  topCategories: {
    categoryId: string | null;
    name: string | null;
    amount: MoneyCents;
    /** Parte do gasto do mês, em pontos-base (10.000 = 100%). */
    share: BasisPoints;
  }[];
  /** Frases prontas para a tela, na ordem: entrou e saiu, sobrou ou faltou, onde mais gastou. */
  messages: string[];
}

function hourInSaoPaulo(now: Date): number {
  const hour = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    hour: "numeric",
    hourCycle: "h23",
  }).format(now);
  return Number(hour);
}

/** O mês que acabou de fechar: o anterior ao de hoje. */
export function closedMonth(today: string): string {
  return addMonthsCivil(firstOfMonth(today), -1).slice(0, 7);
}

/**
 * Fechamento do mês (M3-30, RF-REL-05), pelo agendador único (M2-07).
 *
 * No dia 1, a partir das 8h de São Paulo, cada espaço que lançou entrada ou gasto no mês que fechou
 * ganha um e-mail por pessoa avisando que o fechamento está pronto. O e-mail não leva valor, como o
 * lembrete de conta (M3-14): o resumo fica no app, na rota `GET /v1/reports/:month/closing`, calculado
 * na hora com o mesmo relatório do M3-24, sem filtro.
 *
 * Seguro para rodar duas vezes ou em duas instâncias: antes de mandar, grava a linha em
 * `month_closings` (índice único por espaço e mês); só quem gravou manda. Se o envio falhar, a linha é
 * apagada e a próxima rodada tenta de novo.
 */
@Injectable()
export class MonthClosingService implements OnModuleInit {
  private readonly logger = new Logger(MonthClosingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly cipher: FieldCipher,
    private readonly mailer: Mailer,
    private readonly scheduler: SchedulerService,
    private readonly reports: ReportsService,
  ) {}

  onModuleInit(): void {
    this.scheduler.register({ name: MONTH_CLOSING_JOB, everyMs: EVERY_MS, run: () => this.run() });
  }

  async run(now: Date = new Date()): Promise<MonthClosingRun> {
    const today = todayInSaoPaulo(now);
    const result: MonthClosingRun = { month: null, spaces: 0, emails: 0, failed: 0 };
    if (hourInSaoPaulo(now) < SEND_FROM_HOUR || Number(today.slice(8, 10)) > LAST_SEND_DAY)
      return result;

    const month = closedMonth(today);
    result.month = month;
    const { from, to } = monthRange(month);
    const spaces = await this.prisma.space.findMany({
      where: {
        deletedAt: null,
        monthClosings: { none: { month } },
        entries: {
          some: {
            deletedAt: null,
            kind: { in: ["income", "expense"] },
            date: { gte: civilDateToDb(from), lte: civilDateToDb(to) },
          },
        },
      },
      select: { id: true },
    });
    if (spaces.length === 0) return result;

    const claimed = await this.prisma.monthClosing.createManyAndReturn({
      data: spaces.map((space) => ({ spaceId: space.id, month })),
      skipDuplicates: true,
      select: { id: true, spaceId: true },
    });

    const name = monthName(month);
    for (const claim of claimed) {
      const members = await this.prisma.spaceMember.findMany({
        where: { spaceId: claim.spaceId, user: { deletedAt: null } },
        select: { user: { select: { emailCiphertext: true } } },
      });
      try {
        for (const { user } of members) {
          const email = this.cipher.decrypt(user.emailCiphertext, EMAIL_CONTEXT);
          await this.mailer.sendMonthClosing(email, name);
          result.emails += 1;
        }
        result.spaces += 1;
      } catch (error) {
        // Solta o espaço para a próxima rodada. No log, só o tipo do erro (RNF-SEG-39).
        await this.prisma.monthClosing.deleteMany({ where: { id: claim.id } });
        result.failed += 1;
        this.logger.error(
          `Aviso de fechamento do mês não foi enviado: ${error instanceof Error ? error.name : "erro"}`,
        );
      }
    }
    return result;
  }

  /** O resumo do mês da pessoa. Mês sem lançamento volta zerado, com uma frase dizendo isso. */
  async closing(userId: string, month: string): Promise<MonthClosingView> {
    const report = await this.reports.monthly(userId, month, {
      accountIds: [],
      cardIds: [],
      categoryIds: [],
      tagIds: [],
    });
    const { income, expense, surplus } = report.last12Months.at(-1)!;
    const topCategories = report.byCategory.categories.slice(0, CLOSING_TOP).map((c) => ({
      categoryId: c.categoryId,
      name: c.name,
      amount: c.amount,
      share: c.share,
    }));

    const messages: string[] = [];
    if (income === 0 && expense === 0 && topCategories.length === 0) {
      messages.push(T.closingEmpty(month));
    } else {
      messages.push(T.closingMoves(month, income, expense));
      messages.push(
        surplus >= 0
          ? T.closingSurplus(surplus)
          : T.closingShortfall(moneyCentsSchema.parse(-surplus)),
      );
      if (topCategories.length > 0)
        messages.push(
          T.closingTop(
            topCategories.map((c) => ({ name: c.name ?? T.uncategorized, amount: c.amount })),
          ),
        );
    }
    return { month, income, expense, surplus, topCategories, messages };
  }
}
