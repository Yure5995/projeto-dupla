// Cliente do teste do Premium (M6-11, `GET /v1/premium` e `PUT /v1/premium/interest`). Em produção é
// sempre a API; fora dela, sem NEXT_PUBLIC_AUTH_API=1, usa um mock em memória com dados de exemplo.
import { call, type Result } from "../entries/client";

export interface PremiumView {
  /** Preço por mês, em centavos, que a API manda (D-19). Nada é cobrado. */
  priceCents: number;
  /** A pessoa já clicou neste mês. */
  interestedThisMonth: boolean;
}

export interface PremiumClient {
  readonly mock: boolean;
  get(): Promise<Result<PremiumView>>;
  registerInterest(): Promise<Result<PremiumView>>;
}

export const httpPremiumClient: PremiumClient = {
  mock: false,
  get: () => call<PremiumView>("GET", "/premium"),
  registerInterest: () => call<PremiumView>("PUT", "/premium/interest"),
};

/** Mock em memória. Some ao recarregar a página. */
export function createMockPremiumClient(): PremiumClient {
  let view: PremiumView = { priceCents: 1490, interestedThisMonth: false };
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
