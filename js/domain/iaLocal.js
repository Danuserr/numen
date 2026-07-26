/**
 * DT local: interpreta peticiones en lenguaje natural SIN llamar a ninguna API.
 * Puerto COMPLETO de ui_web/ia_local.py.
 *
 * Cubre los intents comunes: armar equipos (por liga/nacion/club/formacion/
 * genero/presupuesto/objetivo, y "alrededor de"/"excluye a"), peticiones estilo
 * SBC (min media/quimica), cambiar formacion, y toda la EDICION FINA: comparar
 * jugadores por nombre, poner/quitar un jugador, subir la media al menor coste,
 * justificar una casilla, buscar jugadores y sustituir por el mejor.
 *
 * Devuelve un "plan": { tipo, tools: [[nombre, input], ...], texto?, ctx? } que
 * la capa apiLocal ejecuta con el mismo motor de dominio.
 */
"use strict";

export function _norm(s) {
  s = (s || "").toLowerCase();
  s = s.normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  return s.replace(/\s+/g, " ").trim();
}

// Gentilicio/nombre en espanol -> nombre de nacion del catalogo (en ingles).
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
  "estados unidos": "United States", eeuu: "United States", // "usa" NO: es el verbo espanol
  marruecos: "Morocco", senegal: "Senegal", nigeria: "Nigeria", egipto: "Egypt",
  croacia: "Croatia", suiza: "Switzerland", suecia: "Sweden", noruega: "Norway",
  dinamarca: "Denmark", polonia: "Poland", turquia: "Türkiye",
  escocia: "Scotland", gales: "Wales", irlanda: "Republic of Ireland",
  austria: "Austria", serbia: "Serbia", ucrania: "Ukraine", ecuador: "Ecuador",
  peru: "Peru", paraguay: "Paraguay", ghana: "Ghana", camerun: "Cameroon",
  "costa de marfil": "Ivory Coast", australia: "Australia", canada: "Canada",
  grecia: "Greece", hungria: "Hungary", "arabia saudi": "Saudi Arabia",
  arabia: "Saudi Arabia", rusia: "Russia",
  chequia: "Czech Republic", "republica checa": "Czech Republic", checa: "Czech Republic",
  turkiye: "Türkiye", "corea del sur": "Korea Republic",
  // Nombres en espanol que difieren del ingles del dataset (los que coinciden ya
  // los pilla el fallback por nombre real, p. ej. Venezuela, Jamaica, Bolivia...).
  argelia: "Algeria", azerbaiyan: "Azerbaijan", bosnia: "Bosnia Herzegovina",
  "cabo verde": "Cape Verde Islands", china: "China PR", chipre: "Cyprus",
  "republica dominicana": "Dominican Republic", "guinea ecuatorial": "Equatorial Guinea",
  macedonia: "FYR Macedonia", finlandia: "Finland", islandia: "Iceland",
  irak: "Iraq", jordania: "Jordan", kenia: "Kenya", libia: "Libya",
  lituania: "Lithuania", luxemburgo: "Luxemburg", "nueva zelanda": "New Zealand",
  "irlanda del norte": "Northern Ireland", filipinas: "Philippines", rumania: "Romania",
  "sierra leona": "Sierra Leone", eslovaquia: "Slovakia", eslovenia: "Slovenia",
  sudafrica: "South Africa", surinam: "Suriname", siria: "Syria",
  "trinidad y tobago": "Trinidad & Tobago", trinidad: "Trinidad & Tobago",
  tunez: "Tunisia", "republica centroafricana": "CAR", centroafricana: "CAR",
  "rd congo": "DR Congo", "republica democratica del congo": "DR Congo",
};

// Termino del usuario -> subcadena (normalizada) a buscar en el nombre real de la liga.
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

// Alias de CLUB (normalizado) -> subcadena a buscar en el nombre real del club.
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

// Palabra de posicion -> etiqueta de casilla REAL (config.FORMACIONES:
// POR, DFC, DFD, DFI, MCD, MC, MCO, MD, MI, ED, EI, DC).
const POS_A_ETIQUETA = {
  portero: "POR", arquero: "POR", guardameta: "POR",
  central: "DFC", "defensa central": "DFC", zaguero: "DFC", defensa: "DFC",
  "lateral derecho": "DFD", "lateral izquierdo": "DFI", lateral: "DFD",
  "carrilero derecho": "DFD", "carrilero izquierdo": "DFI",
  contencion: "MCD", pivote: "MCD", "mediocentro defensivo": "MCD",
  mediocentro: "MC", medio: "MC", centrocampista: "MC", volante: "MC",
  mediapunta: "MCO", enganche: "MCO", diez: "MCO",
  "banda derecha": "MD", "banda izquierda": "MI",
  "interior derecho": "MD", "interior izquierdo": "MI",
  "extremo derecho": "ED", "extremo izquierdo": "EI",
  delantero: "DC", "delantero centro": "DC", nueve: "DC", goleador: "DC",
  punta: "DC",
};

const _FORMS_TXT = { diamante: "4-1-2-1-2", arbol: "4-3-2-1", rombo: "4-1-2-1-2" };

// Palabra del usuario -> posicion de JUGADOR (para 'busca ...'), no etiqueta de casilla.
const POS_BUSCAR = [
  ["porter|arquero|guardameta", "GK"],
  ["central|zaguero|defensa", "CB"],
  ["lateral", "RB"],
  ["contencion|pivote|mediocentro defensivo", "CDM"],
  ["mediapunta|enganche", "CAM"],
  ["extremo|banda|wing", "RW"],
  ["delanter|goleador|punta|nueve|killer", "ST"],
  ["medio|mediocampista|centrocampista|volante", "CM"],
];

function _posBuscar(t) {
  for (const [patron, pos] of POS_BUSCAR) {
    if (new RegExp(`\\b(?:${patron})`).test(t)) return pos;
  }
  return null;
}

const _PAL_ARMAR = ["arma", "armar", "hazme", "monta", "crea", "creame", "dame",
  "quiero", "kiero", "kero", "necesito", "construye", "genera", "ponme un",
  "equipo", "equipoo", "ekipo", "alineacion", "plantel", "once", "onse",
  "onze", "11", "team", "escuadra", "sorprendeme", "sorprende"];

// -- distancia de Levenshtein (para tolerar typos en ligas/naciones/clubes) ----
function _lev(a, b) {
  const m = a.length, n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = new Array(n + 1);
  for (let j = 0; j <= n; j++) prev[j] = j;
  for (let i = 1; i <= m; i++) {
    let cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = a[i - 1] === b[j - 1]
        ? prev[j - 1]
        : 1 + Math.min(prev[j], cur[j - 1], prev[j - 1]);
    }
    prev = cur;
  }
  return prev[n];
}

// ¿Algun token del mensaje se parece (typo, hasta `maxDist` ediciones) al termino?
function _tokenCerca(tokens, termino, maxDist = 1) {
  if (termino.length < 5) return false;
  for (const w of tokens) {
    if (w.length < 4) continue;
    if (Math.abs(w.length - termino.length) > maxDist) continue;
    if (_lev(w, termino) <= maxDist) return true;
  }
  return false;
}

const _reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function _buscarLiga(t, ligas) {
  if (/liga mx|liga mexicana/.test(t)) return null;
  // Alias mas ESPECIFICO (el termino mas largo) gana.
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
  // Tolerancia a typos: un alias suelto ('bundeslига'->'bundesliga', 'premer').
  const tokens = t.split(" ");
  let mejorF = null;
  for (const [termino, sub] of Object.entries(ALIAS_LIGA)) {
    if (termino.includes(" ")) continue;
    if (_tokenCerca(tokens, termino) && (!mejorF || termino.length > mejorF[0].length)) mejorF = [termino, sub];
  }
  if (mejorF) {
    const cand = ligas.filter((l) => _norm(l).includes(mejorF[1]));
    if (cand.length) return cand.reduce((a, b) => (b.length < a.length ? b : a));
  }
  return null;
}

function _buscarNacion(t, naciones) {
  const setn = new Set(naciones);
  // El alias mas largo gana: 'irlanda del norte' debe ganar a 'irlanda'.
  let mejor = null;
  for (const [termino, nombre] of Object.entries(ALIAS_NACION)) {
    if (setn.has(nombre) && new RegExp(`\\b${_reEsc(termino)}\\b`).test(t) && (!mejor || termino.length > mejor[0].length)) {
      mejor = [termino, nombre];
    }
  }
  if (mejor) return mejor[1];
  // Nombre real del dataset como palabra; el mas largo gana.
  let mejorN = null;
  for (const n of naciones) {
    const nn = _norm(n);
    if (nn.length >= 4 && new RegExp(`\\b${_reEsc(nn)}\\b`).test(t)) {
      if (!mejorN || nn.length > _norm(mejorN).length) mejorN = n;
    }
  }
  if (mejorN) return mejorN;
  // Tolerancia a typos sobre los alias de una sola palabra ('espanaa', 'arentina').
  const tokens = t.split(" ");
  let mejorF = null;
  for (const [termino, nombre] of Object.entries(ALIAS_NACION)) {
    if (termino.includes(" ") || !setn.has(nombre)) continue;
    if (_tokenCerca(tokens, termino) && (!mejorF || termino.length > mejorF[0].length)) mejorF = [termino, nombre];
  }
  return mejorF ? mejorF[1] : null;
}

function _buscarClub(t, clubes) {
  if (!clubes || !clubes.length) return null;
  let mejor = null;
  for (const [termino, sub] of Object.entries(ALIAS_CLUB)) {
    if (new RegExp(`\\b${_reEsc(termino)}\\b`).test(t) && (!mejor || termino.length > mejor[0].length)) mejor = [termino, sub];
  }
  if (mejor) {
    const cand = clubes.filter((c) => _norm(c).includes(mejor[1]));
    if (cand.length) return cand.reduce((a, b) => (b.length < a.length ? b : a));
  }
  for (const c of clubes) {
    const nc = _norm(c);
    if (nc.length >= 5 && new RegExp(`\\b${_reEsc(nc)}\\b`).test(t)) return c;
  }
  // Tolerancia a typos sobre los alias de una sola palabra ('barcelna', 'liverpol').
  const tokens = t.split(" ");
  let mejorF = null;
  for (const [termino, sub] of Object.entries(ALIAS_CLUB)) {
    if (termino.includes(" ")) continue;
    if (_tokenCerca(tokens, termino) && (!mejorF || termino.length > mejorF[0].length)) mejorF = [termino, sub];
  }
  if (mejorF) {
    const cand = clubes.filter((c) => _norm(c).includes(mejorF[1]));
    if (cand.length) return cand.reduce((a, b) => (b.length < a.length ? b : a));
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
  // Tolerancia a typos en los nombres de formacion ('diamnte', 'arbl').
  const tokens = t.split(" ");
  for (const [pal, f] of Object.entries(_FORMS_TXT)) {
    if (formaciones.includes(f) && _tokenCerca(tokens, pal)) return f;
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
    if (v >= 1 && v < 33) return v; // 33 se trata como objetivo 'quimica'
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

// Prioriza etiquetas de dos palabras ('lateral derecho') sobre una ('lateral').
function _etiquetaPosicion(t) {
  const frases = Object.keys(POS_A_ETIQUETA).sort((a, b) => b.length - a.length);
  for (const frase of frases) {
    if (new RegExp(`\\b${_reEsc(frase)}\\b`).test(t)) return POS_A_ETIQUETA[frase];
  }
  // 'mi' y 'por' se omiten a proposito (colisionan con el posesivo 'mi' y la
  // preposicion 'por'); portero se pide por frase, bandas por 'banda X'.
  const m = t.match(/\b(dfc|dfd|dfi|mcd|mco|mc|md|ed|ei|dc)\b/);
  return m ? m[1].toUpperCase() : null;
}

// Palabras de PETICION que cortan un nombre. NO incluye particulas (de, el, la...)
// porque pueden formar parte del nombre ('De Bruyne', 'El Shaarawy').
const _STOP_NOMBRE = /\b(quimica|maxima|media|barato|economico|economica|presupuesto|liga|nacion|formacion|femenino|masculino|mixto|equipo|11|once|alineacion|limite|bajo|menos)\b/;

function _nombres(s) {
  const out = [];
  for (let p of s.trim().split(/\s*(?:,| y | e | con )\s*/)) {
    p = _STOP_NOMBRE[Symbol.split] ? p.split(_STOP_NOMBRE)[0] : p;
    p = p.replace(/^[\s.,;]+|[\s.,;]+$/g, "");
    if (p.length >= 3 && !/^\d+$/.test(p)) out.push(p);
  }
  return out.slice(0, 5);
}

const EJEMPLOS = "• «arma un 11 de LaLiga con máxima química»\n"
  + "• «equipo barato de Argentina bajo 500k»\n"
  + "• «un 4-3-3 femenino de máxima media»\n"
  + "• «pon a Mbappé de delantero» · «quita al portero»\n"
  + "• «compara a Messi y Haaland» · «arma un equipo con Yamal»\n"
  + "• «media 90 con 4 de la Premier» · «cambia a 4-4-2»";
const AYUDA = "¡Hola! 😊 Soy tu DT. Dime lo que quieras y te armo el equipo. Por ejemplo:\n" + EJEMPLOS;

/**
 * Traduce una frase a un plan de herramientas. Devuelve
 * { tipo, tools: [[nombre, input], ...], texto?, ctx? }.
 */
// Acciones de la app que el DT puede disparar por su nombre (abren una pantalla
// o botón). app.js las ejecuta al ver `plan.ui`. El texto (`t`) llega normalizado
// (minúsculas, sin tildes), así que los patrones van sin acentos.
const _ACCIONES_UI = [
  { ui: "chollos", re: /\bchollos?\b|\bgangas?\b|mucha\s+media\s+por\s+poco/, txt: "💎 Te muestro los mejores chollos del mercado." },
  { ui: "dcp", re: /\b(dcp|desafios?|challenges?)\b|sbc\s+(del\s+juego|activos?)/, txt: "🗂️ Abro el Ayudante de DCP (desafíos activos y cuánto ahorras con tus cartas)." },
  { ui: "optpos", re: /reordena\w*|optimiza\w*\s+.*posicion|mejor\s+orden|quimica\s+sin\s+cambiar/, txt: "🔀 Reordeno tu once para máxima química, sin cambiar jugadores." },
  { ui: "sugform", re: /suger\w*.*formaci|mejor\s+formaci|que\s+formacion|recomienda\w*.*formaci|mejor\s+esquema/, txt: "🎯 Pruebo todas las formaciones y te recomiendo la mejor." },
  { ui: "3d", re: /\b3\s*d\b|tres\s+dimensiones|vista\s+de\s+estadio|cartas?\s+de\s+pie/, txt: "🎥 Cambio a la vista 3D." },
  { ui: "export", re: /export\w*|\bpng\b|(imagen|foto)\s+del\s+equipo|(guarda\w*|descarga\w*|comparte|compartir)\s+.*(imagen|png|foto)/, txt: "🖼️ Exporto tu equipo como imagen (PNG)." },
  { ui: "club", re: /\bmi\s+club\b|mis\s+cartas|mi\s+inventario|mis\s+jugadores/, txt: "🏛️ Abro Mi club (tus cartas y su valor)." },
  { ui: "evolucion", re: /evolucion|valor\s+.*equipo|como\s+(sube|cambia)\s+el\s+valor/, txt: "📈 Te muestro la evolución del valor de tu equipo." },
  { ui: "equipo", re: /estadisticas?\s+.*equipo|panel\s+.*equipo|medias?\s+por\s+linea/, txt: "📊 Abro las estadísticas del equipo." },
  { ui: "undo", re: /\b(deshacer|deshaz|undo)\b/, txt: "↶ Deshago el último cambio." },
  { ui: "redo", re: /\b(rehacer|rehaz|redo)\b/, txt: "↷ Rehago el cambio." },
];

export function interpretar(texto, ligas, naciones, formaciones, clubes = null, esJugador = null) {
  const t = _norm(texto);
  if (!t) return { tipo: "ayuda", tools: [], texto: AYUDA };

  // -- cortesias (frase corta con agradecimiento) --
  if (t.split(" ").length <= 3 && /\b(gracias|thanks|thank you|perfecto|genial|excelente|buenisimo|crack|va|dale)\b/.test(t)) {
    return { tipo: "ayuda", tools: [], texto: "¡De nada! 🤗 ¿Quieres que ajuste algo más del equipo?" };
  }
  // -- saludo / ayuda --
  if (/^(hola|buenas|hey|holi|que tal|ayuda|help|\?+|que puedes hacer\??|que sabes hacer\??)$/.test(t)) {
    return { tipo: "ayuda", tools: [], texto: AYUDA };
  }

  // -- acciones de la app (abrir chollos/DCP/3D/export/mi club/...) desde el chat.
  // Solo si NO es una petición clara de "armar" (para no pisar "arma con mi club"). --
  if (!/\b(arma|armar|monta|montar|crea|crear|hazme|forma|construye)\b/.test(t)) {
    for (const a of _ACCIONES_UI) {
      if (a.re.test(t)) return { tipo: "ui", tools: [], ui: a.ui, texto: a.txt };
    }
  }

  // -- comparar --
  const cmp = t.match(/compara(?:r)?\s+(?:a\s+)?(.+?)\s+(?:y|con|vs|versus|contra|o)\s+(.+)/);
  if (cmp) {
    // Usamos el texto ORIGINAL (con tildes/mayusculas) para extraer los nombres.
    const m2 = texto.match(/compara(?:r)?\s+(?:a\s+)?(.+?)\s+(?:y|con|vs|versus|contra|o)\s+(.+)/i);
    const nombres = m2 ? [m2[1].trim(), m2[2].trim()] : [];
    return { tipo: "comparar", tools: [["comparar_jugadores", { jugadores: nombres }]] };
  }

  // -- ver ficha / precio de un jugador --  "cuánto vale X", "ficha de X"
  const fichaM = texto.match(/(?:cu[aá]nto vale|precio de|ficha de|info de|informaci[oó]n de|mu[eé]strame a|qui[eé]n es|dato de)\s+(?:a\s+)?(.+)/i);
  if (fichaM) {
    const nom = fichaM[1].trim().replace(/[?.!¿]+$/g, "").trim();
    if (esJugador && esJugador(nom)) return { tipo: "ficha", tools: [["ver_ficha", { jugador: nom }]] };
  }

  // -- marcar una carta como MÍA (Mi club) --  "marca a X como mía", "tengo a X"
  const marcaM = texto.match(/(?:marca(?:r)?|agrega(?:r)?|a[ñn]ade|suma|pon)\s+(?:a\s+)?(.+?)\s+(?:a mi club|a mis cartas|como m[ií][ao])/i)
    || texto.match(/^\s*(?:ya\s+)?tengo a\s+(.+)/i);
  if (marcaM) {
    const nom = marcaM[1].trim().replace(/[?.!¿]+$/g, "").trim();
    if (esJugador && esJugador(nom)) return { tipo: "marcar", tools: [["marcar_mia", { jugador: nom }]] };
  }

  // -- vaciar el equipo --  "borra el equipo", "empieza de cero"
  if ((/\b(vacia|vaciar|limpia|limpiar|borra|borrar|reinicia|reiniciar|quita a todos|saca a todos)\b/.test(t)
        && /\b(equipo|cancha|todo|todos|plantilla|once|11)\b/.test(t))
      || /empie[cz]a de cero|empezar de cero|desde cero/.test(t)) {
    return { tipo: "vaciar", tools: [["vaciar_equipo", {}]] };
  }

  const genero = _buscarGenero(t);
  const formacion = _buscarFormacion(t, formaciones);

  // -- poner jugador --  "pon a X en/de POS"
  if (/^\s*(pon|mete|coloca|anade|agrega)\b/.test(t)) {
    const m = texto.match(/(?:pon|mete|coloca|añade|agrega|quiero a|pon a)\s+(?:a\s+)?(.+?)(?:\s+(?:en|de|como)\s+(.+))?$/i);
    const nombre = (m && m[1] ? m[1].trim() : "").trim();
    const et = (m && m[2]) ? _etiquetaPosicion(_norm(m[2])) : _etiquetaPosicion(t);
    const nnorm = _norm(nombre);
    // 'pon UN delantero': es un ROL, no un jugador concreto -> rellenar/mejorar la casilla.
    const esRol = /^(un|una|unos|unas|otro|otra|el|la|los|las)\b/.test(nnorm) || _posBuscar(nnorm) !== null;
    if (esRol) {
      const et2 = et || _etiquetaPosicion(nnorm);
      if (et2) return { tipo: "mejorar", tools: [["sustituir_mejor", { casilla: et2 }]] };
      const pos = _posBuscar(nnorm);
      return { tipo: "buscar", tools: [["buscar_jugadores", pos ? { posicion: pos, limite: 8 } : { limite: 8 }]] };
    }
    if (nombre && et) {
      return { tipo: "poner", tools: [["poner_jugador", { jugador: nombre, casilla: et }]] };
    }
    if (nombre) {
      return {
        tipo: "poner_incompleto", tools: [],
        texto: `¿En qué posición quieres a ${nombre}? 🤔 (p. ej. «pon a ${nombre} de delantero»)`,
      };
    }
  }

  // -- quitar --
  if (/^\s*(quita|saca|elimina|borra)\b/.test(t)) {
    const et = _etiquetaPosicion(t);
    if (et) return { tipo: "quitar", tools: [["quitar_jugador", { casilla: et }]] };
  }

  // -- subir la media al menor coste --
  if (/sub[ei].*media|mejora.*(?:la )?media|mas media|\+ ?1 de media|media (?:mas )?alta barat/.test(t)) {
    const obj = _buscarMinMedia(t);
    return { tipo: "mejorar", tools: [["subir_media", obj ? { objetivo_media: obj } : {}]] };
  }

  // -- justificar por que juega un jugador --
  if (/por que juega|por que (?:esta|pusiste|eligi)|justifica|por que ese/.test(t)) {
    const et = _etiquetaPosicion(t);
    if (et) return { tipo: "explicar", tools: [["justificar_casilla", { casilla: et }]] };
  }

  // -- mejorar al PEOR ('saca al peor y mete un crack') --
  if (t.includes("peor") && /\b(mejora|optimiza|sube|arregla|saca|cambia|sustituy|mete|reemplaza)\b/.test(t)) {
    return { tipo: "mejorar", tools: [["sustituir_mejor", { casilla: "peor" }]] };
  }

  // -- mejorar / sustituir --
  if (/\b(mejora|optimiza|sube|arregla)\b/.test(t)) {
    const et = _etiquetaPosicion(t);
    if (et && !/\b(equipo|todo|quimica|11|once)\b/.test(t)) {
      return { tipo: "mejorar", tools: [["sustituir_mejor", { casilla: et }]] };
    }
    return { tipo: "sugerir", tools: [["sugerir_mejoras", {}]] };
  }
  if (/\b(como (?:lo )?mejoro|que (?:cambio|mejoro)|puntos debiles|debilidades|peor jugador|analiza)\b/.test(t)) {
    return { tipo: "sugerir", tools: [["sugerir_mejoras", {}]] };
  }
  if (/explica.*(quimica|equipo)|por que.*quimica|de donde.*quimica|desglos|como llego a 33|como voy de quimica|cuanta quimica|que quimica tengo|mi quimica/.test(t)) {
    return { tipo: "explicar", tools: [["explicar_quimica", {}]] };
  }

  // -- cambiar formacion (sola, sin pedir armar) --
  if (formacion && /\b(cambia|cambiar|formacion|ponme en|pasa a|juega en)\b/.test(t)
    && !["arma", "hazme", "monta", "crea", "dame", "quiero un", "equipo", "11", "once", "alineacion"].some((p) => t.includes(p))) {
    return { tipo: "formacion", tools: [["cambiar_formacion", { formacion }]] };
  }

  // -- buscar --
  if (/^\s*(busca|muestra|muestrame|dame jugadores|lista|encuentra)\b/.test(t) && !t.includes("equipo")) {
    const inp = { limite: 8 };
    const pos = _posBuscar(t);
    if (pos) inp.posicion = pos;
    return { tipo: "buscar", tools: [["buscar_jugadores", inp]] };
  }

  // -- armar (intencion por defecto) --
  // Los nombres a mantener/excluir van al final ('alrededor de X', 'excluye a X').
  // Se extraen ANTES y se recorta el texto por ahi para detectar liga/nacion/club.
  const mm = texto.match(/alrededor de\s+(.+)$/i);
  const mantener = mm ? _nombres(mm[1]) : [];
  const me = texto.match(/(?:excluye a|excluir a|que no juegue|sin contar a|quita del equipo a)\s+(.+)$/i);
  const excluir = me ? _nombres(me[1]) : [];
  const cortes = [texto.length];
  if (mm) cortes.push(mm.index);
  if (me) cortes.push(me.index);
  const corte = Math.min(...cortes);
  const tFiltros = _norm(texto.slice(0, corte));

  // 'con X' -> mantener a X, PERO solo si X es un jugador REAL (validado con el
  // indice de nombres): asi 'con Yamal' guarda a Yamal, y 'con maxima quimica'
  // o 'con 4 de la premier' NO se confunden con nombres. No recorta tFiltros (el
  // 'con' es demasiado comun para cortar la deteccion de liga/nacion).
  if (esJugador) {
    const mc = texto.match(/\bcon\s+([^.,;]+)$/i);
    if (mc) {
      for (const nm of _nombres(mc[1])) {
        if (esJugador(nm) && !mantener.includes(nm)) mantener.push(nm);
      }
    }
  }

  const liga = _buscarLiga(tFiltros, ligas);
  const nacion = _buscarNacion(tFiltros, naciones);
  const club = _buscarClub(tFiltros, clubes || []);
  const presupuesto = _buscarPresupuesto(t);
  const objetivo = _buscarObjetivo(t);
  const minMedia = _buscarMinMedia(t);
  const minQuimica = _buscarMinQuimica(t);

  const esArmar = _PAL_ARMAR.some((p) => t.includes(p)) || liga || nacion || club
    || presupuesto || minMedia || genero || formacion || mantener.length || excluir.length;
  if (!esArmar) {
    return {
      tipo: "desconocido", tools: [],
      texto: "Uy, no entendí bien eso 🤔. Yo armo y ajusto tu equipo. "
        + "Prueba pidiéndome algo así:\n" + EJEMPLOS,
    };
  }

  const tools = [];
  if (genero || presupuesto) {
    const cfg = {};
    if (genero) cfg.genero = genero;
    tools.push(["configurar_pool", cfg]);
  }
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
    if (mantener.length) inp.mantener = mantener;
    if (excluir.length) inp.excluir = excluir;
    if (/\b(negociables?|comprables?|que se pued[ae]n? comprar|del mercado)\b/.test(t)) inp.solo_negociables = true;
    if (/\bmi club\b|\bmis cartas\b|con lo que tengo|que ya tengo|\bmi inventario\b/.test(t)) inp.solo_mi_club = true;
    tools.push(["armar", inp]);
    tipo = "armar";
  }

  return {
    tipo, tools,
    ctx: { liga, nacion, club, genero, presupuesto, objetivo, min_media: minMedia },
  };
}
