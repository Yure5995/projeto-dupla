/* global self, caches, fetch, URL */
// Telas principais abrindo sem internet, só para leitura (M7-19, RNF-DES-02).
//
// - Páginas: tenta a rede primeiro e guarda a última versão. Sem internet, mostra a guardada; se a tela
//   nunca foi aberta neste aparelho, mostra a página /sem-internet.
// - Arquivos do Next (/_next/static), ícones e manifesto: também rede primeiro, com a cópia de reserva.
// - Leituras da API (GET /api/v1/...): rede primeiro e a última resposta de reserva, num cache só de dados
//   (`rumo-dados`). Gravar (POST, PATCH, DELETE) nunca passa por aqui: sem internet, a tela mostra o erro.
// - O cache de dados é apagado ao sair da conta, ao entrar (pode ser outra pessoa) e quando a sessão acaba
//   (a renovação responde 401). A web também apaga ao sair (src/offline/clear.ts), mesmo sem este arquivo.
//   As páginas guardadas não têm dado financeiro: os números chegam depois, pela API.
//
// Ao mudar a lista ou o jeito de guardar, troque a versão para os aparelhos jogarem fora o cache antigo.

const VERSION = "v1";
const PAGES = `rumo-paginas-${VERSION}`;
const DATA = "rumo-dados";
const FALLBACK = "/sem-internet";

// As cinco abas, as telas de contas e lançamentos e a página de reserva.
const MAIN_SCREENS = [
  "/",
  "/controle",
  "/planejar",
  "/assistente",
  "/mais",
  "/contas",
  "/lancamentos",
  FALLBACK,
];

const STATIC_PREFIXES = ["/_next/static/", "/icons/"];
const STATIC_FILES = ["/manifest.webmanifest"];

// O que encerra ou troca a sessão. A resposta passa pela rede normalmente; só depois apaga os dados.
const SESSION_CHANGES = [
  { path: "/api/v1/auth/logout", status: 204 },
  { path: "/api/v1/auth/verify", status: 200 },
  { path: "/api/v1/auth/signup", status: 200 },
  { path: "/api/v1/auth/refresh", status: 401 },
];

/** Endereços de arquivos do Next citados no HTML (scripts, CSS e os pedaços que a página carrega). */
function staticAssetsIn(html) {
  const found = new Set();
  for (const match of html.matchAll(/\/_next\/static\/[^"'\\\s)<>]+/g)) found.add(match[0]);
  return [...found];
}

async function precache() {
  const cache = await caches.open(PAGES);
  const assets = new Set(STATIC_FILES);
  await Promise.all(
    MAIN_SCREENS.map(async (path) => {
      try {
        const response = await fetch(path, { credentials: "include" });
        // Resposta que veio de um redirecionamento não serve para abrir a página depois.
        if (!response.ok || response.redirected) return;
        const html = await response.clone().text();
        for (const asset of staticAssetsIn(html)) assets.add(asset);
        await cache.put(path, response);
      } catch {
        // Uma tela que falhou agora é guardada na próxima vez que a pessoa abrir.
      }
    }),
  );
  await Promise.all([...assets].map((asset) => cache.add(asset).catch(() => undefined)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((names) =>
        Promise.all(
          names
            .filter((name) => name.startsWith("rumo-paginas-") && name !== PAGES)
            .map((name) => caches.delete(name)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "apagar-dados") event.waitUntil(caches.delete(DATA));
});

/** Rede primeiro; guarda a resposta boa e, sem rede, devolve a última guardada. */
async function networkFirst(request, cacheName, fallback) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok && response.type === "basic" && !response.redirected)
      await cache.put(request, response.clone());
    return response;
  } catch (error) {
    const saved = await cache.match(request, { ignoreVary: true });
    if (saved) return saved;
    if (fallback) {
      const page = await caches.match(fallback);
      if (page) return page;
    }
    throw error;
  }
}

/** Só guarda JSON comum: arquivo para baixar (exportação, CSV) e resposta "não guarde" ficam de fora. */
async function apiRead(request) {
  const cache = await caches.open(DATA);
  try {
    const response = await fetch(request);
    const storable =
      response.status === 200 &&
      (response.headers.get("Content-Type") ?? "").includes("application/json") &&
      !response.headers.has("Content-Disposition") &&
      !(response.headers.get("Cache-Control") ?? "").includes("no-store");
    if (storable) await cache.put(request, response.clone());
    // Resposta de sessão vencida não apaga: a web renova e repete a chamada.
    return response;
  } catch (error) {
    const saved = await cache.match(request, { ignoreVary: true });
    if (saved) return saved;
    throw error;
  }
}

async function watchSession(request, expected) {
  const response = await fetch(request);
  if (response.status === expected) await caches.delete(DATA);
  return response;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const change = SESSION_CHANGES.find((item) => item.path === url.pathname);
  if (change && request.method === "POST") {
    event.respondWith(watchSession(request, change.status));
    return;
  }
  if (request.method !== "GET") return;

  if (url.pathname.startsWith("/api/")) {
    if (url.pathname.startsWith("/api/v1/auth/") || request.cache === "no-store") return;
    event.respondWith(apiRead(request));
    return;
  }

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, PAGES, FALLBACK));
    return;
  }

  if (
    STATIC_FILES.includes(url.pathname) ||
    STATIC_PREFIXES.some((prefix) => url.pathname.startsWith(prefix))
  ) {
    event.respondWith(networkFirst(request, PAGES));
  }
});
