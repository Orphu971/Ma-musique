// Service worker de « Ma musique » : garde l'appli disponible sans internet.
// Il ne touche jamais à IndexedDB : morceaux et playlists restent intacts lors des mises à jour.
const VERSION = 'v1';
const SHELL = `ma-musique-shell-${VERSION}`;
const FONTS = 'ma-musique-fonts';
const ASSETS = [
  './', './index.html', './css/app.css', './manifest.webmanifest',
  './js/app.js', './js/ui.js', './js/player.js', './js/queue.js', './js/cover.js',
  './js/store.js', './js/importer.js', './js/tags.js',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(SHELL).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('ma-musique-shell-') && k !== SHELL).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(FONTS).then(async (c) => {
      const hit = await c.match(req);
      if (hit) return hit;
      const res = await fetch(req);
      if (res.ok || res.type === 'opaque') c.put(req, res.clone());
      return res;
    }));
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    // Réseau d'abord pour recevoir les nouvelles versions, copie locale sinon.
    e.respondWith(fetch(req).then((res) => {
      // Seule une vraie page de l'appli remplace la copie hors ligne (jamais une erreur 404/500 ou un portail Wi-Fi).
      const isApp = res.ok && res.type === 'basic' && new URL(req.url).pathname.replace(/index\.html$/, '') === new URL('./', self.location).pathname;
      if (isApp) { const copy = res.clone(); caches.open(SHELL).then((c) => c.put('./index.html', copy)); }
      return res;
    }).catch(() => caches.match('./index.html', { ignoreSearch: true })));
    return;
  }

  // Fichiers de l'appli : copie locale tout de suite, mise à jour en arrière-plan.
  e.respondWith(caches.open(SHELL).then(async (c) => {
    const hit = await c.match(req, { ignoreSearch: true });
    const update = fetch(req).then((res) => { if (res.ok) c.put(req, res.clone()); return res; }).catch(() => null);
    return hit || (await update) || new Response('', { status: 504 });
  }));
});
