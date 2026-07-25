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
    texto, posicion, media_min, playstyle, genero, liga, nacion,
    aceleracion, pie_malo_min, filigranas_min, ps_plus,
  });
  if (precio_max) js = js.filter((j) => j.precio && j.precio <= precio_max);
  js = analisis.ordenar(js, orden, desc);
  return js.slice(0, limite).map((j) => _anota(compacto(j)));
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

function _resolverJugador(nombre) {
  if (!(nombre || "").trim()) return null;
  const cands = state.jugadores.filter((j) => analisis.coincideNombre(nombre, j.nombre));
  if (!cands.length) return null;
  return cands.reduce((a, b) => (media(b) > media(a) ? b : a));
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
  const out = [`Diagnóstico del 11 (química ${ev.quimica_total}/33, media ${ev.media_equipo}):`];
  out.push(...(probs.length ? probs.map((p) => "• " + p) : ["• Sin problemas graves de química."]));
  if (flojas.length) {
    out.push("Casillas con menor media (candidatas a mejorar): " + flojas.map((s) => `${s.etiqueta} ${s.jugador.nombre} (${s.jugador.media})`).join(", "));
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
    let alin;
    if (pres) {
      [alin] = optimizar.armarPorPresupuesto(pool, slots, Number(pres), obj, {}, new Set());
    } else {
      alin = optimizar.armarConQuimica(pool, slots, obj, {}, new Set());
    }
    ctx.asignacion = {};
    alin.forEach((a, i) => { ctx.asignacion[String(i)] = a.jugador ? a.jugador.id : null; });
    return "Equipo armado.\n" + (await _textoEquipo(ctx));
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
    const L = [`Química ${ev.quimica_total}/33 · media ${ev.media_equipo}.`];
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

function _redactarLocal(plan, ev, salidas) {
  const tipo = plan.tipo;
  if (plan.texto && !(plan.tools && plan.tools.length)) return plan.texto;
  const primera = salidas.length ? salidas[salidas.length - 1].split("\n", 1)[0] : "Hecho.";
  if (tipo === "armar" || tipo === "sbc") {
    const c = plan.ctx || {};
    const desc = [];
    if (c.club) desc.push("del " + c.club);
    if (c.liga) desc.push("de " + c.liga);
    if (c.nacion) desc.push("de " + c.nacion);
    if (c.genero === "F") desc.push("femenino");
    else if (c.genero === "M") desc.push("masculino");
    const ctxt = desc.length ? " " + desc.join(", ") : "";
    const coste = !ev.con_precio ? "" : " · " + ev.coste_txt.replace(" monedas", "");
    const valor = tipo === "sbc" ? `valoración ${ev.rating_equipo}` : `media ${ev.media_equipo}`;
    let base = `Listo ✅ Te armé un **${ev.nombre}**${ctxt}: química ${ev.quimica_total}/33 · ${valor}${coste}.`;
    if (ev.ocupados < 11) {
      base += ` Ojo: solo llené ${ev.ocupados}/11 casillas con ese filtro; prueba con menos restricciones u otra liga/nación.`;
    }
    return base;
  }
  if (tipo === "mejorar") return `${primera} Química ${ev.quimica_total}/33 · media ${ev.media_equipo}.`;
  if (tipo === "sugerir" || tipo === "comparar" || tipo === "buscar" || tipo === "explicar") {
    return salidas.length ? salidas[salidas.length - 1] : "(sin resultados)";
  }
  if (tipo === "poner" || tipo === "quitar" || tipo === "formacion") return primera;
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
  const plan = iaLocal.interpretar(mensaje || "", ligas, naciones, Object.keys(config.FORMACIONES), clubes);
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
  ev.ia_respuesta = _redactarLocal(plan, ev, salidas);
  ev.local = true;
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
