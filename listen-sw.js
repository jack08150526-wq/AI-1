// Only control the alternative player, never the main page or media range requests.
const page = new URL('listen.html', self.location.href).href;
const shell = 'ai1-listen-shell-1';
async function fromNetwork() {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 14000);
  try {
    const response = await fetch(page, {cache:'no-store', signal:controller.signal});
    if (!response.ok || !(await response.clone().text()).includes('<!-- AI1-END -->')) {
      throw Error('Incomplete player');
    }
    return response;
  } finally { clearTimeout(timeout); }
}
async function remember(response) {
  const copy = response.clone();
  const cache = await caches.open(shell);
  await cache.put(page,copy);
}
async function cached() {
  try {return await (await caches.open(shell)).match(page);}
  catch {return null;}
}
self.addEventListener('install', e => e.waitUntil((async () => {
  try {await remember(await fromNetwork());}
  catch (err) {if (!await cached()) throw err;}
  await self.skipWaiting();
})()));
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.mode !== 'navigate' || url.origin + url.pathname !== page) return;
  // Allow a slow refresh to complete in the background while showing the saved page.
  const fresh = fromNetwork().catch(() => null);
  e.waitUntil(fresh.then(r => r && remember(r)).catch(() => {}));
  e.respondWith((async () => {
    const saved = cached();
    const first = await Promise.race([fresh, new Promise(done => setTimeout(done, 1400, null))]);
    return first || await saved || await fresh || Response.error();
  })());
});
