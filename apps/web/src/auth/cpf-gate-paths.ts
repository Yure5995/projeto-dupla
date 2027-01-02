// Telas que abrem mesmo sem o CPF (M2-24): entrar e sair da conta, exportar os dados, apagar a conta
// (`/direitos`, M7-12), desligar aparelhos (`/seguranca`), revogar o que foi a um parceiro
// (`/encaminhamentos`), ler os documentos e pedir ajuda (`/ajuda`, #423). O painel
// interno tem entrada própria, e o aviso de sem internet não é tela de conta. O resto espera o CPF.
const openPaths = [
  "/entrar",
  "/mais",
  "/direitos",
  "/seguranca",
  "/encaminhamentos",
  "/termos",
  "/privacidade",
  "/meus-dados",
  "/ajuda",
  "/painel",
  "/sem-internet",
  // Não usam a conta (RF-IDE-81).
  "/calculadoras",
] as const;

export function opensWithoutCpf(pathname: string): boolean {
  return openPaths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}
