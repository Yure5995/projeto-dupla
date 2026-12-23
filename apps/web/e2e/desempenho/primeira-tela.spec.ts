import { expect, test, type Page } from "@playwright/test";

// Primeira tela útil em até 2,5 s num celular comum em 4G (M7-18, RNF-DES-01). "Útil" é o maior conteúdo
// da tela desenhado (LCP). A rede e a CPU seguem o "4G lento" do Lighthouse para celular: 1,6 Mbps de
// descida, 750 kbps de subida, 150 ms de ida e volta e a CPU 4 vezes mais lenta. Cada página abre do zero,
// sem nada guardado no navegador, como na primeira visita.

const LIMIT_MS = 2_500;
const PAGES = ["/entrar", "/termos", "/privacidade"];

async function slowPhone(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.setCacheDisabled", { cacheDisabled: true });
  await cdp.send("Network.emulateNetworkConditions", {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
  });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
}

for (const path of PAGES) {
  test(`${path} desenha o principal em até 2,5 s`, async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "A rede lenta só dá para simular no Chromium.");
    await page.addInitScript(() => {
      const w = window as unknown as { __lcp: number };
      w.__lcp = 0;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) w.__lcp = Math.max(w.__lcp, entry.startTime);
      }).observe({ type: "largest-contentful-paint", buffered: true });
    });
    await slowPhone(page);

    await page.goto(path, { waitUntil: "load" });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // O LCP só fecha com a primeira interação ou quando a página some; espera a rede acalmar e lê.
    await page.waitForLoadState("networkidle");
    const lcp = await page.evaluate(() => (window as unknown as { __lcp: number }).__lcp);

    test.info().annotations.push({ type: "LCP", description: `${Math.round(lcp)} ms` });
    console.log(`${path}: primeira tela útil em ${Math.round(lcp)} ms (meta: ${LIMIT_MS} ms)`);
    expect(lcp, `${path} passou de ${LIMIT_MS} ms`).toBeGreaterThan(0);
    expect(lcp).toBeLessThanOrEqual(LIMIT_MS);
  });
}
