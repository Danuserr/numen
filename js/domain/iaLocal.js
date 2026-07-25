/**
 * DT local: interpreta peticiones en lenguaje natural SIN llamar a ninguna API.
 * Puerto PARCIAL/simplificado de ui_web/ia_local.py (ver NO_HACER.md).
 *
 * Cubre los intents mas comunes: armar equipos (por liga/nacion/formacion/
 * genero/presupuesto/objetivo), peticiones estilo SBC (min media/quimica),
 * cambiar formacion y "sugerir mejoras". Los diccionarios de alias de club,
 * liga y nacion se conservan integros (son datos, no logica) pero los intents
 * de edicion fina (poner/quitar/comparar/justificar/subir_media palabra por
 * palabra) se simplificaron: caen al intent "armar" mas cercano o a un
 * mensaje de ayuda, en vez de reproducir las ~15 ramas de regex del original.
 */
"use strict";

export function _norm(s) {
  s = (s || "").toLowerCase();
  s = s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  return s.replace(/\s+/g, " ").trim();
}

export const ALIAS_NACION = {
  espana: "Spain", espanol: "Spain", espanoles: "Spain", spain: "Spain",
  argentina: "Argentina", argentino: "Argentina", argentinos: "Argentina",
  brasil: "Brazil", brasileno: "Brazil", brasilenos: "Brazil", brazil: "Brazil",
  francia: "France", frances: "France", franceses: "France", france: "France",
  alemania: "Germany", aleman: "Germany", alemanes: "Germany", germany: "Germany",
  inglaterra: "England", ingles: "England", ingleses: "England", england: "England",
  italia: "Italy", italiano: "Italy", italianos: "Italy", italy: "Italy",
  portugal: "Portugal", portugues: "Portugal", portugueses: "Portugal",
  mexico: "Mexico", mexicano: "Mexico", mexicanos: "Mexico",
  holanda: "Netherlands", "paises bajos": "Netherlands", netherlands: "Netherlands",
  belgica: "Belgium", belgas: "Belgium",
  uruguay: "Uruguay", uruguayos: "Uruguay", colombia: "Colombia",
  chile: "Chile", chilenos: "Chile", japon: "Japan", corea: "Korea Republic",
  "estados unidos": "United States", eeuu: "United States",
  marruecos: "Morocco", senegal: "Senegal", nigeria: "Nigeria", egipto: "Egypt",
  croacia: "Croatia", suiza: "Switzerland", suecia: "Sweden", noruega: "Norway",
  dinamarca: "Denmark", polonia: "Poland", turquia: "Türkiye",
  escocia: "Scotland", gales: "Wales", irlanda: "Republic of Ireland",
  austria: "Austria", serbia: "Serbia", ucrania: "Ukraine", ecuador: "Ecuador",
  peru: "Peru", paraguay: "Paraguay", ghana: "Ghana", camerun: "Cameroon",
  "costa de marfil": "Ivory Coast", australia: "Australia", canada: "Canada",
  grecia: "Greece", hungria: "Hungary", "arabia saudi": "Saudi Arabia",
  arabia: "Saudi Arabia", rusia: "Russia",
};

export const ALIAS_LIGA = {
  laliga: "laliga", "la liga": "laliga", "liga espanola": "laliga",
  premier: "premier league", epl: "premier league", "liga inglesa": "premier league",
  bundesliga: "bundesliga", "liga alemana": "bundesliga",
  "serie a": "serie a", calcio: "serie a", "liga italiana": "serie a",
  "ligue 1": "ligue 1", "liga francesa": "ligue 1",
  eredivisie: "eredivisie", "liga holandesa": "eredivisie",
  "liga portugal": "liga portugal", "liga portuguesa": "liga portugal", primeira: "liga portugal",
  mls: "major league soccer", "major league": "major league soccer",
  "liga saudi": "saudi league", "saudi league": "saudi league",
  "super lig": "super lig", "liga turca": "super lig",
  "liga profesional": "liga profesional", "liga argentina": "liga profesional",
  championship: "efl championship",
  "liga f": "liga f", "la liga f": "liga f", "liga femenina": "liga f",
  wsl: "women", "womens super league": "women",
  icons: "icons", iconos: "icons",
};

export const ALIAS_CLUB = {
  barcelona: "barcelona", barca: "barcelona", barsa: "barcelona", cule: "barcelona",
  "real madrid": "real madrid", madrid: "real madrid", merengues: "real madrid",
  real: "real madrid",
  atletico: "atletico de madrid", atleti: "atletico de madrid",
  sevilla: "sevilla", valencia: "valencia", betis: "betis", villarreal: "villarreal",
  athletic: "athletic", "real sociedad": "real sociedad",
  "manchester city": "manchester city", "man city": "manchester city", city: "manchester city",
  "manchester united": "manchester united", "man united": "manchester united", united: "manchester united",
  liverpool: "liverpool", chelsea: "chelsea", arsenal: "arsenal",
  tottenham: "tottenham", spurs: "tottenham", newcastle: "newcastle",
  bayern: "bayern", dortmund: "dortmund", leverkusen: "leverkusen",
  psg: "paris sg", paris: "paris sg",
  juventus: "juventus", juve: "juventus", inter: "inter", milan: "milan",
  napoles: "napoli", napoli: "napoli", roma: "roma",
  porto: "porto", benfica: "benfica", sporting: "sporting", ajax: "ajax",
};

const _FORMS_TXT = { diamante: "4-1-2-1-2", arbol: "4-3-2-1", rombo: "4-1-2-1-2" };

const _PAL_ARMAR = ["arma", "armar", "hazme", "monta", "crea", "creame", "dame",
  "quiero", "kiero", "kero", "necesito", "construye", "genera", "ponme un",
  "equipo", "equipoo", "ekipo", "alineacion", "plantel", "once", "onse",
  "onze", "11", "team", "escuadra", "sorprendeme", "sorprende"];

function _buscarLiga(t, ligas) {
  if (/liga mx|liga mexicana/.test(t)) return null;
  let mejor = null;
  for (const [termino, sub] of Object.entries(ALIAS_LIGA)) {
    if (t.includes(termino) && (!mejor || termino.length > mejor[0].length)) mejor = [termino, sub];
  }
  if (mejor) {
    const cand = ligas.filter((l) => _norm(l).includes(mejor[1]));
    if (cand.length) return cand.reduce((a, b) => (b.length < a.length ? b : a));
  }
  for (const l of ligas) {
    const nl = _norm(l);
    if (nl.length >= 5 && t.includes(nl)) return l;
  }
  return null;
}

function _buscarNacion(t, naciones) {
  const setn = new Set(naciones);
  let mejor = null;
  for (const [termino, nombre] of Object.entries(ALIAS_NACION)) {
    if (setn.has(nombre) && new RegExp(`\\b${termino}\\b`).test(t) && (!mejor || termino.length > mejor[0].length)) {
      mejor = [termino, nombre];
    }
  }
  if (mejor) return mejor[1];
  let mejorN = null;
  for (const n of naciones) {
    const nn = _norm(n);
    if (nn.length >= 4 && new RegExp(`\\b${nn.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(t)) {
      if (!mejorN || nn.length > _norm(mejorN).length) mejorN = n;
    }
  }
  return mejorN;
}

function _buscarClub(t, clubes) {
  if (!clubes || !clubes.length) return null;
  let mejor = null;
  for (const [termino, sub] of Object.entries(ALIAS_CLUB)) {
    if (new RegExp(`\\b${termino}\\b`).test(t) && (!mejor || termino.length > mejor[0].length)) mejor = [termino, sub];
  }
  if (mejor) {
    const cand = clubes.filter((c) => _norm(c).includes(mejor[1]));
    if (cand.length) return cand.reduce((a, b) => (b.length < a.length ? b : a));
  }
  for (const c of clubes) {
    const nc = _norm(c);
    if (nc.length >= 5 && new RegExp(`\\b${nc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`).test(t)) return c;
  }
  return null;
}

function _buscarFormacion(t, formaciones) {
  for (const [pal, f] of Object.entries(_FORMS_TXT)) {
    if (t.includes(pal) && formaciones.includes(f)) return f;
  }
  const m1 = t.match(/\b\d(?:-\d){1,4}\b/g);
  if (m1) for (const m of m1) if (formaciones.includes(m)) return m;
  const m2 = t.match(/\b(\d)\s*(\d)\s*(\d)\s*(\d)?\s*(\d)?\b/);
  if (m2) {
    const f = m2.slice(1).filter(Boolean).join("-");
    if (formaciones.includes(f)) return f;
  }
  return null;
}

function _buscarGenero(t) {
  if (/\b(femenin[oa]|femenil|mujer(es)?|chicas|women|ellas)\b/.test(t)) return "F";
  if (/\b(masculin[oa]|hombres|varonil|varones|men)\b/.test(t)) return "M";
  if (t.includes("mixto")) return "mixto";
  return null;
}

function _numMonedas(txt) {
  const m = txt.trim().match(/^([\d.,]+)\s*([km])?/);
  if (!m) return null;
  const num = m[1].replace(/[.,]+$/, "");
  const suf = m[2];
  if (suf) {
    const val = parseFloat(num.replace(",", "."));
    if (Number.isNaN(val)) return null;
    return Math.round(val * (suf === "k" ? 1_000 : 1_000_000));
  }
  const limpio = num.replace(/[.,]/g, "");
  return /^\d+$/.test(limpio) ? parseInt(limpio, 10) : null;
}

const _PAL_NUM = {
  medio: 0.5, un: 1, una: 1, uno: 1, dos: 2, tres: 3, cuatro: 4,
  cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9, diez: 10,
  cincuenta: 50, cien: 100, doscientos: 200, trescientos: 300,
  cuatrocientos: 400, quinientos: 500, seiscientos: 600, setecientos: 700,
  ochocientos: 800, novecientos: 900, mil: 1000,
};

function _numEs(t) {
  function val(w) {
    if (w in _PAL_NUM) return _PAL_NUM[w];
    const f = parseFloat(w.replace(",", "."));
    return Number.isNaN(f) ? null : f;
  }
  let m = t.match(/(medio|\w+|\d+(?:[.,]\d+)?)\s+mill(?:on|ones)/);
  if (m) {
    const n = val(m[1]);
    if (n) return Math.round(n * 1_000_000);
  }
  m = t.match(/(\w+|\d+)\s+mil\b/);
  if (m) {
    const n = val(m[1]);
    if (n) return Math.round(n * 1_000);
  }
  return null;
}

function _buscarPresupuesto(t) {
  let m = t.match(/entre\s+(\d[\d.,]*\s*[km]?)\s+y\s+(\d[\d.,]*\s*[km]?)/);
  if (m) return _numMonedas(m[2]);
  const n = _numEs(t);
  if (n) return n;
  m = t.match(/(?:presupuesto|budget|coste|bajo|menos de|hasta|max(?:imo)?)\s*(?:de\s*)?(\d[\d.,]*\s*[km]?)/);
  if (m) return _numMonedas(m[1]);
  m = t.match(/\b(\d+(?:[.,]\d+)?\s*[km])\b/);
  if (m) return _numMonedas(m[1]);
  if (/\b(barat[oa]|economic[oa]|low cost)\b/.test(t)) return 500_000;
  return null;
}

function _buscarObjetivo(t) {
  if (/quimica (?:maxima|alta)|maxima quimica|mejor quimica|quimica 33|33 de quimica/.test(t)) return "quimica";
  if (/maxima media|mejor media|mas alt|media alta|mejores jugadores|top|mejor equipo|los mejores/.test(t)) return "media";
  return "equilibrado";
}

function _buscarMinMedia(t) {
  const m = t.match(/media (?:de |del? )?(\d{2})\b/);
  if (m) {
    const v = parseInt(m[1], 10);
    if (v >= 60 && v <= 99) return v;
  }
  return null;
}

function _buscarMinQuimica(t) {
  const m = t.match(/quimica (?:de |minim[ao] )?(\d{1,2})\b/);
  if (m) {
    const v = parseInt(m[1], 10);
    if (v >= 1 && v < 33) return v;
  }
  return null;
}

function _cuantos(t) {
  const m = t.match(/(\d{1,2})\s+(?:de|del|jugadores)/);
  if (m) {
    const v = parseInt(m[1], 10);
    if (v >= 1 && v <= 11) return v;
  }
  return null;
}

const AYUDA = "Soy tu DT. Dime lo que quieras y te armo el equipo. Por ejemplo:\n"
  + "• «arma un 11 de LaLiga con máxima química»\n"
  + "• «equipo barato de Argentina bajo 500k»\n"
  + "• «un 4-3-3 femenino de máxima media»\n"
  + "• «media 90 con 4 de la Premier»\n"
  + "(Versión local simplificada: no incluye poner/quitar/comparar jugador por "
  + "nombre ni justificar casillas — ver NO_HACER.md)";

/**
 * Traduce una frase a un plan de herramientas. Devuelve
 * { tipo, tools: [[nombre, input], ...], texto?, ctx? }.
 */
export function interpretar(texto, ligas, naciones, formaciones, clubes = null) {
  const t = _norm(texto);
  if (!t) return { tipo: "ayuda", tools: [], texto: AYUDA };

  if (t.split(" ").length <= 3 && /\b(gracias|thanks|thank you|perfecto|genial|excelente|buenisimo|crack|va|dale)\b/.test(t)) {
    return { tipo: "ayuda", tools: [], texto: "¡De nada! ¿Quieres que ajuste algo más del equipo?" };
  }
  if (/^(hola|buenas|hey|holi|que tal|ayuda|help|\?+|que puedes hacer\??|que sabes hacer\??)$/.test(t)) {
    return { tipo: "ayuda", tools: [], texto: AYUDA };
  }

  const genero = _buscarGenero(t);
  const formacion = _buscarFormacion(t, formaciones);

  // Cambiar formación (sola, sin pedir armar).
  if (formacion && /\b(cambia|cambiar|formacion|ponme en|pasa a|juega en)\b/.test(t)
    && !_PAL_ARMAR.some((p) => t.includes(p) && p !== "equipo" && p !== "11" && p !== "once")) {
    return { tipo: "formacion", tools: [["cambiar_formacion", { formacion }]] };
  }

  // Mejorar / sugerir (simplificado: siempre cae a sugerir_mejoras).
  if (/\b(mejora|optimiza|sube|arregla|como (?:lo )?mejoro|que (?:cambio|mejoro)|puntos debiles|debilidades|peor jugador|analiza)\b/.test(t)) {
    return { tipo: "sugerir", tools: [["sugerir_mejoras", {}]] };
  }
  if (/explica.*(quimica|equipo)|por que.*quimica|de donde.*quimica|desglos|como llego a 33|como voy de quimica|cuanta quimica|que quimica tengo|mi quimica/.test(t)) {
    return { tipo: "explicar", tools: [["explicar_quimica", {}]] };
  }

  // Armar (intencion por defecto).
  const liga = _buscarLiga(t, ligas);
  const nacion = _buscarNacion(t, naciones);
  const club = _buscarClub(t, clubes || []);
  const presupuesto = _buscarPresupuesto(t);
  const objetivo = _buscarObjetivo(t);
  const minMedia = _buscarMinMedia(t);
  const minQuimica = _buscarMinQuimica(t);

  const esArmar = _PAL_ARMAR.some((p) => t.includes(p)) || liga || nacion || club
    || presupuesto || minMedia || genero || formacion;
  if (!esArmar) {
    return {
      tipo: "desconocido", tools: [],
      texto: "En modo local (sin API key) solo armo y ajusto tu equipo. Para responder "
        + "dudas sobre el JUEGO activa la IA de Claude con tu API key. " + AYUDA,
    };
  }

  const tools = [];
  if (genero) tools.push(["configurar_pool", { genero }]);
  if (formacion) tools.push(["cambiar_formacion", { formacion }]);

  let tipo;
  if (minMedia) {
    const inp = { min_media: minMedia };
    if (minQuimica) inp.min_quimica = minQuimica;
    if (liga) { inp.liga = liga; inp.liga_min = _cuantos(t) || 11; }
    if (nacion) { inp.nacion = nacion; inp.nacion_min = _cuantos(t) || 11; }
    tools.push(["resolver_sbc", inp]);
    tipo = "sbc";
  } else {
    const inp = { objetivo };
    if (liga) inp.liga = liga;
    if (nacion) inp.nacion = nacion;
    if (club) inp.club = club;
    if (presupuesto) inp.presupuesto = presupuesto;
    tools.push(["armar", inp]);
    tipo = "armar";
  }

  return {
    tipo, tools,
    ctx: { liga, nacion, club, genero, presupuesto, objetivo, min_media: minMedia },
  };
}
