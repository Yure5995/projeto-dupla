import type { Instrumentation } from "next";

// Monitoramento de erros do servidor da web (RNF-OPE-03), opcional e sem pacote novo.
// Com ERROR_REPORT_URL, cada erro de renderização ou de rota vira um POST com o tipo, a pilha e o caminho
// (sem a query, que pode ter dados). Sem a variável, o erro fica só no log da Vercel.
export const onRequestError: Instrumentation.onRequestError = async (error, request) => {
  const url = process.env.ERROR_REPORT_URL;
  if (!url) return;
  const failure = error instanceof Error ? error : new Error(String(error));
  try {
    await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        service: "web",
        name: failure.name,
        stack: failure.stack ?? null,
        path: request.path.split("?")[0],
        at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(3_000),
    });
  } catch {
    // O monitoramento nunca derruba a página.
  }
};
