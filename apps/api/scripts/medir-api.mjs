// Mede o tempo de resposta da API (M7-18, RNF-DES-03): 95% das respostas em até 500 ms, fora a IA.
// Roda no computador de quem mede, contra a homologação ou a produção. Não grava nada: só faz GET.
//
//   node apps/api/scripts/medir-api.mjs --url https://<endereço da API na homologação>
//   RUMO_TOKEN=<token de acesso> node apps/api/scripts/medir-api.mjs --url ... --vezes 50
//
// Sem RUMO_TOKEN, mede só o /health. O token de acesso é o da sessão de uma conta de teste com dados
// fictícios (RNF-SEG-37); ele não vai para o log nem para a saída. Sai com código 1 se alguma rota passar
// de 500 ms no p95 ou responder erro.

/* global process, console, fetch, performance, AbortSignal */

const args = new Map();
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i], process.argv[i + 1]);

const base = (args.get("--url") ?? process.env.MEDIR_API_URL ?? "").replace(/\/+$/, "");
const times = Number(args.get("--vezes") ?? 30);
const together = Number(args.get("--juntas") ?? 3);
const limitMs = 500;
const token = process.env.RUMO_TOKEN;

if (
  !base.startsWith("https://") &&
  !base.startsWith("http://127.0.0.1") &&
  !base.startsWith("http://localhost")
) {
  console.error("Diga o endereço da API: --url https://... (ou http://127.0.0.1:porta).");
  process.exit(2);
}
if (!Number.isInteger(together) || together < 1 || together > 20) {
  console.error("--juntas vai de 1 a 20.");
  process.exit(2);
}
if (!Number.isInteger(times) || times < 5 || times > 500) {
  console.error("--vezes vai de 5 a 500.");
  process.exit(2);
}

const month = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" })
  .format(new Date())
  .slice(0, 7);
const monthStart = `${month}-01`;

// As telas que mais abrem. Nenhuma chama a IA.
const routes = [
  "/health",
  ...(token
    ? [
        "/v1/me",
        "/v1/home/summary",
        "/v1/accounts",
        `/v1/entries?from=${monthStart}`,
        `/v1/budgets/${month}`,
        "/v1/categories",
      ]
    : []),
];

async function once(route) {
  const started = performance.now();
  const response = await fetch(base + route, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    signal: AbortSignal.timeout(30_000),
  });
  await response.arrayBuffer();
  return { ms: performance.now() - started, status: response.status };
}

const percentile = (sorted, p) =>
  sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];

// A primeira chamada acorda o servidor (o plano grátis do Render dorme): ela fica fora da conta e aparece à parte.
const wake = await once("/health").catch((error) => ({ ms: NaN, status: String(error.name) }));
console.log(
  `Primeira chamada (acordar o servidor): ${Math.round(wake.ms)} ms, status ${wake.status}\n`,
);

let failed = false;
console.log("rota".padEnd(34), "p50".padStart(6), "p95".padStart(6), "máx".padStart(6), " erros");
for (const route of routes) {
  const results = [];
  for (let done = 0; done < times; done += together) {
    const batch = Array.from({ length: Math.min(together, times - done) }, () =>
      once(route).catch((error) => ({ ms: NaN, status: String(error.name) })),
    );
    results.push(...(await Promise.all(batch)));
  }
  const ok = results.filter((r) => typeof r.status === "number" && r.status < 400);
  const sorted = ok.map((r) => r.ms).sort((a, b) => a - b);
  const errors = results.length - ok.length;
  const p95 = sorted.length ? percentile(sorted, 95) : NaN;
  const bad = errors > 0 || !(p95 <= limitMs);
  failed ||= bad;
  const ms = (value) => (Number.isFinite(value) ? String(Math.round(value)) : "—").padStart(6);
  console.log(
    route.replace(month, "AAAA-MM").padEnd(34),
    ms(sorted.length ? percentile(sorted, 50) : NaN),
    ms(p95),
    ms(sorted.at(-1) ?? NaN),
    ` ${errors}${bad ? "  ← passou do limite" : ""}`,
  );
}

console.log(
  `\nMeta: p95 até ${limitMs} ms em cada rota, sem erro. ${failed ? "Não passou." : "Passou."}`,
);
process.exit(failed ? 1 : 0);
