/**
 * Armado del 11 ideal con asignacion OPTIMA. Puerto 1:1 de domain/alineaciones.py.
 *
 * Se modela como un problema de asignacion y se resuelve con min-cost max-flow
 * (coste = -score), que maximiza la suma de valoraciones sobre las 11 casillas
 * con cada jugador usado a lo sumo una vez. Es optimo, no voraz. Soporta:
 *   - fijados:  {indice_de_slot: id_de_jugador}  -> forzar un jugador en un puesto.
 *   - excluidos: Set(id_de_jugador)               -> vetar jugadores del pool.
 */
"use strict";

import { media, scoreEnCasilla, aptitudRol } from "./scoring.js";

/**
 * @typedef {Object} AsignacionSlot
 * @property {string} etiqueta
 * @property {string} posicion_slot
 * @property {Object|null} jugador
 * @property {boolean} fuera_de_posicion
 * @property {boolean} forzado
 * @property {number} score
 */

// ---------------------------------------------------------------------------
// Min-cost max-flow (successive shortest paths con SPFA). Costes enteros.
// ---------------------------------------------------------------------------
class _MCMF {
  constructor(n) {
    this.n = n;
    this.g = Array.from({ length: n }, () => []);
  }

  addEdge(u, v, cap, cost) {
    this.g[u].push([v, cap, cost, this.g[v].length]);
    this.g[v].push([u, 0, -cost, this.g[u].length - 1]);
  }

  resolver(s, t) {
    const INF = Infinity;
    for (;;) {
      const dist = new Array(this.n).fill(INF);
      const enCola = new Array(this.n).fill(false);
      const prevv = new Array(this.n).fill(-1);
      const preve = new Array(this.n).fill(-1);
      dist[s] = 0;
      const dq = [s];
      enCola[s] = true;
      while (dq.length) {
        const u = dq.shift();
        enCola[u] = false;
        const du = dist[u];
        const edges = this.g[u];
        for (let i = 0; i < edges.length; i++) {
          const e = edges[i];
          const [v, cap, cost] = e;
          if (cap > 0 && du + cost < dist[v]) {
            dist[v] = du + cost;
            prevv[v] = u;
            preve[v] = i;
            if (!enCola[v]) { dq.push(v); enCola[v] = true; }
          }
        }
      }
      if (dist[t] === INF) break; // no queda camino aumentante
      let v = t;
      while (v !== s) {
        const e = this.g[prevv[v]][preve[v]];
        e[1] -= 1;
        this.g[v][e[3]][1] += 1;
        v = prevv[v];
      }
    }
  }
}

export function _fueraDePosicion(j, tiers) {
  return !(tiers[0].includes(j.posicion) || (j.posiciones_alt || []).includes(tiers[0][0]));
}

function _slotForzado(etiqueta, tiers, j) {
  return {
    etiqueta,
    posicion_slot: tiers[0][0],
    jugador: j,
    fuera_de_posicion: _fueraDePosicion(j, tiers),
    forzado: true,
    score: media(j),
  };
}

/**
 * `bonusJugador(j) -> number` opcional: se suma al score de cada jugador (util
 * para sesgar el armado hacia un ancla de quimica: liga/nacion).
 * Devuelve una lista paralela a `slots`; cada AsignacionSlot.jugador es null
 * si el puesto no tuvo ningun candidato disponible.
 */
export function armarAlineacion(jugadores, slots, fijados = null, excluidos = null, bonusJugador = null, _cache = null) {
  fijados = { ...(fijados || {}) };
  excluidos = new Set(excluidos || []);

  const pool = jugadores.filter((j) => !excluidos.has(j.id));
  const porId = new Map(pool.map((j) => [j.id, j]));

  const resultado = new Array(slots.length).fill(null);
  const usados = new Set();
  const slotsLibres = [];

  // 1) Colocar los jugadores fijados por el usuario (aunque sea fuera de puesto).
  slots.forEach(([etiqueta, tiers], idx) => {
    const jid = fijados[idx];
    if (jid !== undefined && jid !== null && porId.has(jid) && !usados.has(jid)) {
      resultado[idx] = _slotForzado(etiqueta, tiers, porId.get(jid));
      usados.add(jid);
    } else {
      slotsLibres.push(idx);
    }
  });

  const disponibles = pool.filter((j) => !usados.has(j.id));

  // 2) Candidatos por slot: basta el top (L+1) por score para no perder optimalidad.
  const L = slotsLibres.length;
  const K = L + 1;
  let base = _cache ? _cache.base : null;
  if (!base) {
    base = {};
    for (const idx of slotsLibres) {
      const [, tiers] = slots[idx];
      const pos = tiers[0][0];
      const lst = [];
      for (const j of disponibles) {
        const sc = scoreEnCasilla(j, tiers);
        if (sc !== null) lst.push([sc, aptitudRol(j, pos), j]);
      }
      base[idx] = lst;
    }
    if (_cache) _cache.base = base;
  }

  const universo = new Map();
  const candPorSlot = {};
  for (const idx of slotsLibres) {
    const lst = base[idx];
    let elegibles;
    if (bonusJugador) {
      elegibles = lst.map(([sc, apt, j]) => [sc + bonusJugador(j), apt, j]);
    } else {
      elegibles = lst.slice();
    }
    elegibles.sort((a, b) => {
      if (b[0] !== a[0]) return b[0] - a[0];
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[2].nombre > b[2].nombre ? -1 : a[2].nombre < b[2].nombre ? 1 : 0;
    });
    const top = elegibles.slice(0, K);
    candPorSlot[idx] = top.map(([sc, , j]) => [sc, j]);
    for (const [, , j] of top) universo.set(j.id, j);
  }

  // 3) Grafo: source(0) -> slots(1..L) -> players -> sink.
  const jugadoresCol = Array.from(universo.values());
  const colDe = new Map();
  jugadoresCol.forEach((j, k) => colDe.set(j.id, 1 + L + k));
  const P = jugadoresCol.length;
  const source = 0;
  const sink = 1 + L + P;
  const mcmf = new _MCMF(sink + 1);

  const edgesDeSlot = {};
  slotsLibres.forEach((idx, li) => {
    const node = 1 + li;
    mcmf.addEdge(source, node, 1, 0);
    const refs = [];
    for (const [sc, j] of candPorSlot[idx]) {
      const costo = -Math.round(sc * 1000);
      const jn = colDe.get(j.id);
      mcmf.g[node].push([jn, 1, costo, mcmf.g[jn].length]);
      mcmf.g[jn].push([node, 0, -costo, mcmf.g[node].length - 1]);
      refs.push([mcmf.g[node][mcmf.g[node].length - 1], j]);
    }
    edgesDeSlot[idx] = refs;
  });
  for (const j of jugadoresCol) {
    mcmf.addEdge(colDe.get(j.id), sink, 1, 0);
  }

  mcmf.resolver(source, sink);

  // 4) Recuperar asignacion: la arista slot->jugador con capacidad consumida (0)
  //    es la elegida.
  for (const idx of slotsLibres) {
    const [etiqueta, tiers] = slots[idx];
    let elegido = null;
    for (const [edge, j] of edgesDeSlot[idx]) {
      if (edge[1] === 0) { elegido = j; break; }
    }
    if (elegido === null) {
      resultado[idx] = { etiqueta, posicion_slot: tiers[0][0], jugador: null, fuera_de_posicion: false, forzado: false, score: 0 };
    } else {
      const sc = scoreEnCasilla(elegido, tiers) ?? media(elegido);
      resultado[idx] = {
        etiqueta,
        posicion_slot: tiers[0][0],
        jugador: elegido,
        fuera_de_posicion: _fueraDePosicion(elegido, tiers),
        forzado: false,
        score: sc,
      };
    }
  }

  return resultado;
}

export function huecos(alineacion) {
  return alineacion.filter((a) => a.jugador === null).length;
}
