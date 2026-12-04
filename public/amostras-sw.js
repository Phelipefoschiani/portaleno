// Service worker do formulário de amostras: guarda a página e os arquivos para abrir sem internet.
// Escopo: só /amostras (não interfere no sistema, na roça nem na produção).
const CACHE = 'amostras-eno-v1';
const PAGINA = '/amostras/';
const PRECARGA = [PAGINA, '/amostras.webmanifest', '/favicon-192.png', '/apple-touch-icon.png'];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(c => c.addAll(PRECARGA)).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(chaves => Promise.all(chaves.filter(c => c.startsWith('amostras-eno-') && c !== CACHE).map(c => caches.delete(c))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // Só o próprio site; banco, mapa e fotos vão direto para a rede
  if (url.origin !== self.location.origin) return;

  // Página: rede primeiro (versão nova); sem internet, a guardada
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(resp => {
          const copia = resp.clone();
          caches.open(CACHE).then(c => c.put(PAGINA, copia));
          return resp;
        })
        .catch(() => caches.match(PAGINA))
    );
    return;
  }

  // Arquivos (JS, CSS, imagens): guardados na primeira vez
  event.respondWith(
    caches.match(req).then(guardado => {
      if (guardado) return guardado;
      return fetch(req).then(resp => {
        if (resp.ok) {
          const copia = resp.clone();
          caches.open(CACHE).then(c => c.put(req, copia));
        }
        return resp;
      });
    })
  );
});
