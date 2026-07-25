/**
 * Armado del 11 teniendo en cuenta la QUIMICA (no solo la media).
 * Puerto 1:1 de domain/optimizar.py.
 *
 * Heuristica en dos fases:
 *   1) Candidatos por ANCLA: se prueba armar el equipo sesgado hacia cada una
 *      de las ligas y naciones mas presentes en el pool.
 *   2) BUSQUEDA LOCAL (hill-climbing): partiendo del mejor candidato, se
 *      prueban intercambios casilla a casilla que mejoren el objetivo.
 *
 * Objetivos: "media" | "quimica" | "equilibrado".
 */
"use strict";

import { armarAlineacion, _fueraDePosicion } from "./alineaciones.js";
import { media, scoreEnCasilla } from "./scoring.js";
import { calcular } from "./quimica.js";

export const BONUS_ANCLA = 30.0;
const _PESO_QUIMICA = { media: 0.0, equilibrado: 20.0, quimica: 100000.0 };

function _elegible(j, tiers) {
  return tiers.some((t) => t.includes(j.posicion)) ||
    !!(tiers && tiers[0] && (j.posiciones_alt || []).includes(tiers[0][0]));
}

function _scoreEquipo(asign, slots, objetivo) {
  const pares = slots.map((s, i) => [asign[i], s[1][0][0]]);
  const chem = calcular(pares).total;
  const ms = asign.filter(Boolean).reduce((a, j) => a + media(j), 0);
  const peso = _PESO_QUIMICA[objetivo] ?? 0.0;
  return [chem * peso + ms, chem, ms];
}

function _contarPor(pool, attr) {
  const cnt = new Map();
  for (const j of pool) {
    const v = j[attr];
    if (v) cnt.set(v, (cnt.get(v) || 0) + 1);
  }
  return cnt;
}

function _anclas(pool, top = 6) {
  const ligas = _contarPor(pool, "liga");
  const naciones = _contarPor(pool, "nacion");
  const mostCommon = (m, n) => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map((x) => x[0]);
  const out = mostCommon(ligas, top).map((L) => ["liga", L]);
  out.push(...mostCommon(naciones, top).map((N) => ["nacion", N]));
  return out;
}

export function armarConQuimica(pool, slots, objetivo = "quimica", fijados = null, excluidos = null) {
  fijados = fijados || {};
  excluidos = new Set(excluidos || []);

  const _cache = {};
  const candidatos = [armarAlineacion(pool, slots, fijados, excluidos, null, _cache)];
  if (objetivo !== "media") {
    for (const [tipo, val] of _anclas(pool)) {
      const b = tipo === "liga"
        ? (j) => (j.liga === val ? BONUS_ANCLA : 0.0)
        : (j) => (j.nacion === val ? BONUS_ANCLA : 0.0);
      candidatos.push(armarAlineacion(pool, slots, fijados, excluidos, b, _cache));
    }
  }

  let mejor = candidatos[0];
  let mejorScore = -Infinity;
  for (const c of candidatos) {
    const [s] = _scoreEquipo(c.map((a) => a.jugador), slots, objetivo);
    if (s > mejorScore) { mejorScore = s; mejor = c; }
  }
  let asign = mejor.map((a) => a.jugador);
  if (objetivo !== "media") {
    asign = _mejorarLocal(asign, pool, slots, objetivo, fijados, excluidos);
  }
  return _aAsignacion(asign, slots);
}

function _mejorarLocal(asign, pool, slots, objetivo, fijados, excluidos, pasadas = 4) {
  asign = asign.slice();
  let mejorScore = _scoreEquipo(asign, slots, objetivo)[0];
  const eligBase = [];
  for (const [, tiers] of slots) {
    const lst = pool.filter((j) => !excluidos.has(j.id) && _elegible(j, tiers));
    lst.sort((a, b) => media(b) - media(a));
    eligBase.push(lst);
  }
  let usados = new Set(asign.filter(Boolean).map((j) => j.id));
  for (let p = 0; p < pasadas; p++) {
    let mejoro = false;
    for (let i = 0; i < slots.length; i++) {
      if (fijados[i] !== undefined) continue;
      let actual = asign[i];
      const candidatosSlot = eligBase[i].filter((j) => !usados.has(j.id)).slice(0, 30);
      for (const cand of candidatosSlot) {
        asign[i] = cand;
        const s = _scoreEquipo(asign, slots, objetivo)[0];
        if (s > mejorScore + 1e-9) {
          mejorScore = s;
          actual = cand;
          mejoro = true;
        } else {
          asign[i] = actual;
        }
      }
      asign[i] = actual;
      usados = new Set(asign.filter(Boolean).map((j) => j.id));
    }
    if (!mejoro) break;
  }
  return asign;
}

function _aAsignacion(asign, slots) {
  const out = [];
  slots.forEach(([et, tiers], i) => {
    const j = asign[i];
    if (!j) {
      out.push({ etiqueta: et, posicion_slot: tiers[0][0], jugador: null, fuera_de_posicion: false, score: 0 });
    } else {
      out.push({
        etiqueta: et,
        posicion_slot: tiers[0][0],
        jugador: j,
        fuera_de_posicion: _fueraDePosicion(j, tiers),
        score: scoreEnCasilla(j, tiers) ?? media(j),
      });
    }
  });
  return out;
}

/**
 * Mejor 11 (por objetivo) cuyo COSTE total no supere `presupuesto`, usando
 * solo jugadores negociables (con precio). Devuelve [asignacion, coste, dentroPresupuesto].
 */
export function armarPorPresupuesto(pool, slots, presupuesto, objetivo = "equilibrado", fijados = null, excluidos = null) {
  fijados = fijados || {};
  excluidos = excluidos || new Set();
  const fijIds = new Set(Object.values(fijados));
  const tradeable = pool.filter((j) => j.precio || fijIds.has(j.id));
  const base = armarConQuimica(tradeable, slots, objetivo, fijados, excluidos);
  let asign = base.map((a) => a.jugador);
  let coste = asign.filter((j) => j && j.precio).reduce((a, j) => a + j.precio, 0);
  if (coste > presupuesto) {
    asign = _repararPresupuesto(asign, tradeable, slots, presupuesto, objetivo, fijados, excluidos);
    coste = asign.filter((j) => j && j.precio).reduce((a, j) => a + j.precio, 0);
  }
  return [_aAsignacion(asign, slots), coste, coste <= presupuesto];
}

function _repararPresupuesto(asign, pool, slots, presupuesto, objetivo, fijados, excluidos) {
  fijados = fijados || {};
  excluidos = excluidos || new Set();
  asign = asign.slice();

  function coste(a) {
    return a.filter((j) => j && j.precio).reduce((acc, j) => acc + j.precio, 0);
  }

  const eligBase = [];
  for (const [, tiers] of slots) {
    const lst = pool.filter((j) => !excluidos.has(j.id) && _elegible(j, tiers));
    lst.sort((a, b) => media(b) - media(a));
    eligBase.push(lst);
  }

  for (let iter = 0; iter < 80; iter++) {
    if (coste(asign) <= presupuesto) break;
    const baseObj = _scoreEquipo(asign, slots, objetivo)[0];
    const usados = new Set(asign.filter(Boolean).map((j) => j.id));
    let mejor = null; // [costoCalidad, slot, candidato]
    slots.forEach((_s, i) => {
      if (fijados[i] !== undefined) return;
      const actual = asign[i];
      if (!actual || !actual.precio) return;
      const elig = eligBase[i]
        .filter((j) => !usados.has(j.id) && (j.precio || 0) < actual.precio)
        .slice(0, 15);
      for (const cand of elig) {
        const ahorro = actual.precio - (cand.precio || 0);
        if (ahorro <= 0) continue;
        asign[i] = cand;
        const perdida = baseObj - _scoreEquipo(asign, slots, objetivo)[0];
        asign[i] = actual;
        const costoCalidad = perdida / ahorro;
        if (mejor === null || costoCalidad < mejor[0]) mejor = [costoCalidad, i, cand];
      }
    });
    if (mejor === null) break;
    const [, i, cand] = mejor;
    asign[i] = cand;
  }
  return asign;
}

/** Mejores alternativas (profundidad) para una casilla. */
export function alternativasSlot(pool, slots, slotIdx, usadosIds, n = 5) {
  const [, tiers] = slots[slotIdx];
  const usados = new Set(usadosIds);
  const elig = pool.filter((j) => !usados.has(j.id) && _elegible(j, tiers));
  elig.sort((a, b) => media(b) - media(a));
  return elig.slice(0, n);
}

/**
 * Reordena el MISMO conjunto de jugadores entre las casillas para maximizar la
 * quimica total, sin cambiar quienes juegan.
 */
export function reordenarQuimica(asign, slots) {
  asign = asign.slice();
  const n = slots.length;

  function quim(a) {
    const pares = slots.map((s, i) => [a[i], s[1][0][0]]);
    return calcular(pares).total;
  }

  let mejor = quim(asign);
  let mejoro = true;
  while (mejoro) {
    mejoro = false;
    for (let i = 0; i < n; i++) {
      for (let k = i + 1; k < n; k++) {
        const ji = asign[i];
        const jk = asign[k];
        if (!ji && !jk) continue;
        if (ji && _fueraDePosicion(ji, slots[k][1])) continue;
        if (jk && _fueraDePosicion(jk, slots[i][1])) continue;
        [asign[i], asign[k]] = [jk, ji];
        const nuevo = quim(asign);
        if (nuevo > mejor) {
          mejor = nuevo;
          mejoro = true;
        } else {
          [asign[i], asign[k]] = [ji, jk];
        }
      }
    }
  }
  return asign;
}
