/**
 * Consultas sobre el plantel: mejores por posicion, ranking por playstyle,
 * resumen y filtros. Puerto 1:1 de domain/analisis.py.
 */
"use strict";

import { media, } from "./scoring.js";
import { tienePlaystyle, todosLosPlaystyles } from "../models.js";

/** minusculas + sin tildes, para comparar nombres de forma robusta. */
export function sinAcentos(s) {
  s = (s || "").toLowerCase();
  return s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim();
}

// Apodos y nombres comunes -> fragmento que SI aparece en el nombre de la carta.
export const ALIAS_JUGADOR = {
  vinicius: "vini", "vinicius jr": "vini", "vinicius junior": "vini",
  cristiano: "ronaldo", "cristiano ronaldo": "ronaldo", cr7: "ronaldo",
  kdb: "de bruyne", "de bruyne": "de bruyne",
  lewa: "robert lewandowski", lewy: "robert lewandowski", ibra: "ibrahimovic",
  dibu: "emiliano martinez", cuti: "cristian romero", fideo: "di maria",
  kun: "sergio aguero", chicharito: "javier hernandez", tigre: "radamel falcao",
  faraon: "salah", "araña": "julian alvarez", arana: "julian alvarez",
  toni: "toni kroos", bobby: "firmino",
  // Apodos y abreviaturas frecuentes (ampliado).
  leo: "messi", m10: "messi", pulga: "messi",
  pelusa: "maradona", d10s: "maradona",
  ney: "neymar", grizi: "griezmann", griezi: "griezmann",
  auba: "aubameyang", sonny: "son heung", r9: "ronaldo", cr: "ronaldo",
  ronaldinho: "ronaldinho", ronaldiño: "ronaldinho", dinho: "ronaldinho",
};

/** ¿La consulta casa con el nombre? Insensible a mayusculas/tildes, con apodos
 * y coincidencia por prefijos de palabra. */
export function coincideNombre(consulta, nombre) {
  const q = sinAcentos(consulta);
  if (!q) return true;
  const n = sinAcentos(nombre);
  if (n.includes(q)) return true;
  if (ALIAS_JUGADOR[q] && n.includes(ALIAS_JUGADOR[q])) return true;
  const qt = q.split(/\s+/).filter(Boolean);
  const nt = n.split(/\s+/).filter(Boolean);
  return qt.every((t) => t.length >= 3 && nt.some((w) => w.startsWith(t)));
}

// ---- Búsqueda con ranking por relevancia + tolerancia a errores de tipeo ----

// Índice de búsqueda por jugador: se calcula una vez y se cachea en el objeto,
// para no re-normalizar 18.960 nombres en cada tecla.
function _idxBusqueda(j) {
  if (j._bq) return j._bq;
  const nombre = sinAcentos(j.nombre);
  const campos = sinAcentos([j.club, j.liga, j.nacion, j.posicion].filter(Boolean).join(" "));
  return (j._bq = { nombre, tokens: nombre.split(/\s+/).filter(Boolean), campos });
}

// Distancia de edición (Levenshtein) y similitud 0..1, para perdonar erratas.
function _lev(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n; if (!n) return m;
  const prev = Array.from({ length: n + 1 }, (_, i) => i);
  for (let i = 1; i <= m; i++) {
    let ant = prev[0]; prev[0] = i;
    for (let jx = 1; jx <= n; jx++) {
      const tmp = prev[jx];
      prev[jx] = Math.min(prev[jx] + 1, prev[jx - 1] + 1, ant + (a[i - 1] === b[jx - 1] ? 0 : 1));
      ant = tmp;
    }
  }
  return prev[n];
}
function _ratio(a, b) { const m = Math.max(a.length, b.length); return m ? 1 - _lev(a, b) / m : 1; }

/** Puntúa cuán relevante es un jugador para la consulta (0 = no casa).
 * exacto > alias > prefijo > prefijo-de-palabra > substring > multi-token >
 * campo (club/liga/nación/posición) > difuso (errata). */
export function puntuarBusqueda(j, consulta) {
  const q = sinAcentos(consulta);
  if (!q) return 1;
  const { nombre, tokens, campos } = _idxBusqueda(j);
  if (nombre === q) return 100;
  const alias = ALIAS_JUGADOR[q];
  if (alias && nombre.includes(alias)) return 95;
  if (nombre.startsWith(q)) return 90;
  const qt = q.split(/\s+/).filter(Boolean);
  // Mismo escalón (70): prefijo de palabra, substring o errata cercana. Dentro
  // del escalón decide la MEDIA, así "mesi" pone a Messi (98) por delante de
  // "Mesík" (66), y "silva" antepone al Silva más famoso.
  if (tokens.some((w) => w.startsWith(q))) return 70;
  if (nombre.includes(q)) return 70;
  if (q.length >= 4) {
    let mejor = 0;
    for (const w of tokens) if (Math.abs(w.length - q.length) <= 2) mejor = Math.max(mejor, _ratio(q, w));
    if (mejor >= 0.80) return 70;
    if (mejor >= 0.72) return 35;
  }
  if (qt.length > 1 && qt.every((t) => t.length >= 2 && tokens.some((w) => w.startsWith(t)))) return 65;
  if (campos && campos.includes(q)) return 50;
  if (qt.length > 1 && qt.every((t) => nombre.includes(t) || campos.includes(t))) return 45;
  return 0;
}

/** Busca por texto y devuelve los jugadores por relevancia y luego media. */
export function buscar(jugadores, texto) {
  const q = (texto || "").trim();
  if (!q) return jugadores;
  const con = [];
  for (const j of jugadores) {
    const s = puntuarBusqueda(j, q);
    if (s > 0) con.push([s, j]);
  }
  con.sort((a, b) => b[0] - a[0] || media(b[1]) - media(a[1]));
  return con.map((x) => x[1]);
}

/** El nombre más parecido a la consulta (para "¿quisiste decir…?"). */
export function sugerirNombre(jugadores, texto) {
  const q = sinAcentos(texto);
  if (q.length < 3) return null;
  let mejor = null, mejorR = 0;
  for (const j of jugadores) {
    for (const w of _idxBusqueda(j).tokens) {
      if (Math.abs(w.length - q.length) > 3) continue;
      const r = _ratio(q, w);
      if (r > mejorR) { mejorR = r; mejor = j; }
    }
  }
  return mejorR >= 0.6 && mejor ? mejor.nombre : null;
}

/** Para cada posicion, los `top` mejores por media (desc). */
export function mejoresPorPosicion(jugadores, top = 1) {
  const porPos = {};
  for (const j of jugadores) {
    (porPos[j.posicion] ||= []).push(j);
  }
  for (const pos of Object.keys(porPos)) {
    porPos[pos].sort((a, b) => {
      const ma = media(a), mb = media(b);
      if (mb !== ma) return mb - ma;
      return a.nombre < b.nombre ? 1 : a.nombre > b.nombre ? -1 : 0;
    });
    if (top > 0) porPos[pos] = porPos[pos].slice(0, top);
  }
  return porPos;
}

/** Mejores jugadores que tienen `playstyle`, ordenados por (PS+ primero, media). */
export function topPorPlaystyle(jugadores, playstyle, n = 3, soloPlus = false) {
  const candidatos = jugadores.filter((j) => tienePlaystyle(j, playstyle, soloPlus));
  candidatos.sort((a, b) => {
    const pa = tienePlaystyle(a, playstyle, true) ? 1 : 0;
    const pb = tienePlaystyle(b, playstyle, true) ? 1 : 0;
    if (pb !== pa) return pb - pa;
    const ma = media(a), mb = media(b);
    if (mb !== ma) return mb - ma;
    return a.nombre < b.nombre ? 1 : a.nombre > b.nombre ? -1 : 0;
  });
  return candidatos.slice(0, n);
}

/** Cuantos jugadores tienen cada playstyle (PS y PS+ juntos), de mas a menos. */
export function resumenPlaystyles(jugadores) {
  const conteo = {};
  for (const j of jugadores) {
    for (const ps of new Set(todosLosPlaystyles(j))) {
      conteo[ps] = (conteo[ps] || 0) + 1;
    }
  }
  return Object.entries(conteo).sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0;
  });
}

/** Aplica todos los filtros dados (los null/0/false se ignoran). */
export function filtrar(jugadores, opts = {}) {
  const {
    texto = null, posicion = null, media_min: mediaMin = 0, playstyle = null,
    genero = null, liga = null, nacion = null, aceleracion = null,
    pie_malo_min: pieMaloMin = 0, filigranas_min: filigranasMin = 0, ps_plus: psPlus = false,
  } = opts;
  const textoNorm = (texto || "").trim();
  const res = [];
  for (const j of jugadores) {
    if (textoNorm && !coincideNombre(textoNorm, j.nombre)) continue;
    if (posicion && j.posicion !== posicion) continue;
    if (mediaMin && media(j) < mediaMin) continue;
    if (playstyle && !tienePlaystyle(j, playstyle, psPlus)) continue;
    if (genero && j.genero !== genero) continue;
    if (liga && j.liga !== liga) continue;
    if (nacion && j.nacion !== nacion) continue;
    if (aceleracion && j.aceleracion !== aceleracion) continue;
    if (pieMaloMin && (j.pie_malo || 0) < pieMaloMin) continue;
    if (filigranasMin && (j.filigranas || 0) < filigranasMin) continue;
    res.push(j);
  }
  return res;
}

/** Ordena por un atributo ('media','velocidad','nombre',...). */
export function ordenar(jugadores, clave, descendente = true) {
  let keyf;
  if (clave === "media") {
    keyf = media;
  } else if (clave === "nombre") {
    const out = jugadores.slice().sort((a, b) => a.nombre.toLowerCase().localeCompare(b.nombre.toLowerCase()));
    return descendente ? out.reverse() : out;
  } else if (clave === "precio") {
    keyf = (j) => j.precio || 0;
  } else {
    keyf = (j) => j[clave] || 0;
  }
  const out = jugadores.slice().sort((a, b) => keyf(a) - keyf(b));
  return descendente ? out.reverse() : out;
}

/** Posiciones que aparecen en el plantel, en un orden de campo razonable. */
export function posicionesPresentes(jugadores) {
  const orden = ["GK", "RB", "CB", "LB", "CDM", "CM", "CAM", "RM", "LM", "RW", "LW", "ST"];
  const presentes = new Set(jugadores.map((j) => j.posicion));
  const ordenadas = orden.filter((p) => presentes.has(p));
  const resto = [...presentes].filter((p) => !orden.includes(p)).sort();
  return [...ordenadas, ...resto];
}

// Clasificacion de cada posicion EA en una linea del campo.
const _LINEA_POR_POS = {
  GK: "POR",
  CB: "DEF", RB: "DEF", LB: "DEF", RWB: "DEF", LWB: "DEF",
  CDM: "MED", CM: "MED", CAM: "MED", RM: "MED", LM: "MED",
  RW: "ATA", LW: "ATA", RF: "ATA", LF: "ATA", CF: "ATA", ST: "ATA",
};

/**
 * Estadisticas agregadas del once para el panel de EQUIPO.
 * `entradas`: lista de [jugador, posicion_slot, quimica] SOLO de casillas ocupadas.
 */
export function agregarEquipo(entradas) {
  const seis = { PAC: 0, SHO: 0, PAS: 0, DRI: 0, DEF: 0, FIS: 0 };
  const chem = { 3: 0, 2: 0, 1: 0, 0: 0 };
  const porLinea = { POR: [], DEF: [], MED: [], ATA: [] };
  const n = entradas.length;
  if (!n) {
    return {
      seis: Object.fromEntries(Object.keys(seis).map((k) => [k, 0])),
      lineas: Object.fromEntries(Object.keys(porLinea).map((k) => [k, null])),
      chem_dist: chem, n: 0,
    };
  }
  for (const [j, pos, q] of entradas) {
    seis.PAC += j.velocidad;
    seis.SHO += j.tiro;
    seis.PAS += j.pase;
    seis.DRI += j.regate;
    seis.DEF += j.defensa;
    seis.FIS += j.fisico;
    (porLinea[_LINEA_POR_POS[pos] || "MED"]).push(media(j));
    const qc = Math.max(0, Math.min(3, Math.trunc(q)));
    chem[qc] += 1;
  }
  const seisOut = {};
  for (const k of Object.keys(seis)) seisOut[k] = Math.round(seis[k] / n);
  const lineasOut = {};
  for (const k of Object.keys(porLinea)) {
    const v = porLinea[k];
    lineasOut[k] = v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  }
  const chemOut = { "3": chem[3], "2": chem[2], "1": chem[1], "0": chem[0] };
  return { seis: seisOut, lineas: lineasOut, chem_dist: chemOut, n };
}

/** 'Bang for buck': media relativa al precio. 0 si no es negociable. */
export function valorChollo(j) {
  if (!j.precio || j.precio <= 0) return 0.0;
  return media(j) / Math.pow(j.precio, 0.34);
}

/** Mejores 'chollos' del mercado: media alta por poco precio. */
export function chollos(jugadores, n = 20, mediaMin = 0) {
  const elig = jugadores.filter((j) => j.precio && media(j) >= mediaMin);
  elig.sort((a, b) => valorChollo(b) - valorChollo(a));
  return elig.slice(0, n);
}
