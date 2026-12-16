import { describe, expect, it } from "vitest";
import { entrySchema } from "../src/index.js";

const base = { date: "2027-03-07", paid: true };
const transfer = (movements: unknown) => ({ ...base, kind: "transfer", movements });

describe("lançamentos", () => {
  it("aceita transferência com duas contas que somam zero", () => {
    const ok = transfer([
      { accountId: "corrente", amount: -100 },
      { accountId: "poupanca", amount: 100 },
    ]);
    expect(entrySchema.safeParse(ok).success).toBe(true);
  });

  it("recusa transferência que não soma zero, na mesma conta ou com um movimento", () => {
    const cases = [
      [
        { accountId: "a", amount: -100 },
        { accountId: "b", amount: 90 },
      ],
      [
        { accountId: "a", amount: -100 },
        { accountId: "a", amount: 100 },
      ],
      [{ accountId: "a", amount: -100 }],
    ];
    for (const movements of cases)
      expect(entrySchema.safeParse(transfer(movements)).success).toBe(false);
  });

  it("recusa sinal errado, movimento zero e dois movimentos fora da transferência", () => {
    const single = (kind: string, amount: number) => ({
      ...base,
      kind,
      movements: [{ accountId: "a", amount }],
    });
    expect(entrySchema.safeParse(single("income", -1)).success).toBe(false);
    expect(entrySchema.safeParse(single("expense", 1)).success).toBe(false);
    expect(entrySchema.safeParse(single("adjustment", 0)).success).toBe(false);
    expect(entrySchema.safeParse(single("adjustment", -1)).success).toBe(true);
    const double = {
      ...base,
      kind: "expense",
      movements: [
        { accountId: "a", amount: -1 },
        { accountId: "b", amount: -1 },
      ],
    };
    expect(entrySchema.safeParse(double).success).toBe(false);
  });
});
