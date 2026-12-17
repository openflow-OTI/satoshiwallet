const CACHE_NAME = 'satoshi-wallet-shell-v2';
const scopeUrl = new URL(self.registration.scope);
const appShellUrl = new URL('./', scopeUrl).href;
const appShellAssets = [
  appShellUrl,
  new URL('manifest.webmanifest', scopeUrl).href,
  new URL('favicon.png', scopeUrl).href,
  new URL('brand-logo.png', scopeUrl).href,
  new URL('apple-touch-icon.png', scopeUrl).href,
  new URL('pwa-192.png', scopeUrl).href,
  new URL('pwa-512.png', scopeUrl).href,
  new URL('pwa-maskable-512.png', scopeUrl).href,
];
const apiPath = new URL('api/', scopeUrl).pathname;
const assetPath = new URL('assets/', scopeUrl).pathname;

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    const appShellResponse = await fetch(appShellUrl);
    if (!appShellResponse.ok) throw new Error('Satoshi Wallet app shell could not be cached.');
    const appShellHtml = await appShellResponse.clone().text();
    const builtAssets = [...appShellHtml.matchAll(/(?:src|href)=["']([^"']+)["']/g)]
      .map((match) => new URL(match[1], appShellUrl))
      .filter((url) => url.origin === scopeUrl.origin && url.pathname.startsWith(assetPath))
      .map((url) => url.href);
    await cache.put(appShellUrl, appShellResponse);
    await cache.addAll([
      ...appShellAssets.filter((url) => url !== appShellUrl),
      ...builtAssets,
    ]);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cacheNames = await caches.keys();
    await Promise.all(
      cacheNames
        .filter((name) => name.startsWith('satoshi-wallet-shell-') && name !== CACHE_NAME)
        .map((name) => caches.delete(name)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const requestUrl = new URL(request.url);

  if (
    request.method !== 'GET' ||
    requestUrl.origin !== scopeUrl.origin ||
    !requestUrl.pathname.startsWith(scopeUrl.pathname) ||
    requestUrl.pathname.startsWith(apiPath)
  ) {
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const response = await fetch(request);
        if (response.ok) {
          const cache = await caches.open(CACHE_NAME);
          await cache.put(appShellUrl, response.clone());
        }
        return response;
      } catch {
        return (await caches.match(appShellUrl)) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cachedResponse = await caches.match(request);
    if (cachedResponse) return cachedResponse;

    const response = await fetch(request);
    if (response.ok && response.type === 'basic') {
      const cache = await caches.open(CACHE_NAME);
      await cache.put(request, response.clone());
    }
    return response;
  })());
});
