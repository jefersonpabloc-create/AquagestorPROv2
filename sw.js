/* AquaGestor PRO — service worker (v28 PWA)
   Estratégia:
   - App shell (index, manifest, ícones): cache-first, cache versionado.
   - Navegação (abrir o app): network-first com fallback ao cache —
     com rede busca a versão nova publicada; offline abre a última versão.
   - NUNCA cacheia API/Supabase nem POST: só GET do mesmo domínio
     e apenas arquivos do shell. Dados ficam no localStorage + fila de sync. */
'use strict';

const CACHE = 'aquagestor-v28';
const SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-192.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))
      ))
      .then(() => self.clients.claim())
  );
});

function _isShellFile(url) {
  const path = url.pathname;
  return path.endsWith('/') ||
    path.endsWith('/index.html') ||
    path.endsWith('/manifest.webmanifest') ||
    /\/icons\/[^/]+\.png$/.test(path);
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;                    // POST etc.: rede direta
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;     // Supabase/API/fontes: rede direta, sem cache

  if (req.mode === 'navigate') {
    // Network-first: versão nova quando houver rede; offline, última versão salva.
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((cache) => cache.put('./index.html', copy));
          return res;
        })
        .catch(() => caches.match('./index.html').then((r) => r || caches.match('./')))
    );
    return;
  }

  if (_isShellFile(url)) {
    // Cache-first para o shell.
    event.respondWith(
      caches.match(req).then((hit) => hit || fetch(req).then((res) => {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy));
        return res;
      }))
    );
  }
  // Qualquer outro GET do mesmo domínio: rede direta (sem cache).
});
