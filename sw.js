const CACHE_NAME = 'amc8-pro-v1';
const ASSETS = [
  'index.html',
  'style.css',
  'script.js',
  'manifest.json',
  'data/index.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

self.addEventListener('fetch', (event) => {
  event.respondWith(
    caches.match(event.request).then((response) => {
      return response || fetch(event.request).then(res => {
        // Dynamically cache any problem set files fetched
        if (event.request.url.includes('/data/sets/')) {
            return caches.open(CACHE_NAME).then(cache => {
                cache.put(event.request, res.clone());
                return res;
            });
        }
        return res;
      });
    })
  );
});