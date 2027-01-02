import path from "node:path";
import { defineConfig } from "@playwright/test";

// Ponta a ponta contra a API de verdade (M2-21, RNF-QUA-04), com banco em memória. Fica separado do
// playwright.config.ts porque lá a web roda com os dados de exemplo, e os dois não sobem juntos.
// `pnpm --filter @rumo/web e2e:api`.
const webPort = 3210;
const apiPort = 3340;
const mailPort = 3341;
const baseURL = `http://127.0.0.1:${webPort}`;
const webDir = path.resolve(__dirname, "../..");
// Fora do CI, usa o Chrome já instalado no computador.
const channel = process.env.PLAYWRIGHT_CHANNEL ?? (process.env.CI ? undefined : "chrome");

export default defineConfig({
  testDir: ".",
  outputDir: path.join(webDir, "test-results/api"),
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [["list"], ["html", { open: "never", outputFolder: path.join(webDir, "playwright-report") }]]
    : "list",
  metadata: { mailURL: `http://127.0.0.1:${mailPort}` },
  use: {
    baseURL,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    trace: "retain-on-failure",
    ...(channel ? { channel } : {}),
  },
  // Nunca reaproveita um servidor já aberto: ele poderia estar apontando para um banco de verdade.
  webServer: [
    {
      command: 'pnpm --filter "@rumo/api..." build && node ../api/test/support/e2e-server.mjs',
      cwd: webDir,
      url: `http://127.0.0.1:${mailPort}`,
      timeout: 180_000,
      reuseExistingServer: false,
      env: {
        E2E_API_PORT: String(apiPort),
        E2E_MAIL_PORT: String(mailPort),
        E2E_WEB_ORIGIN: baseURL,
      },
    },
    {
      command: `pnpm dev --port ${webPort}`,
      cwd: webDir,
      url: baseURL,
      timeout: 180_000,
      reuseExistingServer: false,
      env: { NEXT_PUBLIC_AUTH_API: "1", API_ORIGIN: `http://127.0.0.1:${apiPort}` },
    },
  ],
});
