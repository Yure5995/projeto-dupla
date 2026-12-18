// Telas que abrem mesmo sem o CPF (M2-24): entrar e sair da conta, exportar os dados, apagar a conta
// (`/direitos`, M7-12) e ler os documentos. O resto espera o CPF.
const openPaths = [
  "/entrar",
  "/mais",
  "/direitos",
  "/termos",
  "/privacidade",
  "/meus-dados",
] as const;

export function opensWithoutCpf(pathname: string): boolean {
  return openPaths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}
