/**
 * API local: reemplaza el POST /api de ui_web/api.py. Cada metodo del backend
 * Python se porta aqui como funcion JS local (async), operando sobre los
 * jugadores cargados de seed.json en memoria y los modulos de domain/.
 *
 * No hay red ni backend: todo corre client-side. Ver NO_HACER.md para lo que
 * no se porto (fetch en vivo de FUT.GG, chat con IA remota, imagenes reales).
 */
"use strict";

import * as config from "./config.js";
import { jugadorFromDict } from "./models.js";
import * as analisis from "./domain/analisis.js";
import * as quimica from "./domain/quimica.js";
import * as optimizar from "./domain/optimizar.js";
import * as sbc from "./domain/sbc.js";
import * as dcpDom from "./domain/dcp.js";
import { media } from "./domain/scoring.js";
import { compacto, fichaFull, formatoPrecio, coordsFormacion } from "./presenter.js";
import { miClub, plantillas, historial } from "./store.js";
import * as iaLocal from "./domain/iaLocal.js";
import { alternativasSlot } from "./domain/optimizar.js";

// ---------------------------------------------------------------------------
// Estado en memoria (equivalente a Api.__init__ + RepositorioJugadores)
// ---------------------------------------------------------------------------
const state = {
  jugadores: [], // Jugador[]
  porId: new Map(),
  origen: "Seed offline (bundled)",
  fecha: null,
  miClub: new Set(),
  cargado: false,
  dcps: null,        // cache de data/sbc.json (se baja una vez)
  _ligasSet: null,   // memo: nombres exactos de liga (para clasificar requisitos)
  _nacionesSet: null,
};

/** Carga inicial desde www/data/seed.json. Debe llamarse una vez al arrancar
 * la app (ver init() en app.js). */
export async function cargarSeed(url = "data/seed.json") {
  const resp = await fetch(url);
  const datos = await resp.json();
  state.jugadores = datos.map(jugadorFromDict);
  _reindex();
  state.miClub = miClub.cargar();
  state.cargado = true;
  return state.jugadores.length;
}

function _reindex() {
  state.porId = new Map(state.jugadores.map((j) => [j.id, j]));
}

function _anota(comp) {
  comp.mio = state.miClub.has(comp.id);
  return comp;
}

function jugadorPorId(jid) {
  return state.porId.get(jid) || null;
}

// -- estado / catalogos ------------------------------------------------------

export async function estado() {
  return {
    origen: state.origen,
    fecha: state.fecha,
    num: state.jugadores.length,
    posiciones: analisis.posicionesPresentes(state.jugadores),
    playstyles: analisis.resumenPlaystyles(state.jugadores).map(([ps]) => ps),
    ligas: [...new Set(state.jugadores.map((j) => j.liga).filter(Boolean))].sort(),
    naciones: [...new Set(state.jugadores.map((j) => j.nacion).filter(Boolean))].sort(),
    mi_club_n: state.miClub.size,
    formacion_default: config.FORMACION_POR_DEFECTO,
  };
}

export async function mi_club() {
  return [...state.miClub].sort();
}

export async function marcar_mio({ id = null, mio = true } = {}) {
  state.miClub = miClub.marcar(id, !!mio);
  return { ok: true, mio: !!mio, n: state.miClub.size };
}

export async function importar_club({ texto = "", reemplazar = false } = {}) {
  const lineas = (texto || "").split(/[\n,;]+/).map((t) => t.trim()).filter(Boolean);
  if (!lineas.length) return { ok: false, error: "Pega al menos un nombre." };

  const norm = (s) => analisis.sinAcentos(s).replace(/\s+/g, " ");
  const porNombre = new Map();
  for (const j of state.jugadores) {
    const k = norm(j.nombre);
    if (!porNombre.has(k)) porNombre.set(k, []);
    porNombre.get(k).push(j);
  }

  let ids = reemplazar ? new Set() : new Set(state.miClub);
  let marcados = 0;
  const ambiguos = [];
  const aprox = [];
  const noHallados = [];

  for (const linea of lineas.slice(0, 500)) {
    const clave = norm(linea);
    let cands = porNombre.get(clave);
    let aproximado = false;
    if (!cands && clave.length >= 3) {
      cands = [];
      for (const [k, js] of porNombre) if (k.includes(clave)) cands.push(...js);
    }
    if (!cands || !cands.length) {
      if (clave.length >= 4) {
        // Difuso simple: distancia de Levenshtein normalizada (aprox a difflib).
        let mejor = null;
        let mejorScore = 0;
        for (const k of porNombre.keys()) {
          const score = _similitud(clave, k);
          if (score > mejorScore) { mejorScore = score; mejor = k; }
        }
        if (mejor && mejorScore >= 0.82) {
          cands = porNombre.get(mejor);
          aproximado = true;
        }
      }
    }
    if (!cands || !cands.length) {
      noHallados.push(linea);
      continue;
    }
    const elegido = cands.reduce((a, b) => (media(b) > media(a) ? b : a));
    ids.add(elegido.id);
    marcados += 1;
    if (aproximado) {
      aprox.push({ texto: linea, elegido: elegido.nombre, media: Math.round(media(elegido)) });
    } else if (cands.length > 1) {
      ambiguos.push({ texto: linea, elegido: elegido.nombre, media: Math.round(media(elegido)), otras: cands.length - 1 });
    }
  }
  miClub.guardar(ids);
  state.miClub = new Set(ids);
  return {
    ok: true, n: state.miClub.size, marcados,
    ambiguos: ambiguos.slice(0, 15), aproximados: aprox.slice(0, 15),
    no_encontrados: noHallados.slice(0, 25),
  };
}

function _similitud(a, b) {
  // Similitud simple basada en distancia de edicion (Levenshtein), normalizada
  // a [0,1] como el cutoff de difflib.get_close_matches.
  const dist = _levenshtein(a, b);
  const maxLen = Math.max(a.length, b.length) || 1;
  return 1 - dist / maxLen;
}

function _levenshtein(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i - 1] === b[j - 1]
        ? dp[i - 1][j - 1]
        : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
    }
  }
  return dp[m][n];
}

export async function formaciones() {
  const out = [];
  for (const [clave, [nombre, slots, categoria]] of Object.entries(config.FORMACIONES)) {
    const coords = coordsFormacion(slots);
    out.push({
      clave, nombre, categoria,
      destaca: config.DESTACA_FORMACION[clave] || "",
      slots: slots.map(([et, tiers], i) => ({
        i, etiqueta: et, posicion: tiers[0][0], x: coords[i][0], y: coords[i][1],
      })),
    });
  }
  return out;
}

// -- plantel ------------------------------------------------------------------

export async function jugadores(params = {}) {
  const {
    texto = null, posicion = null, media_min = 0, playstyle = null,
    genero = null, precio_max = null, liga = null, nacion = null,
    aceleracion = null, pie_malo_min = 0, filigranas_min = 0, ps_plus = false,
    orden = "media", desc = true, limite = 120,
  } = params;
  let js = analisis.filtrar(state.jugadores, {
    posicion, media_min, playstyle, genero, liga, nacion,
    aceleracion, pie_malo_min, filigranas_min, ps_plus,
  });
  if (precio_max) js = js.filter((j) => j.precio && j.precio <= precio_max);
  // Con texto: ordena por RELEVANCIA (y luego media) ANTES del corte, para que
  // el jugador buscado nunca quede fuera del tope. Sin texto: el orden elegido.
  js = (texto && String(texto).trim())
    ? analisis.buscar(js, texto)
    : analisis.ordenar(js, orden, desc);
  return js.slice(0, limite).map((j) => _anota(compacto(j)));
}

/** Sugerencia "¿quisiste decir…?" cuando una búsqueda no da resultados. */
export async function sugerir_nombre({ texto = "" } = {}) {
  return analisis.sugerirNombre(state.jugadores, texto);
}

export async function chollos({ posicion = null, n = 24 } = {}) {
  let pool = state.jugadores;
  if (posicion) pool = pool.filter((j) => j.posicion === posicion);
  const js = analisis.chollos(pool, Number(n), 82);
  return js.map((j) => _anota(compacto(j)));
}

export async function club() {
  const js = [...state.miClub].map((i) => state.porId.get(i)).filter(Boolean);
  js.sort((a, b) => media(b) - media(a));
  const valor = js.filter((j) => j.precio).reduce((a, j) => a + j.precio, 0);
  return { jugadores: js.map((j) => _anota(compacto(j))), valor, valor_txt: formatoPrecio(valor), n: js.length };
}

export async function registrar_valor({ coste = 0, media: m = 0, rating = 0 } = {}) {
  let hist;
  try {
    hist = historial.registrar(coste, m, rating);
  } catch {
    hist = historial.leer();
  }
  return { n: hist.length };
}

export async function evolucion() {
  return historial.leer();
}

export async function ficha({ id = null } = {}) {
  const j = state.porId.get(id);
  return j ? fichaFull(j) : null;
}

// -- alineacion / quimica ------------------------------------------------------

function _resolverClub(nombre) {
  const n = analisis.sinAcentos(nombre);
  if (!n) return null;
  const clubes = new Set(state.jugadores.map((j) => j.club).filter(Boolean));
  const cand = [...clubes].filter((c) => analisis.sinAcentos(c).includes(n));
  if (!cand.length) return null;
  return cand.reduce((a, b) => (b.length < a.length ? b : a));
}

export async function armar(params = {}) {
  const {
    formacion = null, genero = null, fijados = null, excluidos = null,
    objetivo = "equilibrado", presupuesto = null, solo_negociables = false,
    solo_mi_club = false, liga = null, nacion = null, club: clubFiltro = null,
  } = params;
  const clave = formacion || config.FORMACION_POR_DEFECTO;
  const [, slots] = config.FORMACIONES[clave];
  let pool = state.jugadores;
  let presu = presupuesto;
  let soloNeg = solo_negociables;
  if (genero === "M" || genero === "F") pool = pool.filter((j) => j.genero === genero);
  if (solo_mi_club) {
    presu = null;
    soloNeg = false;
    pool = pool.filter((j) => state.miClub.has(j.id));
  }
  if (clubFiltro) {
    const objetivoClub = _resolverClub(clubFiltro);
    pool = objetivoClub ? pool.filter((j) => j.club === objetivoClub) : [];
  }
  if (liga) pool = pool.filter((j) => j.liga === liga);
  if (nacion) pool = pool.filter((j) => j.nacion === nacion);
  if (soloNeg && !presu) pool = pool.filter((j) => j.precio);

  const fij = {};
  for (const [k, v] of Object.entries(fijados || {})) fij[Number(k)] = v;
  const exc = new Set(excluidos || []);

  let dentro = null;
  let alin;
  if (presu) {
    const [a, , d] = optimizar.armarPorPresupuesto(pool, slots, Number(presu), objetivo, fij, exc);
    alin = a; dentro = d;
  } else {
    alin = optimizar.armarConQuimica(pool, slots, objetivo, fij, exc);
  }
  const asignacion = {};
  alin.forEach((a, i) => { asignacion[String(i)] = a.jugador ? a.jugador.id : null; });
  const ev = await evaluar({ formacion: clave, asignacion });
  ev.dentro_presupuesto = dentro;
  ev.presupuesto = presu ? Number(presu) : null;
  return ev;
}

export async function sugerir_formacion(params = {}) {
  const { genero = null, objetivo = "equilibrado", presupuesto = null,
    solo_negociables = false, solo_mi_club = false, excluidos = null } = params;
  const ranking = [];
  for (const clave of Object.keys(config.FORMACIONES)) {
    const ev = await armar({
      formacion: clave, genero, objetivo, presupuesto,
      solo_negociables, solo_mi_club, excluidos,
    });
    ranking.push({
      formacion: clave, nombre: config.FORMACIONES[clave][0],
      quimica: ev.quimica_total, rating: ev.rating_equipo,
      media: ev.media_equipo, ocupados: ev.ocupados,
    });
  }
  ranking.sort((a, b) => {
    if (b.ocupados !== a.ocupados) return b.ocupados - a.ocupados;
    if (b.quimica !== a.quimica) return b.quimica - a.quimica;
    if (b.rating !== a.rating) return b.rating - a.rating;
    return b.media - a.media;
  });
  return { ranking, mejor: ranking.length ? ranking[0].formacion : null };
}

export async function resolver_sbc(params = {}) {
  const { formacion = null, requisitos = null, genero = null, solo_mi_club = false } = params;
  const clave = formacion || config.FORMACION_POR_DEFECTO;
  const [, slots] = config.FORMACIONES[clave];
  let pool = state.jugadores;
  if (genero === "M" || genero === "F") pool = pool.filter((j) => j.genero === genero);
  if (solo_mi_club) pool = pool.filter((j) => state.miClub.has(j.id));
  const [asign, estado2] = sbc.resolverSbc(pool, slots, requisitos || {}, 8, !!solo_mi_club);
  if (asign === null) {
    return {
      error: "No hay suficientes jugadores en el pool para llenar el 11."
        + (solo_mi_club ? " Marca más cartas como tuyas con la ★." : ""),
    };
  }
  const asignacion = {};
  asign.forEach((j, i) => { asignacion[String(i)] = j.id; });
  const ev = await evaluar({ formacion: clave, asignacion });
  ev.sbc = estado2;
  return ev;
}

// -- Ayudante de DCP (Desafios de Creacion de Plantillas = SBC) ---------------
// Lee data/sbc.json (los 51 desafios activos de FUT.GG) y, para los retos cuyos
// requisitos sabemos traducir (media/quimica/liga/nacion minimas, 11 jugadores),
// resuelve el 11 mas barato PREFIRIENDO tus cartas de "Mi club" (coste 0). Los
// retos que piden cartas especiales (TOTW/TOTS, calidades exactas, plantillas de
// menos de 11...) se muestran con su costo de mercado y una nota, sin resolver.

function _ligasNacionesSets() {
  if (!state._ligasSet) {
    state._ligasSet = new Set(state.jugadores.map((j) => j.liga).filter(Boolean));
    state._nacionesSet = new Set(state.jugadores.map((j) => j.nacion).filter(Boolean));
  }
  return [state._ligasSet, state._nacionesSet];
}

/** Baja (una vez) y cachea el catalogo de DCP. Devuelve el array crudo de sbc.json. */
export async function dcps() {
  if (state.dcps) return state.dcps;
  const resp = await fetch("data/sbc.json");
  if (!resp.ok) throw new Error("No se pudo cargar data/sbc.json");
  const datos = await resp.json();
  state.dcps = Array.isArray(datos) ? datos : [];
  return state.dcps;
}

function _dcpPorId(id) {
  return (state.dcps || []).find((d) => String(d.id) === String(id)) || null;
}

/** Devuelve un DCP con cada reto ya parseado (resolvable/motivo/req) para pintarlo. */
export async function dcp({ id = null } = {}) {
  await dcps();
  const d = _dcpPorId(id);
  if (!d) return { error: "DCP no encontrado." };
  const [ligas, naciones] = _ligasNacionesSets();
  const retos = (d.retos || []).map((r) => {
    const p = dcpDom.parsearReto(r, ligas, naciones);
    return { nombre: r.nombre, requisitos: r.requisitos || [], costo_mas_barato: r.costo_mas_barato || 0,
      resolvable: p.resolvable, motivo: p.motivo };
  });
  return { ...d, retos_parseados: retos };
}

/**
 * Resuelve un DCP "con tus cartas": para cada reto resolvable, arma el 11 mas
 * barato PREFIRIENDO tus cartas (coste 0) y calcula el ahorro real. Solo se
 * declara ahorro cuando de verdad se colocan cartas tuyas en el 11, y nunca por
 * encima del costo de mercado del reto (se ancla al precio de FUT.GG).
 */
export async function dcp_calcular({ id = null } = {}) {
  await dcps();
  const d = _dcpPorId(id);
  if (!d) return { error: "DCP no encontrado." };
  const [ligas, naciones] = _ligasNacionesSets();

  // Pool: tus cartas a coste 0 (incluidas no negociables) + el resto SOLO si es comprable.
  const owned = [];
  const comprables = [];
  for (const j of state.jugadores) {
    if (state.miClub.has(j.id)) owned.push({ ...j, precio: 0, _mio: true });
    else if (j.precio) comprables.push(j);
  }
  const pool = owned.concat(comprables);
  const [, slots] = config.FORMACIONES[config.FORMACION_POR_DEFECTO];

  let mercadoTotal = 0, conClubTotal = 0, ahorroTotal = 0, usadosTotal = 0;
  let nResolubles = 0, nResueltos = 0;
  const retos = [];

  for (const r of d.retos || []) {
    const mercadoReto = r.costo_mas_barato || 0;
    const p = dcpDom.parsearReto(r, ligas, naciones);
    const base = { nombre: r.nombre, requisitos: r.requisitos || [], mercado: mercadoReto };

    if (!p.resolvable) {
      retos.push({ ...base, resolvable: false, motivo: p.motivo, con_club: mercadoReto, ahorro: 0, usados: 0 });
      mercadoTotal += mercadoReto; conClubTotal += mercadoReto;
      continue;
    }
    nResolubles++;

    const [asign, est] = sbc.resolverSbc(pool, slots, p.req, 8, true);
    if (!asign) {
      // Sin 11 posible (pool insuficiente): tratamos el reto como puro mercado.
      retos.push({ ...base, resolvable: true, resuelto: false, motivo: "no hay 11 posible con tus cartas",
        con_club: mercadoReto, ahorro: 0, usados: 0 });
      mercadoTotal += mercadoReto; conClubTotal += mercadoReto;
      continue;
    }
    nResueltos++;
    const usados = asign.filter((j) => j && j._mio).length;
    const comprar = est.coste || 0; // precio real de las cartas NO tuyas del 11
    let conClub, ahorro;
    if (usados > 0) {
      conClub = mercadoReto ? Math.min(mercadoReto, comprar) : comprar;
      ahorro = Math.max(0, mercadoReto - conClub);
    } else {
      conClub = mercadoReto; ahorro = 0; // sin cartas tuyas colocadas: sin ahorro
    }
    mercadoTotal += mercadoReto; conClubTotal += conClub; ahorroTotal += ahorro; usadosTotal += usados;
    retos.push({ ...base, resolvable: true, resuelto: true, cumple: est.cumple, usados,
      con_club: conClub, ahorro, rating: est.rating, quimica: est.quimica });
  }

  return {
    id: d.id, nombre: d.nombre,
    costo_mercado: d.costo != null ? d.costo : mercadoTotal,
    mercado_retos: mercadoTotal,
    con_club: conClubTotal,
    ahorro: ahorroTotal,
    usados: usadosTotal,
    n_retos: (d.retos || []).length,
    n_resolubles: nResolubles,
    n_resueltos: nResueltos,
    mi_club_n: state.miClub.size,
    retos,
  };
}

export async function alternativas(params = {}) {
  const { formacion = null, asignacion = null, slot = null, genero = null,
    solo_mi_club = false, solo_negociables = false } = params;
  const clave = formacion || config.FORMACION_POR_DEFECTO;
  const [, slots] = config.FORMACIONES[clave];
  const i = Number(slot);
  const usados = new Set(Object.values(asignacion || {}).filter(Boolean));
  let pool = state.jugadores;
  if (genero === "M" || genero === "F") pool = pool.filter((j) => j.genero === genero);
  if (solo_mi_club) pool = pool.filter((j) => state.miClub.has(j.id));
  if (solo_negociables) pool = pool.filter((j) => j.precio);
  const alts = optimizar.alternativasSlot(pool, slots, i, usados, 6);
  return { slot: i, etiqueta: slots[i][0], posicion: slots[i][1][0][0], jugadores: alts.map(compacto) };
}

export async function optimizar_posiciones(params = {}) {
  const { formacion = null, asignacion = null } = params;
  const clave = formacion || config.FORMACION_POR_DEFECTO;
  const [, slots] = config.FORMACIONES[clave];
  const asign = slots.map((_s, i) => {
    const jid = (asignacion || {})[String(i)];
    return jid ? jugadorPorId(jid) : null;
  });
  const nueva = optimizar.reordenarQuimica(asign, slots);
  const nuevaAsig = {};
  nueva.forEach((j, i) => { nuevaAsig[String(i)] = j ? j.id : null; });
  return evaluar({ formacion: clave, asignacion: nuevaAsig });
}

export async function evaluar(params = {}) {
  const { formacion = null, asignacion = null } = params;
  const clave = config.FORMACIONES[formacion] ? formacion : config.FORMACION_POR_DEFECTO;
  const [nombre, slots] = config.FORMACIONES[clave];
  const asig = (asignacion && typeof asignacion === "object") ? asignacion : {};
  const pares = slots.map(([, tiers], i) => {
    const jid = asig[String(i)];
    const j = jid ? jugadorPorId(jid) : null;
    return [j, tiers[0][0]];
  });
  const [detalle, tallies] = quimica.desglose(pares);

  const slotsOut = [];
  const medias = [];
  let coste = 0;
  let conPrecio = 0;
  const entradasEquipo = [];
  slots.forEach(([etiqueta, tiers], i) => {
    const [j, pos] = pares[i];
    const ent = {
      i, etiqueta, posicion: pos,
      quimica: detalle[i].quimica, motivos: detalle[i].motivos,
      jugador: null, fuera_de_posicion: false,
    };
    if (j !== null) {
      const comp = _anota(compacto(j));
      comp.stats = { PAC: j.velocidad, SHO: j.tiro, PAS: j.pase, DRI: j.regate, DEF: j.defensa, FIS: j.fisico };
      ent.jugador = comp;
      ent.fuera_de_posicion = !quimica.enPosicion(j, pos);
      medias.push(media(j));
      entradasEquipo.push([j, pos, detalle[i].quimica]);
      if (j.precio) { coste += j.precio; conPrecio += 1; }
    }
    slotsOut.push(ent);
  });

  const ocupados = medias.length;
  return {
    formacion: clave, nombre, slots: slotsOut,
    quimica_total: Math.min(33, detalle.reduce((a, d) => a + d.quimica, 0)), quimica_max: 33,
    quimica_tallies: tallies,
    coste_total: coste, coste_txt: formatoPrecio(coste),
    con_precio: conPrecio,
    sin_precio: ocupados - conPrecio,
    media_equipo: medias.length ? Math.round(medias.reduce((a, b) => a + b, 0) / medias.length) : 0,
    rating_equipo: sbc.ratingEquipo(medias.map((m) => Math.round(m))),
    equipo_stats: analisis.agregarEquipo(entradasEquipo),
    ocupados,
  };
}

// -- plantillas ------------------------------------------------------------------

export async function guardar_plantilla({ nombre = null, formacion = null, asignacion = null, genero = null } = {}) {
  plantillas.guardar(nombre || "Sin nombre", { formacion, asignacion: asignacion || {}, genero });
  return { ok: true, plantillas: plantillas.listar() };
}

export async function listar_plantillas() {
  return plantillas.listar();
}

export async function cargar_plantilla({ nombre = null } = {}) {
  const p = plantillas.cargar(nombre);
  if (!p) return null;
  const ev = await evaluar({ formacion: p.formacion, asignacion: p.asignacion });
  ev.genero = p.genero;
  return ev;
}

export async function borrar_plantilla({ nombre = null } = {}) {
  plantillas.borrar(nombre);
  return { ok: true, plantillas: plantillas.listar() };
}

// -- DT local (sin IA remota): interpreta con reglas y ejecuta las MISMAS
//    herramientas (subconjunto) que el backend original. --------------------

// Indice de nombres sobre los ~19.000 jugadores (perezoso, una sola vez): nombres
// completos normalizados + tokens sueltos. Sirve para validar rapido si un texto
// libre ('Yamal', 'con Messi') es un jugador REAL, sin escanear el catalogo entero.
let _idxNombres = null;
function _indiceNombres() {
  if (_idxNombres) return _idxNombres;
  const full = new Set();
  const tokens = new Set();
  for (const j of state.jugadores) {
    const n = analisis.sinAcentos(j.nombre);
    full.add(n);
    for (const w of n.split(/\s+/)) if (w.length >= 3) tokens.add(w);
  }
  _idxNombres = { full, tokens };
  return _idxNombres;
}

/** ¿El texto libre parece un jugador real del catalogo? (nombre completo, apodo
 * conocido, o TODAS sus palabras son tokens de algun nombre). Rapido y sin fuzzy. */
function _esNombreJugador(nombre) {
  const q = analisis.sinAcentos(nombre || "").replace(/\s+/g, " ").trim();
  if (q.length < 3) return false;
  const { full, tokens } = _indiceNombres();
  if (full.has(q) || analisis.ALIAS_JUGADOR[q]) return true;
  const qt = q.split(" ").filter((w) => w.length >= 3);
  return qt.length > 0 && qt.every((tk) => tokens.has(tk));
}

/** Un nombre libre -> el Jugador que mejor casa. Homonimos: gana el de mas media.
 * Si no hay coincidencia directa (apodos/prefijos), tolera typos con Levenshtein. */
function _resolverJugador(nombre) {
  const q = (nombre || "").trim();
  if (!q) return null;
  const cands = state.jugadores.filter((j) => analisis.coincideNombre(q, j.nombre));
  if (cands.length) return cands.reduce((a, b) => (media(b) > media(a) ? b : a));
  // Sin coincidencia directa: tolerar typos ('mbape' -> Mbappé, 'benzemah' -> Benzema).
  const qn = analisis.sinAcentos(q).replace(/\s+/g, " ").trim();
  if (qn.length < 4) return null;
  const qtok = qn.split(" ").filter((w) => w.length >= 4);
  const objetivos = qtok.length ? qtok : [qn];
  let mejor = null;
  let mejorScore = 0;
  for (const j of state.jugadores) {
    const nn = analisis.sinAcentos(j.nombre);
    let sc = qn.includes(" ") ? _similitud(qn, nn) : 0;
    for (const w of nn.split(/\s+/)) {
      if (w.length < 4) continue;
      for (const qt of objetivos) {
        const s = _similitud(qt, w);
        if (s > sc) sc = s;
      }
    }
    if (sc > mejorScore || (sc === mejorScore && mejor && media(j) > media(mejor))) {
      mejorScore = sc;
      mejor = j;
    }
  }
  return mejorScore >= 0.8 ? mejor : null;
}

/** Nombres -> ids (para 'excluye a X'), sin repetir. */
function _idsPorNombre(nombres) {
  const ids = [];
  for (const nm of nombres || []) {
    const j = _resolverJugador(nm);
    if (j && !ids.includes(j.id)) ids.push(j.id);
  }
  return ids;
}

/** Nombres a mantener -> {casilla: id}, cada uno en su mejor casilla libre. */
function _fijadosPorNombre(clave, nombres) {
  const [, slots] = config.FORMACIONES[clave];
  const fij = {};
  for (const nm of nombres || []) {
    const j = _resolverJugador(nm);
    if (!j || Object.values(fij).includes(j.id)) continue;
    let idx = slots.findIndex((s, i) => !(i in fij) && quimica.enPosicion(j, s[1][0][0]));
    if (idx < 0) idx = slots.findIndex((_s, i) => !(i in fij));
    if (idx >= 0) fij[idx] = j.id;
  }
  return fij;
}

/** Resuelve una 'casilla' (etiqueta 'DFC', indice '0-10' o 'peor') a un indice. */
function _resolverCasilla(clave, valor, asignacion) {
  const [, slots] = config.FORMACIONES[clave];
  const v = String(valor == null ? "" : valor).trim();
  const low = v.toLowerCase();
  if (["peor", "el peor", "peor jugador", "el mas flojo"].includes(low)) {
    const ocup = slots
      .map((_s, i) => [i, jugadorPorId(asignacion[String(i)])])
      .filter(([, j]) => j);
    if (!ocup.length) return null;
    return ocup.reduce((a, b) => (media(b[1]) < media(a[1]) ? b : a))[0];
  }
  if (/^\d+$/.test(v)) {
    const i = parseInt(v, 10);
    return i >= 0 && i < slots.length ? i : null;
  }
  const idxs = [];
  slots.forEach(([et], i) => { if (et.toUpperCase() === v.toUpperCase()) idxs.push(i); });
  if (!idxs.length) return null;
  const libres = idxs.filter((i) => !asignacion[String(i)]);
  return (libres.length ? libres : idxs)[0];
}

function _poolCtx(ctx, genOverride = null) {
  const gen = (genOverride === "M" || genOverride === "F") ? genOverride
    : ((ctx.genero === "M" || ctx.genero === "F") ? ctx.genero : null);
  let pool = state.jugadores;
  if (gen) pool = pool.filter((j) => j.genero === gen);
  if (ctx.solo_mi_club) pool = pool.filter((j) => state.miClub.has(j.id));
  if (ctx.solo_negociables) pool = pool.filter((j) => j.precio);
  return pool;
}

async function _textoEquipo(ctx) {
  const ev = await evaluar({ formacion: ctx.formacion, asignacion: ctx.asignacion });
  const L = [`Formación ${ev.nombre} · química ${ev.quimica_total}/33 · media ${ev.media_equipo} · coste ${ev.coste_txt} (${ev.con_precio}/${ev.ocupados} con precio)`];
  for (const s of ev.slots) {
    const j = s.jugador;
    if (j) {
      const extra = s.fuera_de_posicion ? " [fuera de posición]" : "";
      L.push(`  ${s.etiqueta}: ${j.nombre} (${j.posicion}, media ${j.media}, quím ${s.quimica}, ${j.liga || "?"}/${j.nacion || "?"})${extra}`);
    } else {
      L.push(`  ${s.etiqueta}: (vacío)`);
    }
  }
  return L.join("\n");
}

async function _diagnostico(ctx) {
  const ev = await evaluar({ formacion: ctx.formacion, asignacion: ctx.asignacion });
  const probs = [];
  if (ev.quimica_total < 33) probs.push(`Química ${ev.quimica_total}/33 (no está al máximo).`);
  const vacios = ev.slots.filter((s) => !s.jugador).map((s) => s.etiqueta);
  if (vacios.length) probs.push("Casillas vacías: " + vacios.join(", ") + ".");
  const fuera = ev.slots.filter((s) => s.jugador && s.fuera_de_posicion).map((s) => `${s.etiqueta} (${s.jugador.nombre})`);
  if (fuera.length) probs.push("Fuera de posición (química 0): " + fuera.join(", ") + ".");
  const bajas = ev.slots.filter((s) => s.jugador && !s.fuera_de_posicion && s.quimica < 3).map((s) => s.etiqueta);
  if (bajas.length) probs.push("Química individual floja (<3): " + bajas.join(", ") + ".");
  const ocup = ev.slots.filter((s) => s.jugador);
  const flojas = ocup.slice().sort((a, b) => a.jugador.media - b.jugador.media).slice(0, 3);
  const out = [`🩺 Le eché un ojo a tu 11 (${_emojiQuim(ev.quimica_total)} química ${ev.quimica_total}/33, ⭐ media ${ev.media_equipo}):`];
  out.push(...(probs.length ? probs.map((p) => "• " + p) : ["• ¡Todo bien! No veo problemas de química 🎉"]));
  if (flojas.length) {
    out.push("Los que menos media tienen (por si quieres mejorarlos): " + flojas.map((s) => `${s.etiqueta} ${s.jugador.nombre} (${s.jugador.media})`).join(", "));
    out.push("Dime «mejora el " + flojas[0].etiqueta + "» y te lo cambio por uno mejor 😉");
  }
  return out.join("\n");
}

/** Subconjunto de herramientas del DT (armar, resolver_sbc, cambiar_formacion,
 * sugerir_mejoras, explicar_quimica, configurar_pool, guardar/listar/cargar
 * plantilla). No incluye poner_jugador/quitar_jugador/comparar_jugadores/
 * justificar_casilla/subir_media/marcar_mi_club/buscar_jugadores por nombre
 * libre (ver NO_HACER.md): el chat local cubre el caso principal (armar
 * equipos con filtros) sin el parser completo de edicion fina. */
async function _ejecutarTool(ctx, nombre, inp) {
  const clave = ctx.formacion;
  const [, slots] = config.FORMACIONES[clave];

  if (nombre === "armar") {
    if (inp.solo_mi_club) ctx.solo_mi_club = true;
    if (inp.solo_negociables) ctx.solo_negociables = true;
    let pool = _poolCtx(ctx);
    const obj = inp.objetivo || "equilibrado";
    const pres = inp.presupuesto;
    if (inp.liga) pool = pool.filter((j) => j.liga === inp.liga);
    if (inp.nacion) pool = pool.filter((j) => j.nacion === inp.nacion);
    if (inp.club) {
      const clubR = _resolverClub(inp.club);
      pool = clubR ? pool.filter((j) => j.club === clubR) : [];
    }
    if ((inp.solo_negociables || ctx.solo_negociables) && !pres) pool = pool.filter((j) => j.precio);
    // Nombres a mantener ('alrededor de X') / excluir ('excluye a X').
    const fij = _fijadosPorNombre(clave, inp.mantener);
    const exc = new Set(_idsPorNombre(inp.excluir));
    // Los jugadores a mantener DEBEN estar en el pool (aunque un filtro los excluyera).
    const poolIds = new Set(pool.map((j) => j.id));
    for (const pid of Object.values(fij)) {
      const jp = jugadorPorId(pid);
      if (jp && !poolIds.has(pid)) pool = pool.concat([jp]);
    }
    let alin;
    if (pres) {
      [alin] = optimizar.armarPorPresupuesto(pool, slots, Number(pres), obj, fij, exc);
    } else {
      alin = optimizar.armarConQuimica(pool, slots, obj, fij, exc);
    }
    ctx.asignacion = {};
    alin.forEach((a, i) => { ctx.asignacion[String(i)] = a.jugador ? a.jugador.id : null; });
    return "Equipo armado.\n" + (await _textoEquipo(ctx));
  }

  if (nombre === "buscar_jugadores") {
    let js = analisis.filtrar(_poolCtx(ctx, inp.genero), {
      texto: inp.texto || null, posicion: inp.posicion || null,
      media_min: Number(inp.media_min || 0), playstyle: inp.playstyle || null,
    });
    if (inp.precio_max) js = js.filter((j) => j.precio && j.precio <= Number(inp.precio_max));
    js = analisis.ordenar(js, "media", true).slice(0, Number(inp.limite || 10));
    if (!js.length) return "No encontré jugadores con eso 🤔. Prueba con otra posición o baja la media.";
    return "🔎 Te encontré estos:\n" + js.map((j) =>
      `• ${j.nombre} — ${j.posicion}, ⭐${Math.round(media(j))}, 💰 ${formatoPrecio(j.precio)}, ${j.liga || "?"}/${j.nacion || "?"}`).join("\n");
  }

  if (nombre === "poner_jugador") {
    const j = _resolverJugador(inp.jugador);
    if (!j) return `No encontré a ningún jugador que se llame como '${inp.jugador}' 🤔.`;
    const idx = _resolverCasilla(clave, inp.casilla, ctx.asignacion);
    if (idx === null) return `La casilla '${inp.casilla}' no vale para ${clave}.`;
    for (const [k, v] of Object.entries(ctx.asignacion)) if (v === j.id) ctx.asignacion[k] = null;
    ctx.asignacion[String(idx)] = j.id;
    return `Coloqué a ${j.nombre} en ${slots[idx][0]}.\n` + (await _textoEquipo(ctx));
  }

  if (nombre === "quitar_jugador") {
    const idx = _resolverCasilla(clave, inp.casilla, ctx.asignacion);
    if (idx === null) return "Esa casilla no vale.";
    ctx.asignacion[String(idx)] = null;
    return `Quité el jugador de ${slots[idx][0]}.\n` + (await _textoEquipo(ctx));
  }

  if (nombre === "vaciar_equipo") {
    ctx.asignacion = {};
    return "Listo, vacié el equipo 🧹. La cancha quedó libre para empezar de cero.";
  }

  if (nombre === "marcar_mia") {
    const j = _resolverJugador(inp.jugador);
    if (!j) return `No encontré a ningún jugador que se llame como '${inp.jugador}' 🤔.`;
    state.miClub = miClub.marcar(j.id, true);
    return `⭐ Marqué a ${j.nombre} como tuya (Mi club). Ya tienes ${state.miClub.size} carta${state.miClub.size === 1 ? "" : "s"}.`;
  }

  if (nombre === "ver_ficha") {
    const j = _resolverJugador(inp.jugador);
    if (!j) return `No encontré a ningún jugador que se llame como '${inp.jugador}' 🤔.`;
    return `🎽 ${j.nombre} — ${j.posicion} · ⭐ ${Math.round(media(j))} · 💰 ${formatoPrecio(j.precio)} · ${j.liga || "?"}/${j.nacion || "?"}\n`
      + `⚡${j.velocidad} 🎯${j.tiro} 🅿️${j.pase} 🤹${j.regate} 🛡️${j.defensa} 💪${j.fisico}`;
  }

  if (nombre === "subir_media") {
    const _rating = (asig) => sbc.ratingEquipo(
      Object.values(asig).filter((v) => v && jugadorPorId(v)).map((v) => Math.round(media(jugadorPorId(v)))));
    const base = _rating(ctx.asignacion);
    const objetivo = Number(inp.objetivo_media || 0) || (base + 1);
    const pool = _poolCtx(ctx);
    const aplicados = [];
    for (let paso = 0; paso < 6; paso++) {
      const actualRating = _rating(ctx.asignacion);
      if (actualRating >= objetivo) break;
      const usados = new Set(Object.values(ctx.asignacion).filter(Boolean));
      let mejor = null; // [extra, idx, alt, nuevoRating]
      slots.forEach((_s, i) => {
        const act = jugadorPorId(ctx.asignacion[String(i)]);
        const costeAct = act && act.precio ? act.precio : 0;
        for (const alt of alternativasSlot(pool, slots, i, usados, 10)) {
          if (!alt.precio) continue; // solo mejoras COMPRABLES
          if (act && Math.round(media(alt)) <= Math.round(media(act))) continue;
          const nueva = { ...ctx.asignacion, [String(i)]: alt.id };
          const nr = _rating(nueva);
          if (nr <= actualRating) continue;
          const extra = Math.max(0, (alt.precio || 0) - costeAct);
          if (mejor === null || extra < mejor[0]) mejor = [extra, i, alt, nr];
        }
      });
      if (mejor === null) break;
      const [extra, idx, alt] = mejor;
      ctx.asignacion[String(idx)] = alt.id;
      aplicados.push(`${alt.nombre} en ${slots[idx][0]} (+${formatoPrecio(extra)})`);
    }
    const fin = _rating(ctx.asignacion);
    if (!aplicados.length) return `No encontré una subida asequible; la valoración se queda en ${base}.`;
    return `Subí la valoración de ${base} a ${fin} con: ${aplicados.join("; ")}.\n` + (await _textoEquipo(ctx));
  }

  if (nombre === "justificar_casilla") {
    const idx = _resolverCasilla(clave, inp.casilla, ctx.asignacion);
    if (idx === null) return `La casilla '${inp.casilla}' no vale para ${clave}.`;
    const ev = await evaluar({ formacion: clave, asignacion: ctx.asignacion });
    const s = ev.slots[idx];
    const j = jugadorPorId(ctx.asignacion[String(idx)]);
    if (!j) return `${slots[idx][0]} está vacía.`;
    const out = [`⭐ ${slots[idx][0]}: **${j.nombre}** — media ${Math.round(media(j))}, química ${s.quimica}/3, ${j.liga || "?"}/${j.nacion || "?"}.`];
    const det = (s.motivos || []).filter((m) => ["club", "liga", "nacion"].includes(m.tipo))
      .map((m) => `${m.nombre} ×${m.cuenta} +${m.pts}`).join(" · ");
    if (det) out.push("💚 Química: " + det);
    const usados = new Set(Object.values(ctx.asignacion).filter(Boolean));
    usados.delete(j.id);
    const alts = alternativasSlot(_poolCtx(ctx), slots, idx, usados, 3);
    if (alts.length) {
      out.push("🔁 Otras opciones: " + alts.map((a) => `${a.nombre} (${Math.round(media(a))}, ${formatoPrecio(a.precio)})`).join(", "));
    }
    return out.join("\n");
  }

  if (nombre === "comparar_jugadores") {
    const fichas = [];
    for (const nm of inp.jugadores || []) {
      const j = _resolverJugador(nm);
      if (j) fichas.push(fichaFull(j));
    }
    if (!fichas.length) return "No encontré a esos jugadores 🤔. Prueba escribiendo el nombre completo.";
    const L = ["⚖️ Comparación:"];
    for (const f of fichas) {
      const s = f.stats;
      L.push(`\n🎽 **${f.nombre}** (${f.posicion}) — ⭐ ${f.media} · ${f.liga || "?"}/${f.nacion || "?"} · 💰 ${f.precio_txt}`);
      L.push(`   ⚡${s.PAC} 🎯${s.SHO} 🅿️${s.PAS} 🤹${s.DRI} 🛡️${s.DEF} 💪${s.FIS}`);
    }
    const gan = fichas.reduce((a, b) => (b.media > a.media ? b : a));
    if (fichas.length > 1) L.push(`\n👉 El de mejor media es **${gan.nombre}** (${gan.media}).`);
    return L.join("\n");
  }

  if (nombre === "alternativas_casilla") {
    const idx = _resolverCasilla(clave, inp.casilla, ctx.asignacion);
    if (idx === null) return `La casilla '${inp.casilla}' no vale para ${clave}.`;
    const usados = new Set(Object.values(ctx.asignacion).filter(Boolean));
    const alts = alternativasSlot(_poolCtx(ctx), slots, idx, usados, 6);
    if (!alts.length) return "No hay alternativas disponibles.";
    return `🔁 Mejores opciones para ${slots[idx][0]}:\n` + alts.map((j) =>
      `• ${j.nombre} — ⭐${Math.round(media(j))}, 💰 ${formatoPrecio(j.precio)}, ${j.liga || "?"}/${j.nacion || "?"}`).join("\n");
  }

  if (nombre === "sustituir_mejor") {
    const idx = _resolverCasilla(clave, inp.casilla, ctx.asignacion);
    if (idx === null) return `La casilla '${inp.casilla}' no vale para ${clave}.`;
    const usados = new Set(Object.values(ctx.asignacion).filter(Boolean)); // incluye al actual
    const alts = alternativasSlot(_poolCtx(ctx), slots, idx, usados, 1);
    if (!alts.length) return "No encontré una alternativa disponible para esa casilla.";
    const actual = jugadorPorId(ctx.asignacion[String(idx)]);
    if (actual && media(alts[0]) <= media(actual)) {
      return `Ya tienes al mejor disponible en ${slots[idx][0]}: ${actual.nombre} (media ${Math.round(media(actual))}).`;
    }
    ctx.asignacion[String(idx)] = alts[0].id;
    return `Cambié ${slots[idx][0]} por ${alts[0].nombre} (media ${Math.round(media(alts[0]))}).\n` + (await _textoEquipo(ctx));
  }

  if (nombre === "resolver_sbc") {
    const req = {};
    if (inp.min_media) req.min_rating = Number(inp.min_media);
    if (inp.min_quimica) req.min_quimica = Number(inp.min_quimica);
    if (inp.liga && inp.liga_min) req.liga = { nombre: inp.liga, min: Number(inp.liga_min) };
    if (inp.nacion && inp.nacion_min) req.nacion = { nombre: inp.nacion, min: Number(inp.nacion_min) };
    const [asign, estadoSbc] = sbc.resolverSbc(_poolCtx(ctx), slots, req);
    if (asign === null) return "No hay suficientes jugadores negociables para ese SBC.";
    ctx.asignacion = {};
    asign.forEach((j, i) => { ctx.asignacion[String(i)] = j.id; });
    const cumple = estadoSbc.cumple ? "cumple todos los requisitos" : "NO cumple todos los requisitos";
    return `SBC resuelto (${cumple}).\n` + (await _textoEquipo(ctx));
  }

  if (nombre === "cambiar_formacion") {
    const f = inp.formacion;
    if (!config.FORMACIONES[f]) return "Formaciones válidas: " + Object.keys(config.FORMACIONES).join(", ");
    ctx.formacion = f;
    return `Formación cambiada a ${f}.\n` + (await _textoEquipo(ctx));
  }

  if (nombre === "sugerir_mejoras") {
    return _diagnostico(ctx);
  }

  if (nombre === "explicar_quimica") {
    const ev = await evaluar({ formacion: ctx.formacion, asignacion: ctx.asignacion });
    const L = [`💚 Tu química es ${ev.quimica_total}/33 (⭐ media ${ev.media_equipo}). Cuantos más jugadores compartan club, liga o país, ¡mejor se llevan! Aquí el desglose:`];
    for (const s of ev.slots) {
      const j = s.jugador;
      if (!j) continue;
      const det = (s.motivos || []).map((m) => {
        if (m.tipo === "icono") return "Icono +3 (comodín de liga)";
        if (m.tipo === "heroe") return "Héroe +3";
        if (m.tipo === "club" || m.tipo === "liga" || m.tipo === "nacion") return `${m.nombre} ×${m.cuenta} +${m.pts}`;
        return "fuera de posición → 0";
      }).join(" · ");
      L.push(`  ${s.etiqueta} ${j.nombre}: ${s.quimica}/3 (${det})`);
    }
    const t = ev.quimica_tallies || {};
    const top = (arr) => (arr && arr.length ? arr.slice(0, 4).map((x) => `${x.nombre} ×${x.cuenta}(+${x.pts})`).join(", ") : "—");
    L.push("Ligas: " + top(t.liga));
    L.push("Naciones: " + top(t.nacion));
    return L.join("\n");
  }

  if (nombre === "configurar_pool") {
    if (inp.genero !== undefined) ctx.genero = (inp.genero === "M" || inp.genero === "F") ? inp.genero : "mixto";
    if (inp.solo_negociables !== undefined) ctx.solo_negociables = !!inp.solo_negociables;
    if (inp.solo_mi_club !== undefined) ctx.solo_mi_club = !!inp.solo_mi_club;
    const etqs = [{ M: "solo masculino", F: "solo femenino" }[ctx.genero] || "mixto"];
    if (ctx.solo_negociables) etqs.push("solo negociables");
    if (ctx.solo_mi_club) etqs.push("solo mi club");
    return "Ajustes de pool: " + etqs.join(", ") + ".";
  }

  if (nombre === "guardar_plantilla") {
    const nm = (inp.nombre || "Sin nombre").trim();
    plantillas.guardar(nm, { formacion: ctx.formacion, asignacion: ctx.asignacion, genero: ctx.genero });
    return `Plantilla '${nm}' guardada.`;
  }

  if (nombre === "listar_plantillas") {
    const ps = plantillas.listar();
    if (!ps.length) return "No hay plantillas guardadas.";
    return "Plantillas guardadas: " + ps.map((p) => `${p.nombre} (${p.formacion || "?"})`).join(", ");
  }

  if (nombre === "cargar_plantilla") {
    const p = plantillas.cargar(inp.nombre);
    if (!p) return `No encontré la plantilla '${inp.nombre}'.`;
    if (config.FORMACIONES[p.formacion]) ctx.formacion = p.formacion;
    ctx.asignacion = { ...(p.asignacion || {}) };
    return `Plantilla '${inp.nombre}' cargada.\n` + (await _textoEquipo(ctx));
  }

  return `Herramienta desconocida (no portada en modo local): ${nombre}`;
}

// Emoji de "salud" de la quimica, para que se vea de un vistazo.
function _emojiQuim(q) { return q >= 30 ? "💚" : q >= 20 ? "💛" : q >= 10 ? "🧡" : "❤️"; }

// Frase corta que ofrece el siguiente paso (calidez + guia).
const _SIGUIENTE = "\n\n¿Lo quieres más barato 💰 o con más química 💚? Tú dime 😊";

/**
 * Convierte la salida tecnica de las tools en un mensaje CALIDO y sencillo (meta:
 * que lo entienda un peque). El detalle tecnico (química/media/coste) queda como
 * cierre secundario, no como titular.
 */
function _redactarLocal(plan, ev, salidas) {
  const tipo = plan.tipo;
  if (plan.texto && !(plan.tools && plan.tools.length)) return plan.texto;
  const ultimo = salidas.length ? salidas[salidas.length - 1] : "";
  const primera = ultimo ? ultimo.split("\n")[0] : "¡Hecho!";
  const q = ev.quimica_total;
  const med = ev.media_equipo;
  const coste = ev.con_precio ? ev.coste_txt.replace(" monedas", "") : null;
  // Línea técnica compacta, disponible pero secundaria.
  const tecnico = `\n\n${_emojiQuim(q)} Química ${q}/33 · ⭐ media ${med}` + (coste ? ` · 💰 ${coste}` : "");

  if (tipo === "armar" || tipo === "sbc") {
    const c = plan.ctx || {};
    const desc = [];
    if (c.club) desc.push("del " + c.club);
    if (c.liga) desc.push("de " + c.liga);
    if (c.nacion) desc.push("de " + c.nacion);
    if (c.genero === "F") desc.push("femenino");
    else if (c.genero === "M") desc.push("masculino");
    const ctxt = desc.length ? " " + desc.join(", ") : "";
    const valorTxt = tipo === "sbc"
      ? `una valoración de **${ev.rating_equipo}**`
      : `una media de **${med}**`;
    let out = `¡Listo! 🎉 Te armé un **${ev.nombre}**${ctxt}.\n`;
    out += `${_emojiQuim(q)} Química **${q}/33** — es lo bien que se llevan tus jugadores en el campo.\n`;
    out += `⭐ Tiene ${valorTxt} — lo buenos que son en total.`;
    if (coste) out += `\n💰 Cuesta **${coste}** en total.`;
    if (ev.ocupados < 11) {
      out += `\n\n⚠️ Ojo: solo pude llenar **${ev.ocupados} de 11** con ese filtro. Pídeme algo con menos condiciones (otra liga o país) y lo completo 🙂`;
    } else {
      out += _SIGUIENTE;
    }
    return out;
  }
  if (tipo === "poner") return `¡Hecho! 👕 ${primera}${tecnico}${_SIGUIENTE}`;
  if (tipo === "quitar") return `Listo, lo saqué 🧤 ${primera}${tecnico}`;
  if (tipo === "formacion") return `¡Cambiado! 🔄 Ahora juegas en **${ev.formacion}**.${tecnico}${_SIGUIENTE}`;
  if (tipo === "mejorar") return `✨ ${primera}${tecnico}${_SIGUIENTE}`;
  if (tipo === "sugerir" || tipo === "comparar" || tipo === "buscar" || tipo === "explicar"
      || tipo === "ficha" || tipo === "marcar" || tipo === "vaciar") {
    return ultimo || "(sin resultados)";
  }
  return primera;
}

/**
 * Chat local (sin IA remota): interpreta con reglas (iaLocal) y ejecuta las
 * herramientas del subconjunto anterior. Respaldo del chat sin conexion.
 */
export async function chat_local(params = {}) {
  const { mensaje = null, formacion = null, asignacion = null, genero = null,
    solo_mi_club = false, solo_negociables = false } = params;
  const ctx = {
    formacion: formacion || config.FORMACION_POR_DEFECTO,
    asignacion: { ...(asignacion || {}) },
    genero: genero || "mixto",
    solo_mi_club: !!solo_mi_club,
    solo_negociables: !!solo_negociables,
  };
  const ligas = [...new Set(state.jugadores.map((j) => j.liga).filter(Boolean))].sort();
  const naciones = [...new Set(state.jugadores.map((j) => j.nacion).filter(Boolean))].sort();
  const clubes = [...new Set(state.jugadores.map((j) => j.club).filter(Boolean))].sort();
  let plan = iaLocal.interpretar(mensaje || "", ligas, naciones, Object.keys(config.FORMACIONES), clubes, _esNombreJugador);

  // --- Memoria de conversación ---
  // Un ajuste suelto ("ahora con química", "más barato", "en 4-3-3") no se
  // reconoce como "armar" por sí solo. Si hay un equipo recordado, se
  // reinterpreta como un re-armado y se heredan los parámetros anteriores.
  {
    const msg = (mensaje || "").toLowerCase();
    const nPal = msg.trim().split(/\s+/).filter(Boolean).length;
    const ajuste = /\b(ahora|hazlo|pero|mejor|igual|tambien|también|otra vez|de nuevo|mas|más|barato|caro|economico|económico|quimica|química|media|equilibrado|presupuesto)\b/.test(msg)
      || /^y\b/.test(msg.trim());
    if (state.chatMem && ajuste && (plan.tipo === "ayuda" || plan.tipo === "desconocido")) {
      plan = iaLocal.interpretar("arma " + (mensaje || ""), ligas, naciones, Object.keys(config.FORMACIONES), clubes, _esNombreJugador);
    }
    if ((plan.tipo === "armar" || plan.tipo === "sbc") && plan.ctx) {
      const seguimiento = ajuste || nPal <= 3;
      if (state.chatMem && seguimiento) {
      const nuevaId = plan.ctx.liga || plan.ctx.nacion || plan.ctx.club;
      const campos = nuevaId
        ? ["presupuesto", "objetivo", "genero", "formacion", "min_media"]
        : ["liga", "nacion", "club", "presupuesto", "objetivo", "genero", "formacion", "min_media"];
      for (const k of campos) {
        if (plan.ctx[k] == null && state.chatMem[k] != null) plan.ctx[k] = state.chatMem[k];
      }
      const tArmar = (plan.tools || []).find((x) => x[0] === "armar");
      if (tArmar) {
        for (const k of ["liga", "nacion", "club", "presupuesto"]) {
          if (tArmar[1][k] == null && plan.ctx[k] != null) tArmar[1][k] = plan.ctx[k];
        }
        if (tArmar[1].objetivo == null && plan.ctx.objetivo) tArmar[1].objetivo = plan.ctx.objetivo;
      }
      if (plan.ctx.formacion && !(plan.tools || []).some((x) => x[0] === "cambiar_formacion")) {
        (plan.tools = plan.tools || []).unshift(["cambiar_formacion", { formacion: plan.ctx.formacion }]);
      }
      if (plan.ctx.genero && !(plan.tools || []).some((x) => x[0] === "configurar_pool")) {
        (plan.tools = plan.tools || []).unshift(["configurar_pool", { genero: plan.ctx.genero }]);
      }
    }
      state.chatMem = { ...plan.ctx };
    }
  }

  const salidas = [];
  for (const [nombreTool, inp] of plan.tools || []) {
    try {
      salidas.push(await _ejecutarTool(ctx, nombreTool, inp));
    } catch (e) {
      salidas.push(`Error en ${nombreTool}: ${e.message || e}`);
    }
  }
  const ev = await evaluar({ formacion: ctx.formacion, asignacion: ctx.asignacion });
  ev.formacion = ctx.formacion;
  ev.ia_respuesta = plan.ui ? (plan.texto || "Hecho ✅") : _redactarLocal(plan, ev, salidas);
  ev.local = true;
  if (plan.ui) ev.ui = plan.ui;   // app.js dispara la acción (abrir chollos/DCP/…)
  return ev;
}


// -- metodos no portados (ver NO_HACER.md): devuelven una respuesta honesta
//    en vez de fallar silenciosamente. --------------------------------------

export async function actualizar_datos() {
  // Sin backend de red: los datos son el seed bundleado, siempre "al dia".
  return { ok: true, saltado: true, num: state.jugadores.length, fecha: state.fecha };
}

export async function ia_disponible() {
  return { disponible: false, motivo: "El chat con IA remota (Claude) no está disponible en la app móvil offline. Usa 'chat_local'." };
}

export async function guardar_api_key() {
  return { disponible: false, motivo: "No aplica sin backend: la IA remota no está portada (ver NO_HACER.md)." };
}

export async function armar_ia({ formacion = null } = {}) {
  // Sin IA remota: cae al armado determinista equilibrado, honestamente marcado.
  const ev = await armar({ formacion, objetivo: "equilibrado" });
  ev.ia = { explicacion: "IA remota no disponible en esta app; armado con el motor determinista (equilibrado).", plan: {}, usa_sbc: false };
  return ev;
}

export async function chat_ia() {
  return { error: "El chat con IA remota (Claude) no está portado en esta app. Usa el chat local (chat_local)." };
}

// Modo movil (LAN) no aplica: la app corre 100% local en el propio dispositivo.
export async function activar_movil() {
  return { activo: false };
}
export async function desactivar_movil() {
  return { activo: false };
}
export async function estado_movil() {
  return { activo: false };
}
