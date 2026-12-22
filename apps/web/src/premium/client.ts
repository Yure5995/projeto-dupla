// Cliente do teste do Premium (M6-11, `GET /v1/premium` e `PUT /v1/premium/interest`). Em produção é
// sempre a API; fora dela, sem NEXT_PUBLIC_AUTH_API=1, usa um mock em memória com dados de exemplo.
import { call, type Result } from "../entries/client";

/** Normal, com IA, e para duas pessoas com IA para as duas (D-19). */
export type PremiumPlanId = "standard" | "ai" | "ai_pair";

export interface PremiumView {
  /** Os planos na ordem da tela, com o preço por mês em centavos que a API manda. Nada é cobrado. */
  plans: { id: PremiumPlanId; priceCents: number }[];
  /** A pessoa já escolheu um plano neste mês. */
  interestedThisMonth: boolean;
}

export interface PremiumClient {
  readonly mock: boolean;
  get(): Promise<Result<PremiumView>>;
  registerInterest(plan: PremiumPlanId): Promise<Result<PremiumView>>;
}

export const httpPremiumClient: PremiumClient = {
  mock: false,
  get: () => call<PremiumView>("GET", "/premium"),
  registerInterest: (plan) => call<PremiumView>("PUT", "/premium/interest", { plan }),
};

/** Mock em memória. Some ao recarregar a página. */
export function createMockPremiumClient(): PremiumClient {
  let view: PremiumView = {
    plans: [
      { id: "standard", priceCents: 2000 },
      { id: "ai", priceCents: 3000 },
      { id: "ai_pair", priceCents: 4000 },
    ],
    interestedThisMonth: false,
  };
  return {
    mock: true,
    async get() {
      return { ok: true, value: view };
    },
    async registerInterest() {
      view = { ...view, interestedThisMonth: true };
      return { ok: true, value: view };
    },
  };
}

export function premiumClient(): PremiumClient {
  const useApi = process.env.NODE_ENV === "production" || process.env.NEXT_PUBLIC_AUTH_API === "1";
  return useApi ? httpPremiumClient : createMockPremiumClient();
}
