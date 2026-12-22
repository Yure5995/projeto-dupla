// Os planos que o cartão "Rumo Premium" mostra (D-19, M6-01), com o preço por mês em centavos.
// A tela lê esta lista da API, e o evento de uso grava o plano e o preço que a pessoa viu.
// Nada é cobrado: os planos ainda não existem. Os textos ficam na web (`apps/web/src/premium/copy.ts`).

/** Normal, com IA, e para duas pessoas com IA para as duas. */
export const PREMIUM_PLAN_IDS = ["standard", "ai", "ai_pair"] as const;
export type PremiumPlanId = (typeof PREMIUM_PLAN_IDS)[number];

export const PREMIUM_PRICE_CENTS: Record<PremiumPlanId, number> = {
  standard: 2000,
  ai: 3000,
  ai_pair: 4000,
};
