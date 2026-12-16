import { Controller, Get } from "@nestjs/common";
import { monthRange, monthSummary } from "@rumo/motor";
import { civilDateSchema, moneyCentsSchema } from "@rumo/tipos";

import { AccountsService } from "../accounts/accounts.service";
import { CurrentAuth } from "../auth/auth.guard";
import type { AuthContext } from "../auth/sessions.service";
import { civilDateToDb, dbToCivilDate, todayInSaoPaulo } from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { SpacesService } from "../spaces/spaces.service";

@Controller("home")
export class HomeController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly prisma: PrismaService,
    private readonly spaces: SpacesService,
  ) {}

  @Get("summary")
  async summary(@CurrentAuth() auth: AuthContext) {
    const spaceId = await this.spaces.personalSpaceId(auth.userId);
    const month = todayInSaoPaulo().slice(0, 7);
    const { from, to } = monthRange(month);
    const [accounts, entries] = await Promise.all([
      this.accounts.list(auth.userId, false),
      this.prisma.entry.findMany({
        where: {
          spaceId,
          deletedAt: null,
          kind: { in: ["income", "expense"] },
          date: { lte: civilDateToDb(to) },
          OR: [{ date: { gte: civilDateToDb(from) } }, { kind: "expense", paid: false }],
        },
        select: {
          kind: true,
          date: true,
          paid: true,
          movements: { select: { accountId: true, amount: true } },
        },
      }),
    ]);
    const summary = monthSummary(
      entries.map((entry) => ({
        kind: entry.kind,
        date: civilDateSchema.parse(dbToCivilDate(entry.date)),
        paid: entry.paid,
        movements: entry.movements.map((movement) => ({
          accountId: movement.accountId,
          amount: moneyCentsSchema.parse(Number(movement.amount)),
        })),
      })),
      month,
    );
    return { ...summary, balance: accounts.total };
  }
}
