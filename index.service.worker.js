/* Toro Loco / Pinadeveloper. Caché de lanzamiento web. */
'use strict';
const VERSION = '2026-12-28-suspension-4';
const SCOPE = self.registration.scope;
const PREFIX = 'toroloco-web:' + SCOPE + ':';
const CACHE = PREFIX + VERSION;
const LEGACY = 'Toro Loco - Astr-sw-cache-1798438561|7741394';
const SHELL = ['index.html','index.js','index.offline.html','index.icon.png','index.apple-touch-icon.png','index.manifest.json','index.144x144.png','index.180x180.png','index.512x512.png','index.audio.worklet.js','index.audio.position.worklet.js'];
const LARGE = ['index.pck','index.wasm'];
const CORE = [...SHELL,...LARGE];
const absolute = name => new URL(name, SCOPE).href;
const valid = response => response && response.ok && response.status === 200 && response.type !== 'opaque' && !response.redirected;
async function safeMatch(cache, name) { try { return cache && await cache.match(absolute(name)); } catch { return undefined; } }
async function openCache() { try { return await caches.open(CACHE); } catch { return null; } }
async function precache() {
  const cache = await caches.open(CACHE);
  // La instalación exige solamente el shell; no duplica los ~95 MB del motor.
  await cache.addAll(SHELL.map(name => new Request(absolute(name), {cache:'reload'})));
}
self.addEventListener('install', event => {
  event.waitUntil(precache().then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    try {
      const names = await caches.keys();
      await Promise.all(names.filter(name => name.startsWith(PREFIX) && name !== CACHE).map(name => caches.delete(name)));
      // Migrar la caché anterior solo si todas sus entradas pertenecen a este ámbito.
      if (names.includes(LEGACY)) {
        const entries = await (await caches.open(LEGACY)).keys();
        if (entries.length && entries.every(entry => entry.url.startsWith(SCOPE))) await caches.delete(LEGACY);
      }
    } catch (error) { console.warn('[Toro Loco] Limpieza de caché:', error); }
    await self.clients.claim();
  })());
});
async function save(cache, name, response) {
  if (!cache || !valid(response)) return;
  try { await cache.put(absolute(name), response); }
  catch (error) { console.warn('[Toro Loco] No se pudo guardar en caché:', name, error); }
}
function offlineFallback() {
  return new Response('<!doctype html><html lang="es"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Sin conexión</title><body style="background:#191615;color:white;font:18px system-ui;padding:2rem"><h1>Sin conexión</h1><p>Conéctate a Internet y vuelve a cargar Toro Loco.</p><button onclick="location.reload()">Reintentar</button></body></html>', {status:503,headers:{'Content-Type':'text/html; charset=utf-8'}});
}
self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin || !url.href.startsWith(SCOPE)) return;
  const name = url.pathname.slice(new URL(SCOPE).pathname.length);
  const navigation = request.mode === 'navigate' && (name === '' || name === 'index.html');
  if (!navigation && (!CORE.includes(name) || (url.search && url.search !== '?v=' + VERSION))) return;
  // Mantiene al worker vivo hasta finalizar escrituras, sin bloquear la descarga al juego.
  let pending = Promise.resolve();
  const responsePromise = (async () => {
    const cache = await openCache();
    if (navigation) {
      try {
        const response = await fetch(request, {cache:'no-cache'});
        // No guardar respuestas de error (404, 500, redirecciones).
        if (valid(response)) { pending = save(cache, 'index.html', response.clone()); return response; }
        if (response.status < 500) return response;
      } catch { /* Sin red: evaluar recursos completos. */ }
      if (cache && (await Promise.all(CORE.map(file => safeMatch(cache, file)))).every(Boolean)) {
        return await safeMatch(cache, 'index.html') || offlineFallback();
      }
      return await safeMatch(cache, 'index.offline.html') || offlineFallback();
    }
    const hit = await safeMatch(cache, name);
    if (hit) return hit;
    const response = await fetch(request, {cache:'no-cache'});
    if (valid(response)) pending = save(cache, name, response.clone());
    return response;
  })();
  event.respondWith(responsePromise);
  event.waitUntil(responsePromise.then(() => pending, () => undefined));
});
self.addEventListener('message', event => {
  if (!event.source || !event.source.url || !event.source.url.startsWith(SCOPE)) return;
  if (event.data === 'clear') event.waitUntil(caches.delete(CACHE));
  else if (event.data === 'claim' || event.data === 'update') event.waitUntil(self.skipWaiting().then(() => self.clients.claim()));
});
