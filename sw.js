const CACHE_NAME = 'amc8-pro-v7';
const ASSETS = [
  'index.html',
  'style.css',
  'script.js',
  'manifest.json',
  'data/index.json'
];

async function cacheAppFiles() {
  const cache = await caches.open(CACHE_NAME);
  await cache.addAll(ASSETS);

  const manifestResponse = await cache.match('data/index.json');
  if (!manifestResponse) throw new Error('Problem set manifest was not cached.');
  const sets = await manifestResponse.json();
  const setPaths = sets
    .filter(set => set.available !== false)
    .map(set => set.filePath);
  await cache.addAll(setPaths);
}

self.addEventListener('install', (event) => {
  event.waitUntil(cacheAppFiles());
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const requestUrl = new URL(event.request.url);
  const isAppData =
    requestUrl.pathname.endsWith('/data/index.json') ||
    requestUrl.pathname.includes('/data/sets/');
  const isAppAsset =
    requestUrl.pathname.endsWith('/') ||
    requestUrl.pathname.endsWith('/index.html') ||
    requestUrl.pathname.endsWith('/style.css') ||
    requestUrl.pathname.endsWith('/script.js');

  if (isAppData || isAppAsset) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' })
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return response;
        })
        .catch(() => caches.match(event.request, { ignoreSearch: true }))
    );
    return;
  }

  event.respondWith(
    caches.match(event.request).then((response) => response || fetch(event.request, { cache: 'no-store' }))
  );
});