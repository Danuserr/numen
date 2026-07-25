/**
 * Motor de quimica de EA SPORTS FC 26. Puerto 1:1 de domain/quimica.py.
 *
 * Reglas:
 *   - Umbrales de puntos por cantidad de jugadores que comparten atributo:
 *       CLUB:   2 -> +1, 4 -> +2, 7 -> +3
 *       LIGA:   3 -> +1, 5 -> +2, 8 -> +3
 *       NACION: 2 -> +1, 5 -> +2, 8 -> +3
 *   - La quimica individual de cada jugador = pts(club) + pts(liga) + pts(nacion),
 *     topada (cap) en 3.
 *   - FUERA DE POSICION: 0 y no cuenta para los contadores de sus companeros.
 *   - ICONOS: siempre 3 en posicion. +2 a su NACION y +1 a TODAS las ligas
 *     presentes (comodin). No aportan a CLUB.
 *   - HEROES: siempre 3 en posicion. +2 a su LIGA y +1 a su NACION. No aportan a CLUB.
 *   - Quimica del equipo = suma de las individuales, maximo 33 (11 x 3).
 */
"use strict";

export const UMBRAL_CLUB = [[7, 3], [4, 2], [2, 1]];
export const UMBRAL_LIGA = [[8, 3], [5, 2], [3, 1]];
export const UMBRAL_NACION = [[8, 3], [5, 2], [2, 1]];

function _pts(cuenta, umbrales) {
  for (const [n, pts] of umbrales) {
    if (cuenta >= n) return pts;
  }
  return 0;
}

/** True si el jugador puede jugar en su posicion natural o alternativa. */
export function enPosicion(j, posicionSlot) {
  return j.posicion === posicionSlot || (j.posiciones_alt || []).includes(posicionSlot);
}

/**
 * `asignaciones`: lista de [jugador|null, posicion_de_la_casilla].
 * Devuelve { porSlot: number[], total: number }.
 */
export function calcular(asignaciones) {
  const n = asignaciones.length;
  const enPos = [];
  asignaciones.forEach(([j, pos], i) => {
    if (j !== null && j !== undefined && enPosicion(j, pos)) enPos.push([i, j]);
  });

  const club = {};
  const liga = {};
  const nacion = {};
  const ligasPresentes = new Set();
  let iconos = 0;

  for (const [, j] of enPos) {
    if (j.es_icono) {
      if (j.nacion) nacion[j.nacion] = (nacion[j.nacion] || 0) + 2;
      iconos += 1;
    } else if (j.es_heroe) {
      if (j.liga) { liga[j.liga] = (liga[j.liga] || 0) + 2; ligasPresentes.add(j.liga); }
      if (j.nacion) nacion[j.nacion] = (nacion[j.nacion] || 0) + 1;
    } else {
      if (j.club) club[j.club] = (club[j.club] || 0) + 1;
      if (j.liga) { liga[j.liga] = (liga[j.liga] || 0) + 1; ligasPresentes.add(j.liga); }
      if (j.nacion) nacion[j.nacion] = (nacion[j.nacion] || 0) + 1;
    }
  }

  if (iconos) {
    for (const L of ligasPresentes) liga[L] += iconos;
  }

  const porSlot = new Array(n).fill(0);
  for (const [i, j] of enPos) {
    if (j.es_icono || j.es_heroe) {
      porSlot[i] = 3;
      continue;
    }
    const c = j.club ? _pts(club[j.club], UMBRAL_CLUB) : 0;
    const l = j.liga ? _pts(liga[j.liga], UMBRAL_LIGA) : 0;
    const na = j.nacion ? _pts(nacion[j.nacion], UMBRAL_NACION) : 0;
    porSlot[i] = Math.min(3, c + l + na);
  }

  return { porSlot, total: Math.min(33, porSlot.reduce((a, b) => a + b, 0)) };
}

/** Contadores efectivos de club/liga/nacion (con bonos de iconos/heroes) entre
 * los titulares en posicion. Devuelve {club, liga, nacion, enPosIdx}. */
function _contadores(asignaciones) {
  const enPosIdx = [];
  asignaciones.forEach(([j, pos], i) => {
    if (j !== null && j !== undefined && enPosicion(j, pos)) enPosIdx.push(i);
  });
  const club = {};
  const liga = {};
  const nacion = {};
  const ligasPresentes = new Set();
  let iconos = 0;
  for (const i of enPosIdx) {
    const j = asignaciones[i][0];
    if (j.es_icono) {
      if (j.nacion) nacion[j.nacion] = (nacion[j.nacion] || 0) + 2;
      iconos += 1;
    } else if (j.es_heroe) {
      if (j.liga) { liga[j.liga] = (liga[j.liga] || 0) + 2; ligasPresentes.add(j.liga); }
      if (j.nacion) nacion[j.nacion] = (nacion[j.nacion] || 0) + 1;
    } else {
      if (j.club) club[j.club] = (club[j.club] || 0) + 1;
      if (j.liga) { liga[j.liga] = (liga[j.liga] || 0) + 1; ligasPresentes.add(j.liga); }
      if (j.nacion) nacion[j.nacion] = (nacion[j.nacion] || 0) + 1;
    }
  }
  for (let k = 0; k < iconos; k++) {
    for (const L of ligasPresentes) liga[L] = (liga[L] || 0) + 1;
  }
  return { club, liga, nacion, enPosIdx };
}

/**
 * Explica la quimica: por casilla, por que tiene sus puntos, y los totales
 * del equipo por atributo.
 * Devuelve [porSlot, tallies] donde porSlot[i] = {quimica, en_posicion, motivos}
 * y tallies = {club|liga|nacion: [{nombre, cuenta, pts}, ...]}.
 */
export function desglose(asignaciones) {
  const { club, liga, nacion, enPosIdx } = _contadores(asignaciones);
  const enPos = new Set(enPosIdx);
  const porSlot = [];
  asignaciones.forEach(([j, pos], i) => {
    const info = { quimica: 0, en_posicion: false, motivos: [] };
    if (j === null || j === undefined) {
      porSlot.push(info);
      return;
    }
    info.en_posicion = enPos.has(i);
    if (!enPos.has(i)) {
      info.motivos.push({ tipo: "fuera", nombre: pos, cuenta: 0, pts: 0 });
      porSlot.push(info);
      return;
    }
    if (j.es_icono || j.es_heroe) {
      info.quimica = 3;
      const tipo = j.es_icono ? "icono" : "heroe";
      info.motivos.push({ tipo, nombre: tipo[0].toUpperCase() + tipo.slice(1), cuenta: 0, pts: 3 });
      porSlot.push(info);
      return;
    }
    const c = j.club ? _pts(club[j.club], UMBRAL_CLUB) : 0;
    const l = j.liga ? _pts(liga[j.liga], UMBRAL_LIGA) : 0;
    const na = j.nacion ? _pts(nacion[j.nacion], UMBRAL_NACION) : 0;
    info.quimica = Math.min(3, c + l + na);
    if (j.club) info.motivos.push({ tipo: "club", nombre: j.club, cuenta: club[j.club], pts: c });
    if (j.liga) info.motivos.push({ tipo: "liga", nombre: j.liga, cuenta: liga[j.liga], pts: l });
    if (j.nacion) info.motivos.push({ tipo: "nacion", nombre: j.nacion, cuenta: nacion[j.nacion], pts: na });
    porSlot.push(info);
  });

  function _tally(counter, umbral) {
    const out = [];
    const entries = Object.entries(counter).sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
    });
    for (const [nombre, cuenta] of entries) {
      if (cuenta >= 1) out.push({ nombre, cuenta, pts: _pts(cuenta, umbral) });
    }
    return out;
  }

  const tallies = {
    club: _tally(club, UMBRAL_CLUB),
    liga: _tally(liga, UMBRAL_LIGA),
    nacion: _tally(nacion, UMBRAL_NACION),
  };
  return [porSlot, tallies];
}
