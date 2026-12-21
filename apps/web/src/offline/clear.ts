// Apaga os dados guardados para abrir sem internet (M7-19). Chamado ao sair da conta: nada financeiro
// fica no aparelho depois disso. O service worker (public/sw.js) também apaga quando vê a saída passar,
// mas esta função não depende dele estar instalado.

/** Mesmo nome do cache de dados do public/sw.js. */
export const offlineDataCache = "rumo-dados";

export async function clearOfflineData(): Promise<void> {
  if (typeof caches === "undefined") return;
  await caches.delete(offlineDataCache).catch(() => false);
  navigator.serviceWorker?.controller?.postMessage({ type: "apagar-dados" });
}
