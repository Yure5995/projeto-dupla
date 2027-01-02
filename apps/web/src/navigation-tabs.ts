/**
 * De que aba vem cada tela interna (#347). Tela nova entra aqui: o e2e/menu.spec.ts percorre as páginas de
 * `app/` e falha se alguma ficar sem aba.
 */
const screensByTab = {
  "/": ["/indice"],
  "/controle": [
    "/calendario",
    "/cartoes",
    "/categorias",
    "/contas",
    "/fluxo-de-caixa",
    "/importar",
    "/lancamentos",
    "/orcamento",
    "/recorrentes",
    "/relatorios",
    "/tags-e-regras",
  ],
  // /encaminhamentos, /direitos e /lembretes chegam com os PRs #308, #301 e #286.
  "/planejar": ["/calculadoras", "/diagnostico", "/encaminhamentos", "/licoes"],
  "/assistente": [],
  "/mais": [
    "/ajuda",
    "/direitos",
    "/dividas",
    "/entrar",
    "/lembretes",
    "/meus-dados",
    "/patrimonio",
    "/perfil",
    "/privacidade",
    "/seguranca",
    "/termos",
  ],
} as const;

export type TabHref = keyof typeof screensByTab;

/** A aba da tela aberta, ou `null` quando ela não é de nenhuma (ex.: endereço que não existe). */
export function tabFor(pathname: string): TabHref | null {
  const first = `/${pathname.split("/")[1] ?? ""}`;
  for (const [tab, screens] of Object.entries(screensByTab)) {
    if (tab === first || (screens as readonly string[]).includes(first)) return tab as TabHref;
  }
  return null;
}
