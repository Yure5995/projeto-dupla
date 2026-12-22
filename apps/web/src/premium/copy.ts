// Textos do cartão "Rumo Premium" (M6-11, RF-PRE-01), para a pessoa ler. Os planos são os da D-19.
// Os preços não ficam aqui: vêm da API (`apps/api/src/premium/premium.offer.ts`).
// O texto não promete quantidade de uso da IA (fica para depois do MVP) nem o que as duas pessoas do plano
// veem uma da outra (D-21).
export const premiumCopy = {
  title: "Rumo Premium",
  perMonth: "por mês",
  intro: "Qual destes planos você gostaria de ter?",
  plans: {
    standard: {
      name: "Plano normal",
      description: "O Rumo, sem o assistente com IA.",
      button: "Quero o plano normal",
    },
    ai: {
      name: "Plano com IA",
      description: "O Rumo com o assistente com IA.",
      button: "Quero o plano com IA",
    },
    ai_pair: {
      name: "Plano para duas pessoas",
      description: "O Rumo com o assistente com IA para as duas pessoas.",
      button: "Quero o plano para duas pessoas",
    },
  },
  notice:
    "Estes planos ainda não existem. Nada é cobrado e não pedimos cartão: sua escolha só mostra se vale a pena criar. Quando existirem, terão 14 dias de teste.",
  sending: "Enviando…",
  thanks: "Obrigado! Anotamos o seu interesse no Premium.",
  loading: "Carregando…",
  retry: "Tentar de novo",
  mockNotice: "Prévia com dados de exemplo: o clique aqui não vai para o servidor.",
} as const;
