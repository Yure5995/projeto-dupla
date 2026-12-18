import { Injectable } from "@nestjs/common";
import { debtOverview } from "@rumo/motor";
import { basisPointsSchema, moneyCentsSchema } from "@rumo/tipos";
import { civilDateToDb, todayInSaoPaulo } from "../common/civil-date";
import { PrismaService } from "../database/prisma.service";
import { SpacesService } from "../spaces/spaces.service";

@Injectable()
export class DebtsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly spaces: SpacesService,
  ) {}

  async overview(userId: string) {
    const spaceId = await this.spaces.personalSpaceId(userId);
    const today = todayInSaoPaulo();
    const start = civilDateToDb(today.slice(0, 7) + "-01");
    const [debts, income] = await this.prisma.$transaction([
      this.prisma.debt.findMany({
        where: { spaceId, deletedAt: null },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: {
          id: true,
          kind: true,
          description: true,
          monthlyPayment: true,
          remainingInstallments: true,
          remainingPrincipal: true,
          monthlyRate: true,
        },
      }),
      this.prisma.movement.aggregate({
        where: {
          cashDate: { gte: start, lte: civilDateToDb(today) },
          entry: { spaceId, kind: "income", paid: true, deletedAt: null },
        },
        _sum: { amount: true },
      }),
    ]);
    const monthlyIncome = moneyCentsSchema.parse(Number(income._sum.amount ?? 0n));
    const input = debts.map((debt) => ({
      ...debt,
      monthlyPayment: moneyCentsSchema.parse(Number(debt.monthlyPayment)),
      remainingPrincipal:
        debt.remainingPrincipal === null
          ? null
          : moneyCentsSchema.parse(Number(debt.remainingPrincipal)),
      monthlyRate: debt.monthlyRate === null ? null : basisPointsSchema.parse(debt.monthlyRate),
    }));
    const overview = debtOverview(input, monthlyIncome);
    const details = new Map(debts.map(({ id, kind, description }) => [id, { kind, description }]));
    return {
      ...overview,
      monthlyIncome,
      debts: overview.debts.map((debt) => ({ ...debt, ...details.get(debt.id)! })),
    };
  }
}
