import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { UsageEventsService } from "../src/analytics/usage-events.service";
import { PREMIUM_PRICE_CENTS } from "../src/premium/premium.offer";
import { PremiumService } from "../src/premium/premium.service";
import { startTestApp } from "./support/test-app";
import type { TestApp } from "./support/test-app";

// Teste do Premium (M6-11, RF-PRE-01). "Outro usuário não acessa" fica em `ownership.test.ts`.

let t: TestApp;

beforeAll(async () => {
  t = await startTestApp();
});
afterEach(() => {
  vi.restoreAllMocks();
});
afterAll(async () => {
  await t.close();
});

describe("Premium", () => {
  it("mostra o preço da D-19 e que a pessoa ainda não clicou", async () => {
    const user = await t.signIn("premium-novo");
    const res = await user.get("/v1/premium");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ priceCents: 1490, interestedThisMonth: false });
    expect(PREMIUM_PRICE_CENTS).toBe(1490);
  });

  it("registra o interesse; repetir no mesmo mês não conta outro evento", async () => {
    const user = await t.signIn("premium-clica");
    const track = vi.spyOn(t.app.get(UsageEventsService), "track");

    const first = await user.put("/v1/premium/interest");
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ priceCents: 1490, interestedThisMonth: true });
    expect((await user.put("/v1/premium/interest")).body).toEqual(first.body);
    expect((await user.get("/v1/premium")).body.interestedThisMonth).toBe(true);

    // Os eventos de pessoa ativa (M7-05) ficam de fora.
    const calls = track.mock.calls.filter(([name]) => !name.startsWith("active_"));
    expect(calls).toEqual([["premium_interest", { priceCents: 1490 }]]);
  });

  it("o evento não diz quem clicou", async () => {
    const user = await t.signIn("premium-evento");
    await user.put("/v1/premium/interest");
    const [event] = await t.prisma.usageEvent.findMany({
      where: { name: "premium_interest" },
      orderBy: { id: "desc" },
      take: 1,
    });
    expect(event?.properties).toEqual({ priceCents: 1490 });
  });

  it("conta de novo no mês seguinte, no fuso de São Paulo", async () => {
    const { id: userId } = await t.signIn("premium-mes");
    const premium = t.app.get(PremiumService);
    const track = vi.spyOn(t.app.get(UsageEventsService), "track");

    // 31/01 às 23h em São Paulo já é 01/02 em UTC, mas ainda é janeiro para a pessoa.
    const janEnd = new Date("2027-02-01T02:00:00Z");
    const febStart = new Date("2027-02-01T03:30:00Z");
    await premium.registerInterest(userId, janEnd);
    expect((await premium.get(userId, febStart)).interestedThisMonth).toBe(false);
    await premium.registerInterest(userId, febStart);
    await premium.registerInterest(userId, febStart);
    expect(track).toHaveBeenCalledTimes(2);
    expect(await t.prisma.premiumInterest.count({ where: { userId } })).toBe(2);
  });

  it("falha na métrica não desfaz o clique", async () => {
    const user = await t.signIn("premium-metrica");
    vi.spyOn(t.app.get(UsageEventsService), "track").mockRejectedValue(new Error("banco fora"));
    expect((await user.put("/v1/premium/interest")).status).toBe(200);
    expect((await user.get("/v1/premium")).body.interestedThisMonth).toBe(true);
  });
});
