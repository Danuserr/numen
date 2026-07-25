/**
 * Valoracion de jugadores: media, aptitud de rol y score por casilla.
 * Puerto 1:1 de domain/scoring.py.
 */
"use strict";

import { STATS } from "../models.js";
import * as config from "../config.js";

/** Overall del jugador: el real de EA si se conoce, si no el promedio de los
 * 6 stats. */
export function media(j) {
  if (j.media) return j.media; // 0/null -> caemos al promedio
  const total = j.velocidad + j.tiro + j.pase + j.regate + j.defensa + j.fisico;
  return total / 6.0;
}

/** 0..~99: media ponderada de los 6 stats con los pesos de `posicion`. */
export function aptitudRol(j, posicion) {
  const pesos = config.PESOS_POSICION[posicion];
  if (!pesos) return media(j);
  let s = 0;
  for (const st of STATS) s += j[st] * pesos[st];
  return s;
}

/** Bonus por tener PlayStyles relevantes para la posicion. */
export function bonusPlaystyle(j, posicion) {
  const relevantes = config.PS_RELEVANTES[posicion];
  if (!relevantes || relevantes.size === 0) return 0.0;
  const plus = (j.playstyles_plus || []).filter((ps) => relevantes.has(ps)).length;
  const normal = (j.playstyles || []).filter((ps) => relevantes.has(ps)).length;
  return Math.min(2.0, plus * 1.0) + Math.min(1.2, normal * 0.4);
}

/** Indice del primer tier del slot que admite la posicion del jugador, o null
 * si no es elegible para ese slot. */
export function _tierDe(j, tiers) {
  const natural = tiers && tiers.length && tiers[0].length ? tiers[0][0] : null;
  if (natural && (j.posicion === natural || (j.posiciones_alt || []).includes(natural))) {
    return 0;
  }
  for (let i = 0; i < tiers.length; i++) {
    if (tiers[i].includes(j.posicion)) return i;
  }
  return null;
}

/** Valoracion del jugador para un slot concreto (definido por sus tiers).
 * null si el jugador no es elegible. */
export function scoreEnCasilla(j, tiers) {
  const tier = _tierDe(j, tiers);
  if (tier === null) return null;
  const posicionSlot = tiers[0][0];
  const penal = config.PENALIZACION_TIER[Math.min(tier, config.PENALIZACION_TIER.length - 1)];
  return (
    media(j)
    - penal
    + bonusPlaystyle(j, posicionSlot)
    + 0.02 * aptitudRol(j, posicionSlot)
  );
}
