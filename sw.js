const CACHE_NAME = 'amc8-pro-v16';
const ASSETS = [
  'index.html',
  'style.css',
  'script.js',
  'features/write_notes.html',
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

  const problemLists = await Promise.all(setPaths.map(async (setPath) => {
    const response = await cache.match(setPath);
    if (!response) throw new Error(`Problem set ${setPath} was not cached.`);
    const data = await response.json();
    return Array.isArray(data) ? data : data?.questions || [];
  }));
  const imagePaths = [...new Set(problemLists.flat()
    .flatMap(problem => {
      if (!problem || typeof problem !== 'object') return [];
      const optionImages = Array.isArray(problem.options)
        ? problem.options.map(option => option && typeof option === 'object' ? option.image : null)
        : [];
      return [problem.image, ...optionImages];
    })
    .map(image => typeof image === 'string' ? image.trim() : '')
    .filter(Boolean)
    .map(imagePath => imagePath.startsWith('/') && !imagePath.startsWith('//')
      ? imagePath.slice(1)
      : imagePath))];
  for (const imagePath of imagePaths) {
    try {
      await cache.add(imagePath);
    } catch (error) {
      console.error(`Unable to cache problem image "${imagePath}".`, error);
    }
  }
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
    requestUrl.pathname.includes('/data/sets/') ||
    requestUrl.pathname.includes('/data/images/');
  const isAppAsset =
    requestUrl.pathname.endsWith('/') ||
    requestUrl.pathname.endsWith('/index.html') ||
    requestUrl.pathname.endsWith('/style.css') ||
    requestUrl.pathname.endsWith('/script.js') ||
    requestUrl.pathname.endsWith('/features/write_notes.html');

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