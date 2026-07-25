/**
 * Service Worker de The Squad — hace la PWA instalable y utilizable OFFLINE.
 *
 * Estrategias (una por tipo de recurso):
 *   1) App shell (index.html, style.css, app.js, js/*, manifest, iconos)
 *      → precache en 'install' + CACHE-FIRST. Carga instantánea y sin red.
 *   2) data/seed.json (¡el catálogo, ~14 MB!) → STALE-WHILE-REVALIDATE:
 *      se sirve al instante desde caché y se refresca en segundo plano
 *      (con guarda de frescura de 6 h para no re-bajar 14 MB en cada apertura).
 *   3) Fotos de carta del CDN game-assets.fut.gg (cross-origin, respuestas
 *      OPACAS) → CACHE-FIRST con un TOPE de entradas (poda tipo LRU) para no
 *      llenar el disco.
 *
 * IMPORTANTE — cómo publicar cambios:
 *   El shell se sirve CACHE-FIRST, así que un cambio en index.html/style.css/
 *   app.js/js/* NO llega a los usuarios hasta que este SW se actualice. Para
 *   forzarlo, SUBE la VERSION de abajo (v1 → v2): al cambiar el nombre de las
 *   cachés, 'activate' borra las viejas y 'install' vuelve a precachear todo.
 *   (Subir solo el ?v=N del HTML no basta: el lookup usa ignoreSearch.)
 *
 * Nota GitHub Pages: la app vive bajo /the-squad/, por eso TODO es relativo y el
 * scope del SW queda acotado a esa carpeta (no a todo danuserr.github.io).
 */
"use strict";

// -- versión de cachés (súbela para publicar cambios del shell) ---------------
const VERSION = "v2";
const SHELL_CACHE = `ts-shell-${VERSION}`;
const DATA_CACHE = `ts-data-${VERSION}`;
const IMG_CACHE = `ts-img-${VERSION}`;
const CACHES_VIGENTES = new Set([SHELL_CACHE, DATA_CACHE, IMG_CACHE]);

// Tope de fotos de carta en disco (respuestas opacas ocupan bastante por el
// "padding" de seguridad del navegador). Al superarlo, se podan las más viejas.
const MAX_IMAGENES = 350;

// Si la copia cacheada del seed lleva menos de esto, no la re-descargamos en
// segundo plano. Mismo criterio de frescura que el resto de la app (6 h).
const SEED_FRESCO_MS = 6 * 60 * 60 * 1000;

// Host del CDN público de FUT.GG donde viven las fotos de carta.
const CDN_IMAGENES = "game-assets.fut.gg";

// App shell a precachear. Rutas relativas al propio sw.js (→ /the-squad/…).
// OJO: aquí NO va data/seed.json (14 MB); ese se cachea bajo demanda (SWR).
const SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./app.js",
  "./manifest.json",
  "./data/sbc.json",
  "./js/apiLocal.js",
  "./js/config.js",
  "./js/mobile.js",
  "./js/models.js",
  "./js/presenter.js",
  "./js/store.js",
  "./js/domain/alineaciones.js",
  "./js/domain/analisis.js",
  "./js/domain/dcp.js",
  "./js/domain/iaLocal.js",
  "./js/domain/optimizar.js",
  "./js/domain/quimica.js",
  "./js/domain/sbc.js",
  "./js/domain/scoring.js",
  "./icons/favicon-32.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/apple-touch-icon-180.png",
];

// -- install: precachea el shell ---------------------------------------------
self.addEventListener("install", (event) => {
  self.skipWaiting(); // el SW nuevo toma el control sin esperar a cerrar pestañas
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL_CACHE);
    // addAll() aborta entero si un solo recurso falla (404); añadimos uno a uno
    // para que un asset faltante no rompa toda la instalación de la PWA.
    await Promise.allSettled(SHELL.map((u) => cache.add(u)));
  })());
});

// -- activate: limpia cachés de versiones viejas -----------------------------
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const nombres = await caches.keys();
    await Promise.all(
      nombres
        .filter((n) => n.startsWith("ts-") && !CACHES_VIGENTES.has(n))
        .map((n) => caches.delete(n))
    );
    await self.clients.claim(); // controla ya las pestañas abiertas
  })());
});

// -- fetch: enruta cada petición a su estrategia -----------------------------
self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return; // solo cacheamos GET

  const url = new URL(req.url);

  // 1) Fotos de carta (CDN, cross-origin, opacas) → cache-first + poda LRU.
  if (url.hostname === CDN_IMAGENES) {
    event.respondWith(imagenCacheFirst(req));
    return;
  }

  // De aquí en adelante, solo el propio origen.
  if (url.origin !== self.location.origin) return;

  // 2) Catálogo de jugadores (14 MB) → stale-while-revalidate.
  if (url.pathname.endsWith("/data/seed.json")) {
    event.respondWith(seedSWR(req));
    return;
  }

  // 3) Navegaciones (barra de direcciones, arranque de la PWA) → red primero,
  //    con caída al index.html cacheado cuando no hay conexión.
  if (req.mode === "navigate") {
    event.respondWith(navegacion(req));
    return;
  }

  // 4) Resto del shell (css/js/iconos) → cache-first (ignora el ?v=N del HTML).
  event.respondWith(shellCacheFirst(req));
});

// -- estrategias --------------------------------------------------------------

/** Navegación: intenta red (HTML fresco) y cae al shell cacheado si no hay red. */
async function navegacion(req) {
  try {
    return await fetch(req);
  } catch {
    const cache = await caches.open(SHELL_CACHE);
    return (
      (await cache.match("./index.html")) ||
      (await cache.match("./")) ||
      Response.error()
    );
  }
}

/** Shell: sirve de caché al instante; si no está, red y lo cachea de paso.
 *  ignoreSearch:true hace que style.css?v=4 case con la copia de style.css. */
async function shellCacheFirst(req) {
  const cache = await caches.open(SHELL_CACHE);
  const cacheado = await cache.match(req, { ignoreSearch: true });
  if (cacheado) return cacheado;
  try {
    const red = await fetch(req);
    if (red && red.ok && red.type === "basic") cache.put(req, red.clone());
    return red;
  } catch {
    return Response.error();
  }
}

/** Seed: sirve la copia cacheada ya, y la refresca en segundo plano solo si
 *  lleva más de 6 h (evita re-bajar 14 MB en cada apertura). */
async function seedSWR(req) {
  const cache = await caches.open(DATA_CACHE);
  const cacheado = await cache.match(req);

  const refrescar = () =>
    fetch(req)
      .then((red) => { if (red && red.ok) cache.put(req, red.clone()); return red; })
      .catch(() => null);

  if (cacheado) {
    const fecha = Date.parse(cacheado.headers.get("date") || "");
    if (!fecha || Date.now() - fecha > SEED_FRESCO_MS) refrescar(); // sin await: 2º plano
    return cacheado;
  }
  // Primera vez (sin caché): hay que esperar a la red.
  return (await refrescar()) || Response.error();
}

/** Foto de carta: cache-first. Cachea incluso respuestas OPACAS (status 0) y
 *  poda las más viejas cuando se supera el tope. La reinserción en un HIT mueve
 *  la entrada al final de keys() → poda aproximadamente por menos-usada (LRU). */
async function imagenCacheFirst(req) {
  const cache = await caches.open(IMG_CACHE);
  const cacheado = await cache.match(req);
  if (cacheado) {
    cache.put(req, cacheado.clone()).catch(() => {}); // "toca" la entrada (LRU)
    return cacheado;
  }
  let red;
  try {
    red = await fetch(req); // <img> cross-origin → petición no-cors → respuesta opaca
  } catch {
    return Response.error();
  }
  // Guardar + podar en segundo plano; no bloquea la respuesta de la imagen.
  cache.put(req, red.clone()).then(() => podarImagenes(cache)).catch(() => {});
  return red;
}

/** Poda FIFO/LRU: si hay más de MAX_IMAGENES, borra las más viejas (keys()
 *  respeta el orden de inserción; el HIT reinserta para no borrar las usadas). */
async function podarImagenes(cache) {
  const keys = await cache.keys();
  const sobran = keys.length - MAX_IMAGENES;
  for (let i = 0; i < sobran; i++) await cache.delete(keys[i]);
}
