import { defineConfig } from "@playwright/test";

// Testes de ponta a ponta da web (M0-13, RNF-QUA-04 e 08). Sobe a web em modo de desenvolvimento,
// em que as telas usam os dados de exemplo (mock) e não precisam da API.
// No computador de cada um dá para usar o Chrome já instalado: PLAYWRIGHT_CHANNEL=chrome pnpm e2e.
const port = 3200;
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: "e2e",
  // O teste contra a API de verdade e a medição de velocidade têm configuração própria (e2e/api e
  // e2e/desempenho).
  testIgnore: ["api/**", "desempenho/**"],
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    trace: "retain-on-failure",
    ...(process.env.PLAYWRIGHT_CHANNEL ? { channel: process.env.PLAYWRIGHT_CHANNEL } : {}),
  },
  webServer: {
    command: `pnpm dev --port ${port}`,
    url: baseURL,
    // A primeira compilação do Next em modo de desenvolvimento demora.
    timeout: 180_000,
    reuseExistingServer: !process.env.CI,
  },
});
