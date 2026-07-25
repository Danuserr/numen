/**
 * Persistencia local: puerto de data/mi_club.py, data/plantillas.py y
 * data/historial.py, usando cookies en vez de archivos JSON en disco.
 * Mismo formato de datos (mismas claves/estructuras) que los .py originales.
 *
 * Nota: se usan cookies (document.cookie) porque el entorno de publicación
 * de esta app bloquea otras APIs de almacenamiento del navegador. Cada
 * clave usa su propia cookie (limite ~4KB cada una) con un año de vigencia.
 * Si el contenido excede el limite de una cookie, se pierde silenciosamente
 * ese guardado (no rompe la app).
 */
"use strict";

const LS_MI_CLUB = "the_squad_mi_club"; // JSON: array de ids (string[])
const LS_PLANTILLAS = "the_squad_plantillas"; // JSON: {nombre: plantilla}
const LS_HISTORIAL = "the_squad_historial"; // JSON: array de {fecha, coste, media, rating}

function _cookieGet(nombre) {
  const partes = ("; " + document.cookie).split("; " + nombre + "=");
  if (partes.length < 2) return null;
  return decodeURIComponent(partes.pop().split(";")[0]);
}

function _cookieSet(nombre, valor) {
  const expira = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toUTCString();
  document.cookie = `${nombre}=${encodeURIComponent(valor)}; expires=${expira}; path=/; SameSite=Lax`;
}

function _leerJSON(clave, porDefecto) {
  try {
    const raw = _cookieGet(clave);
    if (raw === null) return porDefecto;
    return JSON.parse(raw);
  } catch {
    return porDefecto;
  }
}

function _escribirJSON(clave, valor) {
  try {
    _cookieSet(clave, JSON.stringify(valor));
  } catch {
    // cookie llena o no disponible: no debe romper la app.
  }
}

// ---------------------------------------------------------------------------
// Mi club (equivalente a data/mi_club.py)
// ---------------------------------------------------------------------------
export const miClub = {
  /** Devuelve un Set<string> de ids. */
  cargar() {
    const datos = _leerJSON(LS_MI_CLUB, []);
    if (!Array.isArray(datos)) return new Set();
    return new Set(datos.filter((x) => typeof x === "string"));
  },

  guardar(ids) {
    _escribirJSON(LS_MI_CLUB, [...new Set(ids)].sort());
  },

  marcar(idJugador, mio) {
    const ids = miClub.cargar();
    if (typeof idJugador !== "string" || !idJugador) return ids;
    if (mio) ids.add(idJugador);
    else ids.delete(idJugador);
    miClub.guardar(ids);
    return ids;
  },
};

// ---------------------------------------------------------------------------
// Plantillas (equivalente a data/plantillas.py)
// ---------------------------------------------------------------------------
function _leerTodasPlantillas() {
  const datos = _leerJSON(LS_PLANTILLAS, {});
  if (typeof datos !== "object" || datos === null || Array.isArray(datos)) return {};
  const out = {};
  for (const [k, v] of Object.entries(datos)) {
    if (v && typeof v === "object") out[k] = v;
  }
  return out;
}

function _escribirTodasPlantillas(datos) {
  _escribirJSON(LS_PLANTILLAS, datos);
}

export const plantillas = {
  /** Nombres y metadatos de las plantillas guardadas (mas reciente primero). */
  listar() {
    const todo = _leerTodasPlantillas();
    const items = Object.entries(todo).map(([nombre, p]) => ({
      nombre, formacion: p.formacion ?? null, actualizado: p.actualizado ?? null,
    }));
    items.sort((a, b) => (b.actualizado || "").localeCompare(a.actualizado || ""));
    return items;
  },

  guardar(nombre, plantilla) {
    nombre = (nombre || "").trim() || "Sin nombre";
    const todo = _leerTodasPlantillas();
    const p = { ...plantilla };
    p.nombre = nombre;
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    p.actualizado = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    todo[nombre] = p;
    _escribirTodasPlantillas(todo);
  },

  cargar(nombre) {
    return _leerTodasPlantillas()[nombre] ?? null;
  },

  borrar(nombre) {
    const todo = _leerTodasPlantillas();
    if (nombre in todo) {
      delete todo[nombre];
      _escribirTodasPlantillas(todo);
      return true;
    }
    return false;
  },
};

// ---------------------------------------------------------------------------
// Historial de valor del equipo (equivalente a data/historial.py)
// ---------------------------------------------------------------------------
export const historial = {
  leer() {
    const d = _leerJSON(LS_HISTORIAL, []);
    return Array.isArray(d) ? d : [];
  },

  registrar(coste, mediaEquipo, rating, maximo = 60) {
    const hist = historial.leer();
    const now = new Date();
    const pad = (n) => String(n).padStart(2, "0");
    hist.push({
      fecha: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`,
      coste: Math.trunc(coste || 0),
      media: Math.trunc(mediaEquipo || 0),
      rating: Math.trunc(rating || 0),
    });
    const recortado = hist.slice(-maximo);
    _escribirJSON(LS_HISTORIAL, recortado);
    return recortado;
  },
};
