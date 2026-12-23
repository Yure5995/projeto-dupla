import path from "node:path";
import { defineConfig } from "@playwright/test";

// Primeira tela em até 2,5 s num celular comum em 4G (M7-18, RNF-DES-01). Fica separado do
// playwright.config.ts porque mede a web já compilada para produção, não a de desenvolvimento.
//
//   pnpm --filter @rumo/web medir                                       (compila e mede aqui)
//   MEDIR_WEB_URL=https://<endereço da web na homologação> pnpm --filter @rumo/web medir   (mede a homologação)
const port = 3220;
const remote = process.env.MEDIR_WEB_URL?.replace(/\/+$/, "");
const webDir = path.resolve(__dirname, "../..");

export default defineConfig({
  testDir: ".",
  outputDir: path.join(webDir, "test-results/desempenho"),
  // Uma página por vez: medir duas juntas divide a CPU e a rede e piora as duas.
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  timeout: 60_000,
  use: {
    baseURL: remote ?? `http://127.0.0.1:${port}`,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    // Celular comum: tela de 390 px e a CPU 4 vezes mais lenta (no teste).
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
  },
  ...(remote
    ? {}
    : {
        webServer: {
          command: `pnpm build && pnpm start --port ${port}`,
          cwd: webDir,
          url: `http://127.0.0.1:${port}/entrar`,
          timeout: 300_000,
          reuseExistingServer: false,
        },
      }),
});
