/**
 * Modelo de dominio: Jugador (puerto 1:1 de models.py).
 *
 * Antes cada jugador era un dict con claves string sueltas ("nombre", "media"...)
 * esparcidas por todo el codigo, sin validacion. Ahora es un objeto plano tipado
 * (misma forma que la dataclass Python) con identidad estable (`ea_base_id`), y
 * la conversion desde/hacia dict vive solo aqui, en la frontera de datos.
 */
"use strict";

// Los 6 atributos "de cara" en el orden canonico que usa EA / FUT.GG.
export const STATS = ["velocidad", "tiro", "pase", "regate", "defensa", "fisico"];

/** Coacciona a int de forma segura (equivalente a models._int). */
export function _int(valor, defecto = 0) {
  if (typeof valor === "boolean") return valor ? 1 : 0;
  if (typeof valor === "number") {
    if (Number.isNaN(valor)) return defecto;
    return Math.trunc(valor);
  }
  if (typeof valor === "string") {
    const s = valor.trim();
    if (s === "") return defecto;
    const f = parseFloat(s);
    return Number.isNaN(f) ? defecto : Math.trunc(f);
  }
  return defecto;
}

/** Coacciona el precio de mercado preservando null (equivalente a models._precio). */
export function _precio(valor) {
  if (valor === null || valor === undefined || valor === "") return null;
  return _int(valor);
}

/**
 * Crea un Jugador (objeto plano) desde un dict del seed/cache.
 * Tolera dicts antiguos (sin playstyles_plus/liga/...) y coacciona tipos,
 * igual que Jugador.from_dict en Python.
 */
export function jugadorFromDict(d) {
  d = d || {};
  const j = {
    nombre: String(d.nombre || d.nombre === 0 ? d.nombre : "") || "",
    posicion: String(d.posicion || "") || "",
    velocidad: _int(d.velocidad),
    tiro: _int(d.tiro),
    pase: _int(d.pase),
    regate: _int(d.regate),
    defensa: _int(d.defensa),
    fisico: _int(d.fisico),
    playstyles: Array.isArray(d.playstyles) ? d.playstyles.slice() : [],
    playstyles_plus: Array.isArray(d.playstyles_plus) ? d.playstyles_plus.slice() : [],
    media: _int(d.media),
    genero: d.genero === "F" ? "F" : "M",
    carta: String(d.carta || "") || "",
    ea_base_id: d.ea_base_id !== undefined ? d.ea_base_id : (d._ea_base !== undefined ? d._ea_base : null),
    liga: d.liga ?? null,
    nacion: d.nacion ?? null,
    club: d.club ?? null,
    imagen_url: d.imagen_url ?? null,
    pie: d.pie ?? null,
    altura: d.altura ?? null,
    posiciones_alt: Array.isArray(d.posiciones_alt) ? d.posiciones_alt.slice() : [],
    precio: _precio(d.precio),
    es_icono: !!d.es_icono,
    es_heroe: !!d.es_heroe,
    es_sbc: !!d.es_sbc,
    es_objetivo: !!d.es_objetivo,
    es_evolution: !!d.es_evolution,
    rareza: d.rareza ?? null,
    pie_malo: _int(d.pie_malo),
    filigranas: _int(d.filigranas),
    aceleracion: d.aceleracion ?? null,
    wr_ataque: d.wr_ataque ?? null,
    wr_defensa: d.wr_defensa ?? null,
  };
  j.id = jugadorId(j);
  return j;
}

/** Identidad estable del jugador (no depende de identidad de objeto en memoria). */
export function jugadorId(j) {
  if (j.ea_base_id !== null && j.ea_base_id !== undefined) return `ea:${j.ea_base_id}`;
  return `nombre:${j.nombre}`;
}

/** PlayStyles normales + los '+' (util para busquedas 'tiene X'). */
export function todosLosPlaystyles(j) {
  return [...(j.playstyles || []), ...(j.playstyles_plus || [])];
}

export function tienePlaystyle(j, ps, soloPlus = false) {
  if (soloPlus) return (j.playstyles_plus || []).includes(ps);
  return (j.playstyles || []).includes(ps) || (j.playstyles_plus || []).includes(ps);
}

export function jugadorToDict(j) {
  return { ...j };
}
