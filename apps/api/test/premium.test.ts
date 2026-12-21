import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { UsageEventsService } from "../src/analytics/usage-events.service";
import { PremiumService } from "../src/premium/premium.service";
import { startTestApp } from "./support/test-app";
import type { TestApp } from "./support/test-app";

// Teste do Premium (M6-11, RF-PRE-01). "Outro usuário não acessa" fica em `ownership.test.ts`.

let t: TestApp;

/** Os três planos da D-19, na ordem da tela. */
const plans = [
  { id: "standard", priceCents: 2000 },
  { id: "ai", priceCents: 3000 },
  { id: "ai_pair", priceCents: 4000 },
];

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
  it("mostra os três planos da D-19 e que a pessoa ainda não escolheu", async () => {
    const user = await t.signIn("premium-novo");
    const res = await user.get("/v1/premium");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ plans, interestedThisMonth: false });
  });

  it("registra o plano escolhido; escolher de novo no mesmo mês não conta outro evento", async () => {
    const user = await t.signIn("premium-clica");
    const track = vi.spyOn(t.app.get(UsageEventsService), "track");

    const first = await user.put("/v1/premium/interest").send({ plan: "ai" });
    expect(first.status).toBe(200);
    expect(first.body).toEqual({ plans, interestedThisMonth: true });
    const other = await user.put("/v1/premium/interest").send({ plan: "ai_pair" });
    expect(other.body).toEqual(first.body);
    expect((await user.get("/v1/premium")).body.interestedThisMonth).toBe(true);

    // Os eventos de pessoa ativa (M7-05) ficam de fora.
    const calls = track.mock.calls.filter(([name]) => !name.startsWith("active_"));
    expect(calls).toEqual([["premium_interest", { plan: "ai", priceCents: 3000 }]]);
  });

  it.each(plans)(
    "o evento guarda só o plano $id e o preço, sem quem escolheu",
    async ({ id, priceCents }) => {
      const user = await t.signIn(`premium-evento-${id}`);
      await user.put("/v1/premium/interest").send({ plan: id });
      const [event] = await t.prisma.usageEvent.findMany({
        where: { name: "premium_interest" },
        orderBy: { id: "desc" },
        take: 1,
      });
      expect(event?.properties).toEqual({ plan: id, priceCents });
    },
  );

  it("recusa plano que não existe, pedido sem plano e preço mandado pelo aparelho", async () => {
    const user = await t.signIn("premium-invalido");
    const bodies = [{ plan: "free" }, {}, { plan: "ai", priceCents: 1 }];
    for (const body of bodies)
      expect((await user.put("/v1/premium/interest").send(body)).status).toBe(400);
    expect((await user.get("/v1/premium")).body.interestedThisMonth).toBe(false);
  });

  it("conta de novo no mês seguinte, no fuso de São Paulo", async () => {
    const { id: userId } = await t.signIn("premium-mes");
    const premium = t.app.get(PremiumService);
    const track = vi.spyOn(t.app.get(UsageEventsService), "track");

    // 31/01 às 23h em São Paulo já é 01/02 em UTC, mas ainda é janeiro para a pessoa.
    const janEnd = new Date("2027-02-01T02:00:00Z");
    const febStart = new Date("2027-02-01T03:30:00Z");
    await premium.registerInterest(userId, "standard", janEnd);
    expect((await premium.get(userId, febStart)).interestedThisMonth).toBe(false);
    await premium.registerInterest(userId, "standard", febStart);
    await premium.registerInterest(userId, "standard", febStart);
    expect(track).toHaveBeenCalledTimes(2);
    expect(await t.prisma.premiumInterest.count({ where: { userId } })).toBe(2);
  });

  it("falha na métrica não desfaz o clique", async () => {
    const user = await t.signIn("premium-metrica");
    vi.spyOn(t.app.get(UsageEventsService), "track").mockRejectedValue(new Error("banco fora"));
    expect((await user.put("/v1/premium/interest").send({ plan: "standard" })).status).toBe(200);
    expect((await user.get("/v1/premium")).body.interestedThisMonth).toBe(true);
  });
});
