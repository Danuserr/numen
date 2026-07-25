/**
 * Serializacion de jugadores y formaciones a objetos para el frontend.
 * Puerto 1:1 de ui_web/presenter_web.py.
 *
 * Diferencia con el original: no hay endpoint /img?id=...&w=... porque no hay
 * servidor. En su lugar, el seed.json trae `imagen_url` con el link directo a
 * la carta real del jugador (CDN publico de FUT.GG); `img` se llena con ese
 * link y, si faltara, app.js cae a un placeholder/silueta (ver NO_HACER.md).
 */
"use strict";

import { media, aptitudRol } from "./domain/scoring.js";
import { COORDS_SLOT } from "./config.js";

const _SPREAD = { 1: 0.0, 2: 0.32, 3: 0.48, 4: 0.62 };

/** Precio en monedas legible (K / M), o 'No tradeable' si no tiene. */
export function formatoPrecio(precio) {
  if (!precio) return "No tradeable";
  if (precio >= 1_000_000) return `${(precio / 1_000_000).toFixed(2)} M monedas`;
  if (precio >= 1000) return `${Math.round(precio / 1000)} K monedas`;
  return `${precio} monedas`;
}

export function compacto(j) {
  return {
    id: j.id,
    nombre: j.nombre,
    posicion: j.posicion,
    media: Math.round(media(j)),
    precio: j.precio,
    precio_txt: formatoPrecio(j.precio),
    genero: j.genero,
    carta: j.carta,
    liga: j.liga,
    nacion: j.nacion,
    club: j.club,
    icono: j.es_icono,
    heroe: j.es_heroe,
    posiciones_alt: j.posiciones_alt,
    img: j.imagen_url || null, // carta real (FUT.GG); si falta, placeholder/silueta
  };
}

/** Para cartas NO negociables (sin precio de mercado): como se obtienen. */
function _comoConseguir(j) {
  if (j.precio) return null;
  const vias = [];
  if (j.es_sbc) vias.push("SBC (Squad Building Challenge)");
  if (j.es_objetivo) vias.push("Objetivos");
  if (j.es_evolution) vias.push("Evolution");
  if (j.es_icono) vias.push("sobres/tienda o SBC de Iconos");
  else if (j.es_heroe) vias.push("sobres/tienda o SBC de Héroes");
  if (!vias.length) vias.push("sobres, SBC u objetivos (según la promo)");
  const promo = j.rareza ? ` · promo: ${j.rareza}` : "";
  return "🔒 No negociable — se consigue por: " + vias.join(" o ") + promo;
}

export function fichaFull(j) {
  const d = compacto(j);
  Object.assign(d, {
    stats: { PAC: j.velocidad, SHO: j.tiro, PAS: j.pase, DRI: j.regate, DEF: j.defensa, FIS: j.fisico },
    como_conseguir: _comoConseguir(j),
    pie: j.pie,
    pie_malo: j.pie_malo,
    filigranas: j.filigranas,
    altura: j.altura,
    aceleracion: j.aceleracion,
    wr_ataque: j.wr_ataque,
    wr_defensa: j.wr_defensa,
    aptitud: Math.round(aptitudRol(j, j.posicion) * 10) / 10,
    playstyles: j.playstyles,
    playstyles_plus: j.playstyles_plus,
  });
  return d;
}

/** Coordenadas (x, y) en 0..1 de cada slot (y=0 arriba/ataque, 1 abajo/porteria),
 * repartiendo en X los slots que comparten etiqueta. */
export function coordsFormacion(slots) {
  const grupos = new Map();
  slots.forEach(([et], i) => {
    if (!grupos.has(et)) grupos.set(et, []);
    grupos.get(et).push(i);
  });
  const coords = new Array(slots.length).fill(null).map(() => [0.5, 0.5]);
  for (const [et, indices] of grupos) {
    const [bx, by] = COORDS_SLOT_FALLBACK(et);
    const n = indices.length;
    const spread = _SPREAD[n] ?? 0.62;
    indices.forEach((idx, k) => {
      let x = n === 1 ? bx : bx - spread / 2 + spread * (k / (n - 1));
      x = Math.min(Math.max(x, 0.08), 0.92);
      coords[idx] = [Math.round(x * 10000) / 10000, Math.round((1 - by) * 10000) / 10000];
    });
  }
  return coords;
}

function COORDS_SLOT_FALLBACK(et) {
  return COORDS_SLOT[et] || [0.5, 0.5];
}
