// Keeps the app itself on the device so it opens offline. Your data is not handled here: it is in the
// browser's own database. Requests to /api always go to the server.
const CACHE = 'personal-os';
const PAGE = '/';

self.addEventListener('install', (event) => event.waitUntil(refresh().then(() => self.skipWaiting())));
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(
      (response) => {
        // Every address is the same page, so one copy is enough. Fetching it again also picks up updates.
        if (response.ok) event.waitUntil(refresh().catch(() => {}));
        return response;
      },
      async () => (await caches.match(PAGE)) ?? Response.error(),
    ));
  } else if (url.pathname.startsWith('/_next/static/')) {
    // These names change whenever their content does.
    event.respondWith(caches.match(request).then((hit) => hit ?? fetch(request).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
      }
      return response;
    })));
  } else {
    event.respondWith(fetch(request).catch(async () => (await caches.match(request)) ?? Response.error()));
  }
});

/** Saves the page with every file it needs, then drops files from older versions. */
async function refresh() {
  const cache = await caches.open(CACHE);
  const response = await fetch(PAGE, { cache: 'no-store' });
  if (!response.ok) throw new Error('The app could not be saved for offline use');
  const page = await response.clone().text();
  const wanted = new Set(['/theme.js', '/icon.svg']);
  const queue = filesIn(page);
  while (queue.length) {
    const file = queue.pop();
    if (wanted.has(file)) continue;
    wanted.add(file);
    const found = (await cache.match(file)) ?? (await add(cache, file));
    // Styles name the fonts, and scripts name the parts they load later.
    if (found && /\.(css|js)$/.test(file)) queue.push(...filesIn(await found.clone().text(), file));
  }
  await Promise.all(['/theme.js', '/icon.svg'].map((file) => add(cache, file)));
  await cache.put(PAGE, response);
  for (const key of await cache.keys()) {
    const { pathname } = new URL(key.url);
    if (pathname.startsWith('/_next/') && !wanted.has(pathname)) await cache.delete(key);
  }
}

async function add(cache, file) {
  const response = await fetch(file);
  if (response.ok) await cache.put(file, response.clone());
  return response.ok ? response : undefined;
}

function filesIn(text, from = '/') {
  const files = [...text.matchAll(/(?:\/_next\/)?static\/(?:chunks|media|css)\/[\w.~-]+\.(?:js|css|woff2)/g)].map(([file]) => (file.startsWith('/') ? file : `/_next/${file}`));
  const relative = from.endsWith('.css') ? [...text.matchAll(/url\(["']?(\.\.?\/[^"')]+)/g)].map(([, file]) => new URL(file, location.origin + from).pathname) : [];
  return [...files, ...relative];
}
