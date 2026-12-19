// Textos do botão "Quero o Premium" (M6-11, RF-PRE-01), para a pessoa ler.
// A promessa segue a posição do Yure na D-19 (issue #194), que ainda espera o ok do Oman.
// O preço não fica aqui: vem da API (`apps/api/src/premium/premium.offer.ts`).
export const premiumCopy = {
  title: "Rumo Premium",
  perMonth: "por mês",
  promise: "O que o Premium daria a mais:",
  benefits: [
    "Assistente com uso ampliado",
    "Relatórios avançados",
    "Mais de uma meta ao mesmo tempo",
  ],
  notice:
    "O Premium ainda não existe. Nada é cobrado e não pedimos cartão: seu clique só mostra se vale a pena criar.",
  button: "Quero o Premium",
  sending: "Enviando…",
  thanks: "Obrigado! Anotamos o seu interesse no Premium.",
  loading: "Carregando…",
  retry: "Tentar de novo",
  mockNotice: "Prévia com dados de exemplo: o clique aqui não vai para o servidor.",
} as const;
