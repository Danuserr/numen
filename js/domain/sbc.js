/**
 * Solucionador de SBC (Squad Building Challenge). Puerto 1:1 de domain/sbc.py.
 *
 * La VALORACION del equipo usa la formula exacta de EA SPORTS FC:
 *     avg = SUMA / N            (N = 11, sin redondear)
 *     CF  = sum(rating - avg)   solo de los jugadores por encima de la media
 *     Rating = floor((SUMA + CF) / N)
 *
 * El solver es una busqueda local con penalizacion.
 */
"use strict";

import { media } from "./scoring.js";
import * as quimica from "./quimica.js";

/** Valoracion del equipo con la formula de EA (jugadores sobre la media
 * cuentan extra). */
export function ratingEquipo(medias) {
  const n = medias.length;
  if (!n) return 0;
  const suma = medias.reduce((a, b) => a + b, 0);
  const avg = suma / n;
  const cf = medias.filter((m) => m > avg).reduce((a, m) => a + (m - avg), 0);
  return Math.floor((suma + cf) / n);
}

function _cuentaLiga(asign, nombre) {
  return asign.filter((j) => j && j.liga === nombre).length;
}

function _cuentaNacion(asign, nombre) {
  return asign.filter((j) => j && j.nacion === nombre).length;
}

/** Estado de cada requisito para una asignacion (lista de 11 Jugador|null). */
export function evaluarRequisitos(asign, slots, req) {
  const medias = asign.filter(Boolean).map((j) => Math.round(media(j)));
  const rating = ratingEquipo(medias);
  const pares = slots.map((s, i) => [asign[i], s[1][0][0]]);
  const chem = quimica.calcular(pares).total;
  const reqs = [];

  function add(nombre, actual, objetivo) {
    reqs.push({ nombre, actual, objetivo, cumple: actual >= objetivo });
  }

  if (req.min_rating) add(`Media ≥ ${req.min_rating}`, rating, req.min_rating);
  if (req.min_quimica) add(`Química ≥ ${req.min_quimica}`, chem, req.min_quimica);
  if (req.liga && req.liga.nombre) {
    add(`${req.liga.min}+ de ${req.liga.nombre}`, _cuentaLiga(asign, req.liga.nombre), req.liga.min);
  }
  if (req.nacion && req.nacion.nombre) {
    add(`${req.nacion.min}+ de ${req.nacion.nombre}`, _cuentaNacion(asign, req.nacion.nombre), req.nacion.min);
  }
  if (req.umbral && req.umbral.media) {
    const c = medias.filter((m) => m >= req.umbral.media).length;
    add(`${req.umbral.min}+ con media ≥ ${req.umbral.media}`, c, req.umbral.min);
  }

  return { rating, quimica: chem, requisitos: reqs, cumple: reqs.every((r) => r.cumple) };
}

// Peso de un requisito DURO incumplido.
export const W_REQ = 1_000_000_000_000.0;
export const PESO_CHEM = 500.0;
export const PISO_CHEM = 15;
export const W_PISO = 60_000.0;

function _penalizacion(asign, slots, req) {
  const est = evaluarRequisitos(asign, slots, req);
  let pen = 0.0;
  for (const r of est.requisitos) pen += Math.max(0, r.objetivo - r.actual) * W_REQ;
  return pen;
}

function _precioOrden(j) {
  return j.precio || 0;
}

function _coste(asign) {
  return asign.filter((j) => j && j.precio).reduce((a, j) => a + j.precio, 0);
}

/**
 * Devuelve [asignacion: Jugador[], estado] buscando el 11 mas barato que
 * cumpla `req`.
 * `permitirSinPrecio=true` admite ademas las cartas NO negociables (precio null).
 */
export function resolverSbc(pool, slots, req, pasadas = 8, permitirSinPrecio = false) {
  const usables = permitirSinPrecio ? pool.slice() : pool.filter((j) => j.precio);
  if (usables.length < slots.length) return [null, null];

  const porPrecio = usables.slice().sort((a, b) => _precioOrden(a) - _precioOrden(b));
  const porMedia = usables.slice().sort((a, b) => media(b) - media(a));

  const candIds = new Map();
  for (const j of porPrecio.slice(0, 220)) candIds.set(j.id, j);
  for (const j of porMedia.slice(0, 120)) candIds.set(j.id, j);

  if (req.min_rating) {
    const umbral = req.min_rating - 2;
    const aptos = usables.filter((j) => media(j) >= umbral);
    for (const j of aptos.sort((a, b) => _precioOrden(a) - _precioOrden(b)).slice(0, 220)) candIds.set(j.id, j);
  }
  if (req.umbral && req.umbral.media) {
    const aptos = usables.filter((j) => media(j) >= req.umbral.media);
    for (const j of aptos.sort((a, b) => _precioOrden(a) - _precioOrden(b)).slice(0, 80)) candIds.set(j.id, j);
  }
  if (req.min_quimica) {
    const umbral = (req.min_rating || 0) - 2;
    const base = umbral > 0 ? usables.filter((j) => media(j) >= umbral) : usables;
    for (const attr of ["liga", "nacion"]) {
      const grupos = new Map();
      for (const j of base) {
        const v = j[attr];
        if (v) {
          if (!grupos.has(v)) grupos.set(v, []);
          grupos.get(v).push(j);
        }
      }
      const top = [...grupos.entries()].sort((a, b) => b[1].length - a[1].length).slice(0, 10);
      for (const [, js] of top) {
        for (const j of js.slice().sort((a, b) => _precioOrden(a) - _precioOrden(b)).slice(0, 20)) candIds.set(j.id, j);
      }
    }
  }
  for (const clave of ["liga", "nacion"]) {
    const r = req[clave];
    if (r && r.nombre) {
      const grupo = usables.filter((j) => j[clave] === r.nombre);
      for (const j of grupo.slice().sort((a, b) => _precioOrden(a) - _precioOrden(b)).slice(0, 40)) candIds.set(j.id, j);
    }
  }
  const cand = [...candIds.values()];

  const n = slots.length;
  let asign = null;
  if (req.min_rating) {
    const aptos = cand.filter((j) => media(j) >= req.min_rating).sort((a, b) => _precioOrden(a) - _precioOrden(b));
    if (aptos.length >= n) asign = aptos.slice(0, n);
  }
  if (asign === null) {
    asign = cand.slice().sort((a, b) => _precioOrden(a) - _precioOrden(b)).slice(0, n);
  }

  const pideQuimica = !!req.min_quimica;

  function costoTotal(a) {
    const est = evaluarRequisitos(a, slots, req);
    let pen = 0.0;
    for (const r of est.requisitos) pen += Math.max(0, r.objetivo - r.actual) * W_REQ;
    const chem = est.quimica;
    if (!pideQuimica) pen += Math.max(0, PISO_CHEM - chem) * W_PISO;
    return _coste(a) + pen - chem * PESO_CHEM;
  }

  let mejor = costoTotal(asign);
  for (let p = 0; p < pasadas; p++) {
    let mejoro = false;
    for (let i = 0; i < n; i++) {
      const usados = new Set(asign.filter(Boolean).map((j) => j.id));
      let actual = asign[i];
      for (const c of cand) {
        if (usados.has(c.id)) continue;
        asign[i] = c;
        const nuevo = costoTotal(asign);
        if (nuevo < mejor - 1e-9) {
          mejor = nuevo;
          actual = c;
          mejoro = true;
        } else {
          asign[i] = actual;
        }
      }
    }
    if (!mejoro) break;
  }

  const estado = evaluarRequisitos(asign, slots, req);
  estado.coste = _coste(asign);
  return [asign, estado];
}
