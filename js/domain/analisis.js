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
