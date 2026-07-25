"use strict";

// ---------- helpers ----------
// Puerto a Capacitor/navegador puro: no hay servidor de red local que
// autenticar (sin TOKEN/?k=) ni backend HTTP. `api()` llama directo a las
// funciones de apiLocal.js (mismos nombres de metodo, mismos parametros que
// antes viajaban en el body de POST /api).
import * as apiLocal from "./js/apiLocal.js";

async function api(method, params = {}) {
  const fn = apiLocal[method];
  if (typeof fn !== "function") throw new Error(`Método no disponible en modo local: ${method}`);
  return fn(params);
}
const $ = (s) => document.querySelector(s);
const el = (html) => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstChild; };
// El seed.json trae imagen_url (carta real de FUT.GG) ya resuelta en cada
// jugador serializado como `.img` (ver presenter.js). Si un jugador no tuviera
// foto, la UI cae a una silueta/icono simple (ver css .no-img).
const imgUrl = (j) => (j && j.img) || null;
const PLACEHOLDER_IMG = "data:image/svg+xml;utf8," + encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="12" fill="#283044"/><circle cx="50" cy="38" r="18" fill="#576079"/><path d="M20 88c0-19 13-32 30-32s30 13 30 32z" fill="#576079"/></svg>'
);
function imgOr(url) { return url || PLACEHOLDER_IMG; }
const ovrClass = (m) => m >= 90 ? "ovr-oro" : (m >= 80 ? "ovr-plata" : "ovr-bronce");
const stars = (n) => "★".repeat(n || 0) + "☆".repeat(5 - (n || 0));
// Cuenta animada de un número (deleite): de su valor actual al destino, ease-out.
function animarNumero(el, destino, dur = 380) {
  destino = Math.round(destino || 0);
  const ini = parseInt(el.textContent, 10);
  if (!isFinite(ini) || ini === destino) { el.textContent = destino; return; }
  const t0 = performance.now(); const tok = (el._anim = (el._anim || 0) + 1);
  const paso = (t) => {
    if (el._anim !== tok) return;
    const p = Math.min(1, (t - t0) / dur);
    el.textContent = Math.round(ini + (destino - ini) * (1 - Math.pow(1 - p, 3)));
    if (p < 1) requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
  // Red de seguridad: si rAF no corre (pestaña en segundo plano), fijar el valor final.
  clearTimeout(el._animT); el._animT = setTimeout(() => { if (el._anim === tok) el.textContent = destino; }, dur + 80);
}
// Icono por PlayStyle (glifo distintivo; los iconos oficiales de EA no son accesibles).
const PS_ICON = {
  "Finesse Shot": "🎯", "Power Shot": "💥", "Chip Shot": "🥄", "Low Driven": "🚀",
  "Dead Ball": "⚽", "Trivela": "🌀", "Power Header": "💪", "Precision Header": "🥅",
  "Acrobatic": "🤸", "Aerial": "🦅", "Aerial Fortress": "🧤", "Anticipate": "👀",
  "Block": "🧱", "Bruiser": "🏋️", "Cross Claimer": "🙌", "Deflector": "🪃",
  "Enforcer": "👮", "Far Reach": "🫳", "Far Throw": "🤾", "First Touch": "👆",
  "Flair": "✨", "Footwork": "🕺", "Game Changer": "🔥", "Incisive Pass": "🔪",
  "Intercept": "✋", "Inventive": "💡", "Jockey": "🚧", "Long Ball": "🏹",
  "Long Throw": "🎳", "Pinged Pass": "📍", "Press Proven": "🏃", "Quick Step": "👟",
  "Rapid": "⚡", "Relentless": "♾️", "Rush Out": "🏃‍♂️", "Slide Tackle": "🦵",
  "Technical": "🎛️", "Tiki Taka": "🔄", "Trickster": "🎩", "Whipped Pass": "🌪️",
};
const psIcon = (p) => PS_ICON[p] || "•";
const psSlug = (p) => p.toLowerCase().replace(/\s+/g, "-");
// Logo real del PlayStyle si existe el archivo (img/playstyles/<slug>.png); si no,
// cae al emoji. Coloca los PNG oficiales en esa carpeta y aparecen automáticamente.
const psLogo = (p, cls = "") => `<img class="ps-logo ${cls}" src="img/playstyles/${psSlug(p)}.png" data-emoji="${psIcon(p)}" alt="">`;
function wirePsLogos(root) {
  if (!root) return;
  root.querySelectorAll("img.ps-logo").forEach(img => img.addEventListener("error", () => {
    const s = document.createElement("span"); s.className = "ps-ic"; s.textContent = img.dataset.emoji || "•";
    img.replaceWith(s);
  }, { once: true }));
}
function toast(msg, tipo = "") {
  const t = $("#toast"); t.textContent = msg;
  t.className = "toast" + (tipo ? " " + tipo : "");   // muestra (quita 'hidden') + severidad
  t.setAttribute("role", tipo === "error" ? "alert" : "status");
  clearTimeout(t._t); t._t = setTimeout(() => t.classList.add("hidden"), 2600);
}
// NOTA DE PUERTO: sin backend de red, los datos (jugadores/precios) son el
// seed offline bundleado con la app; no hay "edad" de precios que mostrar
// (ver NO_HACER.md: futgg_client.py / actualizar_datos no se portaron).
function pintarFuente(_fecha) {
  const f = $("#fuente-precios");
  f.textContent = "💾 Datos incluidos en la app (offline)";
  f.classList.remove("viejo");
  f.title = "Catálogo de jugadores incluido en la app (seed offline); no requiere conexión.";
}

const state = { formacion: null, genero: "mixto", objetivo: "equilibrado", presupuesto: null, soloNegociables: false, soloMiClub: false, asignacion: {}, formDefs: {}, buscarT: null, historial: [], futuro: [], chat: [], fijados: new Set(), excluidos: new Set(), _armSeq: 0, comparar: [], filtroPS: "", tresD: true, armado: null };

// ---------- init ----------
async function init() {
  await apiLocal.cargarSeed();   // carga www/data/seed.json en memoria (client-side)
  const est = await api("estado");
  $("#estado").innerHTML = `${est.origen} · ${est.num} jugadores`;
  pintarFuente(est.fecha);
  state.ligas = est.ligas || [];
  state.naciones = est.naciones || [];

  // formaciones
  const forms = await api("formaciones");
  const sel = $("#sel-formacion");
  forms.forEach(f => { state.formDefs[f.clave] = f; sel.appendChild(el(`<option value="${f.clave}">${f.nombre}</option>`)); });
  state.formacion = est.formacion_default;
  sel.value = state.formacion;
  // El presupuesto por defecto vive en el HTML (option[selected]); se lee de ahí para
  // que marcado y estado no puedan desincronizarse.
  state.presupuesto = +$("#sel-presupuesto").value || null;

  // filtros
  $("#f-pos").appendChild(el(`<option value="">Posición</option>`));
  est.posiciones.forEach(p => $("#f-pos").appendChild(el(`<option value="${p}">${p}</option>`)));
  construirFiltroPS(est.playstyles);
  state.ligas.forEach(l => { const o = document.createElement("option"); o.value = l; $("#dl-ligas").appendChild(o); });
  state.naciones.forEach(n => { const o = document.createElement("option"); o.value = n; $("#dl-naciones").appendChild(o); });

  wireEventos();
  await cargarLista();
  await armarOptimo();
  registrarValor();   // instantánea del valor del equipo para la evolución en el tiempo
  if (state.tresD) aplicar3D(true);   // 3D por defecto + animación de "ponerse de pie"
  try {
    const yaOnboarded = ("; " + document.cookie).split("; ts_onboarded=").pop().split(";")[0];
    if (yaOnboarded !== "1") {
      abrirOnboarding();
      const expira = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toUTCString();
      document.cookie = `ts_onboarded=1; expires=${expira}; path=/; SameSite=Lax`;
    }
  } catch { /* sin cookies: sin onboarding automático */ }
  autoActualizar();   // no-op sin backend de red (ver NO_HACER.md)

  // Accesos directos de la PWA (manifest → shortcuts): ?accion=sbc / ?accion=chollos.
  // 'armar' no necesita nada: init() ya arma el once óptimo al cargar.
  try {
    const accion = new URLSearchParams(location.search).get("accion");
    if (accion === "sbc") abrirSBC();
    else if (accion === "dcp") abrirDCP();
    else if (accion === "chollos") abrirChollos();
  } catch { /* sin URLSearchParams: ignorar */ }
}

// ---------- lista de jugadores ----------
// Liga y Nación son campos de texto con autocompletado: resuelven lo escrito al nombre
// EXACTO de la lista (ignorando tildes/mayúsculas); si no coincide, no filtran.
function resolverExacto(v, lista) {
  v = (v || "").trim();
  if (!v) return null;
  const norm = s => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const nv = norm(v);
  return lista.find(x => norm(x) === nv) || null;
}

function filtros() {
  const precio = +$("#f-precio").value;
  return {
    texto: $("#buscar").value || null,
    posicion: $("#f-pos").value || null,
    playstyle: state.filtroPS || null,
    genero: $("#f-gen").value || null,
    liga: resolverExacto($("#f-liga").value, state.ligas),
    nacion: resolverExacto($("#f-nacion").value, state.naciones),
    aceleracion: $("#f-acel").value || null,
    pie_malo_min: +$("#f-pdebil").value || 0,
    filigranas_min: +$("#f-fili").value || 0,
    ps_plus: $("#f-ps-plus").checked,
    media_min: +$("#f-media").value,
    precio_max: precio >= 15000000 ? null : precio,
    orden: $("#f-orden").value, desc: $("#f-orden").value !== "nombre", limite: 140,
  };
}
// Desplegable propio del filtro de PlayStyles (muestra el logo real; si falta, emoji).
function construirFiltroPS(playstyles) {
  const list = $("#f-ps-list");
  list.innerHTML = [`<div class="ps-opt" data-v=""><span class="ps-ic">🎽</span><span>Todos los PlayStyles</span></div>`]
    .concat(playstyles.map(p => `<div class="ps-opt" data-v="${p}">${psLogo(p)}<span>${p}</span></div>`)).join("");
  wirePsLogos(list);
  list.querySelectorAll(".ps-opt").forEach(o => o.addEventListener("click", (e) => {
    e.stopPropagation(); seleccionarFiltroPS(o.dataset.v);
  }));
  $("#f-ps-btn").addEventListener("click", (e) => { e.stopPropagation(); list.classList.toggle("hidden"); });
  document.addEventListener("click", () => list.classList.add("hidden"));
}
function seleccionarFiltroPS(v) {
  state.filtroPS = v;
  const lbl = $("#f-ps-btn .ps-lbl");
  lbl.innerHTML = v ? (psLogo(v, "sm") + `<span>${v}</span>`) : "Todos los PlayStyles";
  wirePsLogos(lbl);
  $("#f-ps-list").classList.add("hidden");
  cargarLista();
}

async function cargarLista() {
  const f = filtros();
  const js = await api("jugadores", f);
  $("#lista-count").textContent = js.length;
  const cont = $("#lista"); cont.innerHTML = "";
  const texto = (f.texto || "").trim();
  if (!js.length) {   // estado vacío (con "¿quisiste decir…?" si hay búsqueda)
    let sug = "";
    if (texto) {
      const cand = await api("sugerir_nombre", { texto });
      if (cand) sug = `<div class="lista-sug">¿Quisiste decir <button class="linkish" id="usar-sug">${_esc(cand)}</button>?</div>`;
    }
    cont.innerHTML = `<div class="lista-vacia">🔍 Sin jugadores${texto ? " para “" + _esc(texto) + "”" : " con estos filtros"}.
      ${sug}
      <button class="btn" id="limpiar-filtros">Limpiar filtros</button></div>`;
    const bu = $("#usar-sug"); if (bu) bu.addEventListener("click", () => { $("#buscar").value = bu.textContent; cargarLista(); });
    $("#limpiar-filtros").addEventListener("click", limpiarFiltros);
    return;
  }
  js.forEach(j => cont.appendChild(chip(j, texto)));
}
function limpiarFiltros() {
  $("#buscar").value = "";
  // Incluye los filtros avanzados: si no, el estado vacío no se podía vaciar del todo.
  ["#f-pos", "#f-gen", "#f-liga", "#f-nacion", "#f-acel", "#f-fili", "#f-pdebil"].forEach(s => {
    const e = $(s); if (e) e.value = "";
  });
  const psPlus = $("#f-ps-plus"); if (psPlus) psPlus.checked = false;
  $("#f-media").value = 0; $("#f-media-val").textContent = "0";
  $("#f-precio").value = 15000000; $("#f-precio-val").textContent = "∞";
  state.filtroPS = "";
  const psLbl = $("#f-ps-btn .ps-lbl"); if (psLbl) psLbl.textContent = "Todos los PlayStyles";
  cargarLista();
}
// Resalta con <mark> la parte del nombre que casó con la búsqueda (usa _esc, ya definido más abajo).
function _sinAc(s) { return String(s || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, ""); }
function _resaltar(nombre, q) {
  q = (q || "").trim();
  const nn = _sinAc(nombre), qq = _sinAc(q);
  if (!qq || nn.length !== nombre.length) return _esc(nombre);   // solo si el mapeo es 1:1
  const i = nn.indexOf(qq);
  if (i < 0) return _esc(nombre);
  return _esc(nombre.slice(0, i)) + "<mark>" + _esc(nombre.slice(i, i + qq.length)) + "</mark>" + _esc(nombre.slice(i + qq.length));
}
function chip(j, q) {
  const badge = j.icono ? `<span class="badge ico">ICON</span>` : (j.heroe ? `<span class="badge hero">HERO</span>` : "");
  const c = el(`<div class="chip" draggable="true" data-id="${j.id}">
      <span class="chip-ovr ${ovrClass(j.media)}">${j.media}</span>
      <img src="${imgOr(j.img)}" loading="lazy" alt="">
      <div class="chip-info">
        <div class="chip-nombre">${_resaltar(j.nombre, q)}</div>
        <div class="chip-sub"><span class="chip-pos">${j.posicion}</span>${badge}<span>${(j.club || j.nacion || "")}</span></div>
      </div>
      <span class="chip-precio">${j.precio ? j.precio_txt.replace(" monedas", "") : "—"}</span>
      <button class="chip-place" title="Colocar en una casilla (sin arrastrar)" aria-label="Colocar">＋</button>
      <button class="chip-star ${j.mio ? "on" : ""}" title="Marcar como tuya (Mi club)">${j.mio ? "★" : "☆"}</button>
    </div>`);
  c.querySelector(".chip-place").addEventListener("click", (e) => { e.stopPropagation(); armarColocar(j.id); });
  c.querySelector(".chip-star").addEventListener("click", async (e) => {
    e.stopPropagation();
    const st = e.target; const nuevo = !st.classList.contains("on");
    await api("marcar_mio", { id: j.id, mio: nuevo });
    st.classList.toggle("on", nuevo); st.textContent = nuevo ? "★" : "☆"; j.mio = nuevo;
  });
  c.addEventListener("click", () => verFicha(j.id));
  c.addEventListener("dragstart", (e) => {
    e.dataTransfer.setData("text/plain", JSON.stringify({ src: "lista", id: j.id }));
    e.dataTransfer.effectAllowed = "copyMove"; c.classList.add("dragging");
  });
  c.addEventListener("dragend", () => c.classList.remove("dragging"));
  return c;
}

// ---------- colocar sin arrastrar (táctil / teclado / accesible) ----------
function armarColocar(id) {
  if (state.armado === id) return desarmarColocar();   // toca de nuevo = cancelar
  state.armado = id;
  document.querySelectorAll("#lista .chip.armado").forEach(c => c.classList.remove("armado"));
  const chip = document.querySelector(`#lista .chip[data-id="${CSS.escape(id)}"]`);
  if (chip) chip.classList.add("armado");
  document.body.classList.add("modo-colocar");
  toast("🫳 Toca una casilla para colocar al jugador (Esc para cancelar)");
}
function desarmarColocar() {
  state.armado = null;
  document.querySelectorAll("#lista .chip.armado").forEach(c => c.classList.remove("armado"));
  document.body.classList.remove("modo-colocar");
}

// ---------- campo ----------
async function armarOptimo() {
  $("#btn-armar").disabled = true; $("#btn-armar").textContent = "⏳ Armando…";
  registrar();
  const seq = ++state._armSeq;   // secuencia: solo la última petición aplica su render
  try {
    const fijados = {};
    state.fijados.forEach(i => { if (state.asignacion[i]) fijados[i] = state.asignacion[i]; });
    const ev = await api("armar", {
      formacion: state.formacion, objetivo: state.objetivo,
      genero: state.genero === "mixto" ? null : state.genero,
      presupuesto: state.presupuesto, solo_negociables: state.soloNegociables,
      solo_mi_club: state.soloMiClub, fijados, excluidos: [...state.excluidos],
    });
    if (seq !== state._armSeq) return;   // llegó una respuesta más nueva; descartar esta
    aplicarEval(ev);
    if (state.presupuesto && ev.dentro_presupuesto === false)
      toast("⚠️ No se pudo bajar del presupuesto — este es el equipo más barato posible", "warn");
  } finally { $("#btn-armar").disabled = false; $("#btn-armar").textContent = "⚡ Armar óptimo"; }
}
async function reevaluar() {
  // Una edición manual (colocar, quitar, deshacer/rehacer) manda sobre un "armar
  // óptimo" que siga en vuelo: al invalidar la secuencia, su respuesta se descarta
  // en vez de pisar el cambio del usuario.
  ++state._armSeq;
  const ev = await api("evaluar", { formacion: state.formacion, asignacion: state.asignacion });
  aplicarEval(ev);
}
function aplicarEval(ev) {
  // En movimientos manuales, state.asignacion ya está mutado; usa el snapshot previo.
  const antes = state._asigPrev || { ...state.asignacion };
  state._asigPrev = null;
  state.ev = ev;
  state.asignacion = {};
  state.slotAttrs = {};
  ev.slots.forEach(s => {
    state.asignacion[s.i] = s.jugador ? s.jugador.id : null;
    state.slotAttrs[s.i] = s.jugador ? { club: s.jugador.club, liga: s.jugador.liga, nacion: s.jugador.nacion } : null;
  });
  const cambiados = ev.slots
    .filter(s => (antes[s.i] || null) !== (s.jugador ? s.jugador.id : null))
    .map(s => s.i);
  renderCampo(ev);
  renderTotales(ev);
  renderCoach(ev);
  // Perf: en estrecho con el cajón cerrado no hace falta regenerar el panel (radar,
  // etc.); se regenera al abrirlo con 📊 Equipo.
  if (!esEstrecho() || $("#detalle").classList.contains("abierto")) renderEquipo(ev);
  // Resaltar cambios puntuales (no un re-armado completo del 11).
  if (cambiados.length && cambiados.length <= 4) {
    cambiados.forEach(i => {
      const sl = $(`#campo .slot[data-slot="${i}"]`);
      if (sl) { sl.classList.add("cambiado"); setTimeout(() => sl.classList.remove("cambiado"), 1300); }
    });
  }
}
function chemHtml(q) {
  const d = (on) => `<span class="diamond${on ? " on" : ""}"></span>`;
  return `<div class="chem" data-q="${q}">${d(q >= 1)}${d(q >= 2)}${d(q >= 3)}</div>`;
}
function renderCampo(ev) {
  if (state._formRender !== ev.formacion) { state.fijados.clear(); state._formRender = ev.formacion; }
  const def = state.formDefs[ev.formacion];
  const campo = $("#campo"); campo.innerHTML = "";
  ev.slots.forEach(s => {
    const co = def.slots[s.i];
    const j = s.jugador;
    const fijado = state.fijados.has(s.i) && j;
    const slot = el(`<div class="slot ${j ? "" : "vacio"} ${s.fuera_de_posicion ? "fuera" : ""} ${fijado ? "fijado" : ""}" data-slot="${s.i}"
        style="left:${co.x * 100}%;top:${co.y * 100}%">
        <div class="slot-lbl">${s.etiqueta}</div>
        <div class="slot-card ${j ? "slot-drag" : ""}" ${j ? 'draggable="true"' : ""}>
          ${j ? `<img src="${imgOr(imgUrl(j))}" alt="">` : ""}
          ${j ? chemHtml(s.quimica) : ""}
          ${j ? `<button class="slot-lock ${fijado ? "on" : ""}" title="${fijado ? "Fijado: se mantiene al re-armar" : "Fijar para mantenerlo al re-armar"}">📌</button>` : ""}
        </div></div>`);
    const card = slot.querySelector(".slot-card");
    if (j) { card.title = tituloQuimica(s); }
    const lock = slot.querySelector(".slot-lock");
    if (lock) lock.addEventListener("click", (e) => {
      e.stopPropagation();
      if (state.fijados.has(s.i)) state.fijados.delete(s.i); else state.fijados.add(s.i);
      slot.classList.toggle("fijado"); lock.classList.toggle("on");
    });
    slot.addEventListener("mouseenter", () => resaltarComparte(s));
    slot.addEventListener("mouseleave", quitarResalte);
    // drop target
    slot.addEventListener("dragover", (e) => { e.preventDefault(); slot.classList.add("dragover"); });
    slot.addEventListener("dragleave", () => slot.classList.remove("dragover"));
    slot.addEventListener("drop", (e) => {
      e.preventDefault(); slot.classList.remove("dragover");
      let d; try { d = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { return; }
      if (d.src === "lista") colocar(s.i, d.id);
      else if (d.src === "slot") intercambiar(+d.slot, s.i);
    });
    slot.addEventListener("click", () => verSlot(s.i, j ? j.id : null));
    if (j) {
      slot.addEventListener("dblclick", () => { registrar(); state._asigPrev = { ...state.asignacion }; state.asignacion[s.i] = null; reevaluar(); });
      card.addEventListener("dragstart", (e) => {
        e.dataTransfer.setData("text/plain", JSON.stringify({ src: "slot", slot: s.i, id: j.id }));
        e.dataTransfer.effectAllowed = "move";
      });
    }
    campo.appendChild(slot);
  });
}
// ---------- cancha 3D: cartas de pie (vista de estadio) ----------
function aplicar3D(animar) {
  const campo = $("#campo");
  campo.classList.toggle("tresd", state.tresD);
  $("#btn-3d").classList.toggle("on", state.tresD);
  if (state.tresD && animar) {
    campo.classList.add("just3d");             // dispara la animación de "ponerse de pie"
    clearTimeout(state._t3d);
    state._t3d = setTimeout(() => campo.classList.remove("just3d"), 700);
  }
}
function toggle3D() {
  state.tresD = !state.tresD;
  aplicar3D(true);
  if (state.tresD) toast("🎥 Cancha en 3D");
}

// ---------- química: explicación (#2/#3) ----------
function tituloQuimica(s) {
  if (!s.jugador) return "";
  if (s.fuera_de_posicion) return "Fuera de posición → química 0 (no cuenta)";
  const partes = (s.motivos || []).map(x => {
    if (x.tipo === "icono") return "Icono → +3 (comodín de liga)";
    if (x.tipo === "heroe") return "Héroe → +3";
    return `${x.nombre} ×${x.cuenta} → +${x.pts}`;
  });
  return `Química ${s.quimica}/3` + (partes.length ? " · " + partes.join(" · ") : "");
}
function resaltarComparte(s) {
  const a = s.jugador ? state.slotAttrs[s.i] : null;
  if (!a) return;
  document.querySelectorAll("#campo .slot").forEach(elSlot => {
    const i = +elSlot.dataset.slot;
    const b = state.slotAttrs[i];
    if (i === s.i || !b) return;
    if ((a.club && a.club === b.club) || (a.liga && a.liga === b.liga) || (a.nacion && a.nacion === b.nacion))
      elSlot.classList.add("comparte");
  });
}
function quitarResalte() {
  document.querySelectorAll("#campo .slot.comparte").forEach(e => e.classList.remove("comparte"));
}
function verQuimica() {
  const ev = state.ev; if (!ev) return;
  const t = ev.quimica_tallies || {};
  const sec = (titulo, arr) => {
    if (!arr || !arr.length) return "";
    const rows = arr.slice(0, 8).map(x => {
      const clase = x.pts >= 3 ? "max" : (x.pts > 0 ? "ok" : "");
      return `<div class="q-row ${clase}"><span class="q-n">${x.nombre}</span><b>×${x.cuenta}</b><span class="q-pts">${x.pts ? "+" + x.pts : "—"}</span></div>`;
    }).join("");
    return `<div class="det-sec-t">${titulo}</div><div class="q-list">${rows}</div>`;
  };
  $("#detalle").innerHTML = `<div class="detalle">${cerrarBtn()}
    <div class="det-sec-t">🧪 Química ${ev.quimica_total}/33 · cómo se compone</div>
    <p style="color:var(--txt-mut);font-size:11.5px;margin:2px 0 8px">Umbrales — Liga 3/5/8 · Nación 2/5/8 · Club 2/4/7. Los verdes ya suman.</p>
    ${sec("Ligas", t.liga)}${sec("Naciones", t.nacion)}${sec("Clubes", t.club)}
  </div>`;
  abrirDetalle();
}

function colocar(slot, id) {
  registrar();
  state._asigPrev = { ...state.asignacion };
  for (const k in state.asignacion) if (state.asignacion[k] === id) state.asignacion[k] = null;
  state.asignacion[slot] = id;
  reevaluar();
}
function intercambiar(a, b) {
  registrar();
  state._asigPrev = { ...state.asignacion };
  const t = state.asignacion[a]; state.asignacion[a] = state.asignacion[b]; state.asignacion[b] = t;
  reevaluar();
}
function renderTotales(ev) {
  $("#hud-quimica").textContent = `${ev.quimica_total}/33`;
  animarNumero($("#hud-media"), ev.media_equipo);
  // Media EA (valoración EA del once) — se calcula en backend pero antes no se pintaba.
  const rating = ev.rating_equipo || 0;
  animarNumero($("#hud-rating"), rating);
  $("#hud-rating").style.color = rating ? colorStat(rating) : "";
  animarNumero($("#tot-rating"), rating);
  $("#chem-total").textContent = `${ev.quimica_total}/33`;
  $("#chem-fill").style.width = (ev.quimica_total / 33 * 100) + "%";
  animarNumero($("#tot-media"), ev.media_equipo);
  $("#tot-ocupados").textContent = `${ev.ocupados}/11`;
  // Deleite: celebrar al ALCANZAR la química perfecta (solo al transicionar a 33).
  if (ev.quimica_total === 33 && state._quimicaPrev !== 33) {
    const bar = $("#chem-fill"); bar.classList.remove("pulso33"); void bar.offsetWidth; bar.classList.add("pulso33");
    toast("🎉 ¡Química perfecta 33/33!", "ok");
  }
  state._quimicaPrev = ev.quimica_total;

  // Coste: solo suma jugadores CON precio (los ICON/SBC no tradeables no cuentan).
  const costeStr = ev.con_precio ? ev.coste_txt.replace(" monedas", "") : "—";
  const nota = ev.sin_precio > 0 ? ` (${ev.con_precio}/${ev.ocupados})` : "";
  const tip = ev.sin_precio > 0
    ? `${ev.sin_precio} jugador(es) no tradeable(s) sin precio de mercado — no cuentan en el coste`
    : "";
  $("#hud-coste").textContent = costeStr;
  $("#tot-coste").textContent = costeStr;
  $("#hud-coste-lbl").textContent = "Coste" + nota;
  $("#tot-coste-lbl").textContent = "COSTE TOTAL" + nota;
  $("#hud-coste").title = $("#tot-coste").title = tip;
}

// ---------- coach proactivo (determinista, sin IA) ----------
function renderCoach(ev) {
  const c = $("#coach");
  const vacias = 11 - (ev.ocupados || 0);
  // Con huecos, explicar la CAUSA (pool insuficiente) en vez de ocultarse o decir solo
  // "N vacías". El DT no puede rellenar con cartas que no tienes, así que aquí no va su
  // botón: se dice qué aflojar. (Antes, con 0 ocupados el coach desaparecía y el usuario
  // veía el campo vacío sin ninguna pista de por qué "falla".)
  if (vacias > 0) {
    let causa;
    if (state.soloMiClub)
      causa = "tu <b>Mi club</b> no tiene suficientes cartas — marca más con ★ o desmarca <b>Mi club</b>";
    else if (state.soloNegociables)
      causa = "con <b>solo negociables</b> hay menos de 11 — desmárcalo para usar todas tus cartas";
    else if (state.genero !== "mixto")
      causa = "hay pocos jugadores del género elegido — prueba <b>Mixto</b>";
    else
      causa = "no hay suficientes jugadores para llenar el 11 con estos ajustes";
    c.className = "coach warn";
    c.innerHTML = `<span class="coach-ico">⚠️</span><span class="coach-txt">`
      + `${vacias} ${vacias === 1 ? "casilla vacía" : "casillas vacías"}: ${causa}.</span>`;
    return;
  }
  const fuera = ev.slots.filter(s => s.jugador && s.fuera_de_posicion).length;
  const probs = [];
  if (fuera) probs.push(`${fuera} fuera de posición`);
  if (ev.quimica_total < 33) probs.push(`química ${ev.quimica_total}/33`);
  if (!probs.length) {
    c.className = "coach ok";
    c.innerHTML = `<span class="coach-ico">✅</span><span>Equipo óptimo · química 33/33 · media ${ev.media_equipo}</span>`;
    return;
  }
  c.className = "coach warn";
  c.innerHTML = `<span class="coach-ico">🧠</span><span class="coach-txt">A mejorar: ${probs.join(" · ")}</span>
    <button class="coach-fix">🤖 Pídeselo al DT</button>`;
  c.querySelector(".coach-fix").addEventListener("click", pedirMejora);
}
// NOTA DE PUERTO: la importación de capturas (visión) requería la IA remota de
// Claude y no se portó (ver NO_HACER.md). "Pídeselo al DT" ahora abre el chat
// LOCAL (reglas, sin IA remota) con la misma pregunta.
async function pedirMejora() {
  if ($("#chat").classList.contains("hidden")) await toggleChat();
  $("#chat-text").value = "¿Cómo mejoro mi equipo?";
  enviarChat();
}

// ---------- kit visual de estadísticas (radar + color por valor + medidores) ----------
// Color continuo por valor (0..99): rojo→ámbar→verde. El número SIEMPRE se muestra al
// lado, así el color es refuerzo y no el único canal (accesible).
function colorStat(v) {
  const t = Math.max(0, Math.min(1, ((v || 0) - 40) / 59));
  return `hsl(${Math.round(t * 140)} 70% 47%)`;
}
// Hexágono/radar SVG de los 6 stats (orden PAC,SHO,PAS,DRI,DEF,FIS). Sin librerías.
function radarSVG(stats, { size = 168, color = "var(--accent)" } = {}) {
  const ejes = [["PAC", stats.PAC], ["SHO", stats.SHO], ["PAS", stats.PAS],
                ["DRI", stats.DRI], ["DEF", stats.DEF], ["FIS", stats.FIS]];
  const cx = size / 2, cy = size / 2, R = size / 2 - 20;
  const punto = (i, r) => {
    const a = -Math.PI / 2 + i * Math.PI / 3;
    return [cx + Math.cos(a) * r, cy + Math.sin(a) * r];
  };
  const anillo = (f) => ejes.map((_, i) => punto(i, R * f).map(n => n.toFixed(1)).join(",")).join(" ");
  const rejilla = [0.25, 0.5, 0.75, 1].map(f => `<polygon class="rad-grid" points="${anillo(f)}"/>`).join("");
  const radios = ejes.map((_, i) => { const [x, y] = punto(i, R);
    return `<line class="rad-ax" x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}"/>`; }).join("");
  const forma = ejes.map(([, v], i) => punto(i, R * Math.max(6, Math.min(99, v || 0)) / 99).map(n => n.toFixed(1)).join(",")).join(" ");
  const etiquetas = ejes.map(([k], i) => {
    const [x, y] = punto(i, R + 12);
    const anc = Math.abs(x - cx) < 4 ? "middle" : (x > cx ? "start" : "end");
    return `<text class="rad-lbl" x="${x.toFixed(1)}" y="${(y + 3).toFixed(1)}" text-anchor="${anc}">${k}</text>`;
  }).join("");
  // Las etiquetas se dibujan en R+12 y se anclan start/end, así que sobresalen del
  // lienzo: con viewBox 0 0 size size se recortaban ("SHO" se leía "SHC"). Se le da
  // margen al viewBox en vez de mover el radar.
  return `<svg class="radar" viewBox="-20 -8 ${size + 40} ${size + 16}" width="${size}" height="${size}" aria-hidden="true">
    ${rejilla}${radios}<polygon class="rad-fill" points="${forma}" style="fill:${color};stroke:${color}"/>${etiquetas}</svg>`;
}
// Medidor horizontal etiqueta+barra+valor, coloreado por valor.
function barLinea(label, val) {
  const v = val == null ? 0 : val, txt = val == null ? "—" : val;
  return `<div class="mtr"><span class="mtr-k">${label}</span>
    <span class="mtr-bar"><i style="width:${Math.min(v, 99)}%;background:${colorStat(v)}"></i></span>
    <span class="mtr-v">${txt}</span></div>`;
}
// Anillo (ring gauge) para un valor 0..99; en rojo si `peligro`.
function ringGauge(v, label, peligro) {
  const col = peligro ? "var(--danger)" : colorStat(v);
  return `<div class="ring" style="--v:${Math.min(Math.round(v), 99)};--col:${col}">
    <span class="ring-v">${Math.round(v)}</span><span class="ring-l">${label}</span></div>`;
}
// Píldora de aceleración (traducida + color).
function accelPill(a) {
  const m = { EXPLOSIVE: ["⚡ Explosivo", "var(--accent)"], CONTROLLED: ["🎛️ Controlado", "var(--gold)"], LENGTHY: ["🐢 Largo", "var(--warn)"] };
  const [t, c] = m[a] || [a || "—", "var(--txt-mut)"];
  return `<span class="pill" style="border-color:${c};color:${c}">${t}</span>`;
}

// En ventanas estrechas el panel de detalle es un cajón deslizante que se abre/cierra.
const esEstrecho = () => window.matchMedia("(max-width:960px)").matches;
const abrirDetalle = () => { if (esEstrecho()) $("#detalle").classList.add("abierto"); };
const cerrarBtn = () => `<button class="det-cerrar" title="Cerrar" aria-label="Cerrar">✕</button>`;

// ---------- panel de estadísticas del EQUIPO (vista por defecto de #detalle) ----------
function renderEquipo(ev) {
  const cont = $("#detalle");
  if (!ev || !ev.ocupados) {
    cont.innerHTML = `${cerrarBtn()}<div class="detalle-vacio">Arma tu equipo (⚡ Armar óptimo) o coloca jugadores para ver aquí las estadísticas del once. Haz clic en un jugador para su ficha.</div>`;
    return;
  }
  const es = ev.equipo_stats || {};
  const seis = es.seis || {}, lineas = es.lineas || {}, chem = es.chem_dist || {};
  const med = (k) => seis[k] || 0;
  const fuera = ev.slots.filter(s => s.jugador && s.fuera_de_posicion).length;
  const vacias = 11 - ev.ocupados;
  const bajaq = ev.slots.filter(s => s.jugador && !s.fuera_de_posicion && s.quimica < 3).length;
  const pills = [];
  if (vacias) pills.push(`<span class="pill danger">${vacias} vacía${vacias > 1 ? "s" : ""}</span>`);
  if (fuera) pills.push(`<span class="pill warn">${fuera} fuera de posición</span>`);
  if (bajaq) pills.push(`<span class="pill warn">${bajaq} con química &lt;3</span>`);
  if (!pills.length) pills.push(`<span class="pill ok">✓ Once óptimo</span>`);
  const bigMtr = (label, v) => `<div class="bigmtr"><b style="color:${colorStat(v)}">${v}</b><span>${label}</span>
    <i style="width:${Math.min(v, 99)}%;background:${colorStat(v)}"></i></div>`;
  const t = ev.quimica_tallies || {};
  const qTop = (titulo, arr) => {
    if (!arr || !arr.length) return "";
    const tags = arr.slice(0, 3).map(x => `<span class="qtag ${x.pts >= 3 ? 'max' : (x.pts > 0 ? 'ok' : '')}">${x.nombre} ×${x.cuenta}${x.pts ? ` +${x.pts}` : ""}</span>`).join("");
    return `<div class="qline"><span class="qline-t">${titulo}</span><span class="qtags">${tags}</span></div>`;
  };
  const nseg = (k) => +chem[k] || 0;
  const totseg = nseg("3") + nseg("2") + nseg("1") + nseg("0");
  const seg = (k, cls, q) => nseg(k) ? `<span class="cseg ${cls}" style="flex:${nseg(k)}" title="${nseg(k)} con química ${q}/3">${nseg(k)}</span>` : "";
  const chemSeg = totseg ? `<div class="chem-seg">${seg("3", "c3", 3)}${seg("2", "c2", 2)}${seg("1", "c1", 1)}${seg("0", "c0", 0)}</div>` : "";
  cont.innerHTML = `<div class="detalle equipo">${cerrarBtn()}
    <div class="eq-head">
      <div><h3>📊 Estadísticas del equipo</h3><div class="sub">${ev.nombre} · ${ev.ocupados}/11</div></div>
      <div class="eq-rating"><span>MEDIA EA</span><b style="color:${colorStat(ev.rating_equipo)}">${ev.rating_equipo}</b></div>
    </div>
    <div class="eq-salud">${pills.join("")}</div>
    <div class="eq-radar">${radarSVG(seis, { size: 172 })}
      <div class="eq-big">${bigMtr("RITMO", med("PAC"))}${bigMtr("DEFENSA", med("DEF"))}${bigMtr("FÍSICO", med("FIS"))}</div>
    </div>
    <div class="det-sec-t">Medias por línea</div>
    <div class="eq-lineas">${barLinea("POR", lineas.POR)}${barLinea("DEF", lineas.DEF)}${barLinea("MED", lineas.MED)}${barLinea("ATA", lineas.ATA)}</div>
    <div class="det-sec-t">Química ${ev.quimica_total}/33</div>
    ${chemSeg}${qTop("Ligas", t.liga)}${qTop("Naciones", t.nacion)}${qTop("Clubes", t.club)}
    <div class="det-sec-t">Coste</div>
    <div class="eq-coste">
      <div><span>TOTAL</span><b>${ev.con_precio ? ev.coste_txt.replace(" monedas", "") : "—"}</b></div>
      <div><span>NEGOCIABLES</span><b>${ev.con_precio}/${ev.ocupados}</b></div>
      <div><span>NO NEGOC.</span><b>${ev.sin_precio}</b></div>
    </div>
  </div>`;
}

// ---------- ficha ----------
async function verFicha(id) {
  const f = await api("ficha", { id });
  if (!f) return;
  // Delta de cada stat vs la media del once (si hay equipo evaluado).
  const teamSeis = (state.ev && state.ev.equipo_stats && state.ev.equipo_stats.seis) || null;
  const statRow = (k, v) => {
    let d = "";
    if (teamSeis && teamSeis[k] != null) {
      const dv = v - teamSeis[k];
      d = `<span class="stat-d ${dv >= 1 ? "up" : (dv <= -1 ? "down" : "eq")}">${dv >= 1 ? "▲" + dv : (dv <= -1 ? "▼" + (-dv) : "=")}</span>`;
    }
    return `<div class="stat"><span class="k">${k}</span><span class="v">${v}</span>
      <span class="bar"><i style="width:${Math.min(v, 99)}%;background:${colorStat(v)}"></i></span>${d}</div>`;
  };
  const s = f.stats;
  const meta = [f.carta, f.liga, f.nacion, f.club].filter(Boolean).join(" · ");
  const enOnce = state.ev && state.ev.slots.find(x => x.jugador && x.jugador.id === f.id);
  const fuera = !!(enOnce && enOnce.fuera_de_posicion);
  const wr = (t, v) => `<span class="pill wr">${t} ${({ High: "Alto", Med: "Medio", Low: "Bajo" })[v] || v || "—"}</span>`;
  $("#detalle").innerHTML = `<div class="detalle">${cerrarBtn()}
    <div class="det-top">
      <img src="${imgOr(imgUrl(f))}" alt="">
      <div class="det-id"><h3>${f.nombre}</h3>
        <div class="sub">${f.posicion} · ${f.genero === "F" ? "♀" : "♂"} · media ${f.media}</div>
        <div class="det-precio">💰 ${f.precio_txt}</div></div>
    </div>
    ${f.como_conseguir ? `<div class="det-consigue">${f.como_conseguir}</div>` : ""}
    <div class="ficha-viz">
      <div class="radar-wrap">${radarSVG(s, { size: 148 })}</div>
      <div class="ficha-rings">${ringGauge(f.aptitud, "Aptitud", fuera)}
        ${fuera ? `<span class="pill danger">Fuera de posición</span>` : ""}</div>
    </div>
    <div class="stat-grid">
      ${statRow("PAC", s.PAC)}${statRow("SHO", s.SHO)}${statRow("PAS", s.PAS)}
      ${statRow("DRI", s.DRI)}${statRow("DEF", s.DEF)}${statRow("FIS", s.FIS)}
    </div>
    <div class="ficha-pills">${accelPill(f.aceleracion)}${wr("ATA", f.wr_ataque)}${wr("DEF", f.wr_defensa)}</div>
    <div class="det-meta">
      <div>Pie: <b>${f.pie || "—"}</b></div><div>Pie malo: <b class="stars">${stars(f.pie_malo)}</b></div>
      <div>Filigranas: <b class="stars">${stars(f.filigranas)}</b></div><div>Altura: <b>${f.altura ? f.altura + " cm" : "—"}</b></div>
      ${f.posiciones_alt.length ? `<div style="grid-column:1/-1">También juega: <b>${f.posiciones_alt.join(", ")}</b></div>` : ""}
      <div style="grid-column:1/-1;color:var(--txt-dim)">${meta}</div>
    </div>
    ${(f.playstyles_plus.length || f.playstyles.length) ? `<div class="det-sec-t">PlayStyles</div>
      <div class="ps">${f.playstyles_plus.map(p => `<span class="tag plus">${psLogo(p)}${p}+</span>`).join("")}
        ${f.playstyles.map(p => `<span class="tag">${psLogo(p)}${p}</span>`).join("")}</div>` : ""}
    <div class="det-acciones">
      <button class="btn" id="det-excluir">${state.excluidos.has(f.id) ? "↩︎ Reincluir en el pool" : "🚫 Quitar del pool"}</button>
    </div>
  </div>`;
  wirePsLogos($("#detalle"));   // logos de PlayStyle: cae a emoji si falta el archivo
  // Listener en vez de onclick inline: el id puede contener apóstrofos ("nombre:O'Brien").
  const be = $("#det-excluir");
  if (be) be.addEventListener("click", () => excluirYactualizar(f.id));
  abrirDetalle();   // en estrecho, abre el cajón al ver la ficha
}
window.excluirYactualizar = async (id) => {
  if (state.excluidos.has(id)) state.excluidos.delete(id); else state.excluidos.add(id);
  toast(state.excluidos.has(id) ? "Quitado del pool ✗ (re-armando)" : "Reincluido ✓");
  await armarOptimo();
  verFicha(id);  // refrescar la ficha (y la etiqueta del botón)
};

// ---------- profundidad / alternativas por casilla ----------
async function verSlot(slotIndex, playerId) {
  // Modo "colocar sin arrastrar": si hay un jugador armado, esta casilla lo recibe.
  if (state.armado) { const id = state.armado; desarmarColocar(); return colocar(slotIndex, id); }
  if (playerId) await verFicha(playerId);
  else { $("#detalle").innerHTML = `<div class="detalle">${cerrarBtn()}<div class="det-sec-t">Casilla vacía · elige un jugador</div></div>`; abrirDetalle(); }
  const alt = await api("alternativas", {
    formacion: state.formacion, asignacion: state.asignacion, slot: slotIndex,
    genero: state.genero === "mixto" ? null : state.genero,
    solo_mi_club: state.soloMiClub, solo_negociables: state.soloNegociables,
  });
  const cont = $("#detalle .detalle") || $("#detalle");
  const strip = el(`<div class="alts">
    <div class="det-sec-t">Profundidad · mejores ${alt.posicion}</div>
    <div class="alts-row">${alt.jugadores.map(j => `
      <div class="alt" data-id="${j.id}" title="${j.nombre} · ${j.media}">
        <span class="chip-ovr ${ovrClass(j.media)}">${j.media}</span>
        <img src="${imgOr(j.img)}" alt=""><small>${j.nombre.split(" ").slice(-1)[0]}</small></div>`).join("")}
    </div></div>`);
  strip.querySelectorAll(".alt").forEach(a => a.addEventListener("click", () => colocar(slotIndex, a.dataset.id)));
  cont.appendChild(strip);
}

// ---------- guardar / cargar ----------
function _focusables(root) {
  return [...root.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')]
    .filter(el => !el.disabled && el.offsetParent !== null);
}
function cerrarModal() {
  $("#overlay").classList.add("hidden");
  const m = $("#modal"); if (m._trap) { document.removeEventListener("keydown", m._trap); m._trap = null; }
}
function abrirModal(html, extraClase = "") {
  const modal = $("#modal");
  modal.className = "modal" + (extraClase ? " " + extraClase : "");
  modal.innerHTML = html;
  $("#overlay").classList.remove("hidden");
  const f = _focusables(modal); if (f.length) f[0].focus();   // foco al abrir
  if (modal._trap) document.removeEventListener("keydown", modal._trap);
  modal._trap = (e) => {                                        // atrapar Tab dentro
    if (e.key !== "Tab" || $("#overlay").classList.contains("hidden")) return;
    const els = _focusables(modal); if (!els.length) return;
    const first = els[0], last = els[els.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  document.addEventListener("keydown", modal._trap);
}

// NOTA DE PUERTO: el "modo móvil" (servir la app en la LAN desde el escritorio
// para abrirla en el iPhone) no aplica aquí: en Capacitor la app YA corre nativa
// y 100% local en el propio iPhone, sin servidor que activar (ver NO_HACER.md).

function guardarPlantilla() {
  abrirModal(`<h3>💾 Guardar plantilla</h3>
    <input id="pl-nombre" class="input" type="text" placeholder="Nombre de la plantilla" value="Mi equipo" style="margin-top:6px">
    <p id="pl-aviso" style="color:var(--warn);font-size:11.5px;margin-top:6px;min-height:14px"></p>
    <div class="row"><button class="btn" onclick="cerrarModal()">Cancelar</button>
      <button class="btn btn-accent" id="pl-guardar">Guardar</button></div>`);
  const inp = $("#pl-nombre"); inp.focus(); inp.select();
  const chequear = async () => {
    const lista = await api("listar_plantillas");
    inp._existentes = new Set(lista.map(p => p.nombre));
    revisar();
  };
  const revisar = () => {
    const existe = inp._existentes && inp._existentes.has(inp.value.trim());
    $("#pl-aviso").textContent = existe ? "Ya existe una con ese nombre: se sobrescribirá." : "";
    $("#pl-guardar").textContent = existe ? "Sobrescribir" : "Guardar";
  };
  chequear();
  inp.addEventListener("input", revisar);
  inp.addEventListener("keydown", (e) => { if (e.key === "Enter") $("#pl-guardar").click(); });
  $("#pl-guardar").addEventListener("click", async () => {
    const nombre = inp.value.trim(); if (!nombre) return;
    await api("guardar_plantilla", { nombre, formacion: state.formacion, asignacion: state.asignacion, genero: state.genero });
    cerrarModal(); toast("Plantilla guardada ✓");
  });
}
async function abrirCargar() {
  const lista = await api("listar_plantillas");
  if (!lista.length) { toast("No hay plantillas guardadas"); return; }
  abrirModal(`<h3>Cargar plantilla</h3><div id="pl-lista"></div>
    <div class="row"><button class="btn" id="pl-comparar">⚖️ Comparar</button><button class="btn" onclick="cerrarModal()">Cerrar</button></div>`);
  // Las filas se construyen por DOM, no por HTML: el nombre es texto libre del usuario
  // y uno con comillas truncaba el atributo (la plantilla no se podía cargar ni borrar).
  const plCont = $("#pl-lista");
  lista.forEach(p => {
    const item = document.createElement("div");
    item.className = "plantilla-item";
    item.dataset.n = p.nombre;
    const nom = document.createElement("b"); nom.textContent = p.nombre;
    const form = document.createElement("span");
    form.style.cssText = "color:var(--txt-dim);font-size:11px";
    form.textContent = p.formacion || "";
    const x = document.createElement("span");
    x.className = "x"; x.textContent = "✕"; x.dataset.del = p.nombre;
    item.append(nom, form, x);
    plCont.appendChild(item);
  });
  $("#pl-comparar").addEventListener("click", compararPlantillas);
  $("#pl-lista").addEventListener("click", async (e) => {
    const del = e.target.dataset.del;
    if (del) {
      e.stopPropagation();
      const x = e.target;
      if (x.dataset.armed === "1") {
        await api("borrar_plantilla", { nombre: del }); cerrarModal(); toast("Plantilla borrada");
      } else {
        x.dataset.armed = "1"; x.textContent = "¿Borrar?"; x.classList.add("confirm");
        setTimeout(() => { if (x.dataset.armed === "1") { x.dataset.armed = ""; x.textContent = "✕"; x.classList.remove("confirm"); } }, 2500);
      }
      return;
    }
    const item = e.target.closest(".plantilla-item"); if (!item) return;
    const ev = await api("cargar_plantilla", { nombre: item.dataset.n });
    if (ev) { registrar(); state.formacion = ev.formacion; $("#sel-formacion").value = ev.formacion; aplicarEval(ev); cerrarModal(); toast("Plantilla cargada ✓", "ok"); }
  });
}
window.cerrarModal = cerrarModal;

// Comparar plantillas guardadas lado a lado (radar del once + métricas clave).
async function compararPlantillas() {
  const lista = await api("listar_plantillas");
  if (lista.length < 2) { toast("Guarda al menos 2 equipos para comparar"); return; }
  const sel = lista.slice(0, 4);   // hasta 4 columnas
  abrirModal(`<h3>⚖️ Comparar plantillas</h3><div id="cmp-pl" class="cmp-pl"><div class="spinner"></div></div>
    <div class="row"><button class="btn" onclick="cerrarModal()">Cerrar</button></div>`);
  // Una plantilla que falle no debe dejar el spinner colgado: se degrada a "—".
  const evs = await Promise.all(sel.map(p => api("cargar_plantilla", { nombre: p.nombre }).catch(() => null)));
  const cont = $("#cmp-pl"); if (!cont) return;
  const maxQ = Math.max(...evs.map(e => e ? e.quimica_total : 0));
  const maxR = Math.max(...evs.map(e => e ? e.rating_equipo : 0));
  cont.innerHTML = sel.map((p, i) => {
    const e = evs[i];
    if (!e) return `<div class="cmp-plcol"><div class="cmp-nom">${_esc(p.nombre)}</div><div class="cmp-metric">—</div></div>`;
    const seis = (e.equipo_stats && e.equipo_stats.seis) || {};
    return `<div class="cmp-plcol">
      <div class="cmp-nom">${_esc(p.nombre)}</div>
      <div class="cmp-sub">${e.formacion} · ${e.ocupados}/11</div>
      ${radarSVG(seis, { size: 116 })}
      <div class="cmp-metric ${e.quimica_total === maxQ ? "best" : ""}">🧪 ${e.quimica_total}/33</div>
      <div class="cmp-metric ${e.rating_equipo === maxR ? "best" : ""}">Media EA ${e.rating_equipo}</div>
      <div class="cmp-metric">⭐ ${e.media_equipo}</div>
      <div class="cmp-metric">💰 ${e.con_precio ? e.coste_txt.replace(" monedas", "") : "—"}</div>
    </div>`;
  }).join("");
}
// NOTA DE PUERTO: `actualizar_datos` (bajar jugadores/precios en vivo de FUT.GG)
// no está portado (ver NO_HACER.md): la app usa siempre el seed offline
// bundleado, así que no hay nada que refrescar por red. Se deja `autoActualizar`
// como no-op para no romper el flujo de `init()`.
async function autoActualizar() {
  // sin backend de red: los datos ya son los definitivos (bundleados en la app)
}

// ---------- solucionador de SBC ----------
const SBC_PRESETS = {
  r83: { rating: 83 }, r84: { rating: 84 }, r85: { rating: 85 }, r86: { rating: 86 }, r87: { rating: 87 },
  r84c30: { rating: 84, chem: 30 }, r85c33: { rating: 85, chem: 33 }, c33: { chem: 33 },
};
function abrirSBC() {
  const opts = (arr) => arr.map(x => `<option value="${x}">${x}</option>`).join("");
  abrirModal(`<h3>🧩 Solucionador de SBC</h3>
    <p style="color:var(--txt-mut);font-size:12px;margin-bottom:6px">Encuentra el 11 más barato ${state.soloMiClub ? "(con <b>tus cartas</b> de Mi club, incluidas las no negociables)" : "(cartas negociables)"} que cumpla:</p>
    <div class="sbc-form">
      <label>Preset rápido <select id="sbc-preset">
        <option value="">— Elige un preset —</option>
        <option value="r83">Media 83</option><option value="r84">Media 84</option>
        <option value="r85">Media 85</option><option value="r86">Media 86</option><option value="r87">Media 87</option>
        <option value="r84c30">Media 84 · Química 30</option><option value="r85c33">Media 85 · Química 33</option>
        <option value="c33">Química 33 (máxima)</option>
      </select></label>
      <label>Media mínima del equipo <input type="number" id="sbc-rating" min="0" max="99" value="0"></label>
      <label>Química mínima <input type="number" id="sbc-chem" min="0" max="33" value="0"></label>
      <div class="sbc-row"><select id="sbc-liga"><option value="">— Liga (opcional) —</option>${opts(state.ligas)}</select>
        <input type="number" id="sbc-liga-n" min="0" max="11" value="0" title="mínimo de esa liga"></div>
      <div class="sbc-row"><select id="sbc-nacion"><option value="">— Nación (opcional) —</option>${opts(state.naciones)}</select>
        <input type="number" id="sbc-nacion-n" min="0" max="11" value="0" title="mínimo de esa nación"></div>
      <div class="sbc-row"><span style="flex:1;color:var(--txt-mut);font-size:12px">Mín. jugadores con media ≥</span>
        <input type="number" id="sbc-umbral" min="0" max="99" value="0" title="umbral de media">
        <input type="number" id="sbc-umbral-n" min="0" max="11" value="0" title="cuántos"></div>
    </div>
    <div class="row"><button class="btn" onclick="cerrarModal()">Cancelar</button>
      <button class="btn btn-accent" id="sbc-resolver">Resolver</button></div>`);
  $("#sbc-resolver").addEventListener("click", resolverSBC);
  $("#sbc-preset").addEventListener("change", (e) => {
    const p = SBC_PRESETS[e.target.value]; if (!p) return;
    $("#sbc-rating").value = p.rating || 0; $("#sbc-chem").value = p.chem || 0;
  });
}
function reqSBC() {
  const req = {};
  const r = +$("#sbc-rating").value; if (r) req.min_rating = r;
  const c = +$("#sbc-chem").value; if (c) req.min_quimica = c;
  const lg = $("#sbc-liga").value, lgn = +$("#sbc-liga-n").value; if (lg && lgn) req.liga = { nombre: lg, min: lgn };
  const nc = $("#sbc-nacion").value, ncn = +$("#sbc-nacion-n").value; if (nc && ncn) req.nacion = { nombre: nc, min: ncn };
  const u = +$("#sbc-umbral").value, un = +$("#sbc-umbral-n").value; if (u && un) req.umbral = { media: u, min: un };
  return req;
}
async function resolverSBC() {
  const req = reqSBC();
  const btn = $("#sbc-resolver"); btn.textContent = "Resolviendo…"; btn.disabled = true;
  registrar();
  try {
    const ev = await api("resolver_sbc", { formacion: state.formacion, requisitos: req, genero: state.genero === "mixto" ? null : state.genero, solo_mi_club: state.soloMiClub });
    if (ev.error) { toast(ev.error); return; }
    aplicarEval(ev);
    cerrarModal();
    renderSBCEstado(ev.sbc);
    toast(ev.sbc.cumple ? `✅ SBC resuelto · ${ev.coste_txt.replace(" monedas", "")}` : "⚠️ No se cumplieron todos los requisitos (mira el panel)");
  } finally { btn.textContent = "Resolver"; btn.disabled = false; }
}
function renderSBCEstado(s) {
  $("#detalle").innerHTML = `<div class="detalle">
    <div class="det-sec-t">🧩 Resultado SBC · ${s.cumple ? "✅ cumple" : "⚠️ incompleto"}</div>
    <div class="sbc-resumen">Media del equipo <b>${s.rating}</b> · Química <b>${s.quimica}/33</b></div>
    <div class="sbc-reqs">${s.requisitos.map(r => `<div class="sbc-req ${r.cumple ? "ok" : "no"}">
      <span>${r.cumple ? "✓" : "✗"} ${r.nombre}</span><b>${r.actual}/${r.objetivo}</b></div>`).join("")}</div>
  </div>`;
}
window.cerrarModal = cerrarModal;

// ---------- Ayudante de DCP (Desafíos de Creación de Plantillas = SBC) -------
// Lista los desafíos activos de FUT.GG (data/sbc.json) con su costo de mercado,
// premio, categoría, caducidad y requisitos, y —usando "Mi club"— calcula
// cuánto AHORRAS resolviéndolos con las cartas que ya tienes. Reutiliza el motor
// (apiLocal.dcp/dcp_calcular → domain/sbc.js) y el flujo de "Mi club".

let _dcpOrden = "barato";

function _dcpDias(d) {
  // Días hasta caducar (para ordenar); usa `fin` (ISO) si está, si no un tope alto.
  const t = d.fin ? Date.parse(d.fin) : NaN;
  if (!isFinite(t)) return 9e9;
  return (t - Date.now()) / 86400000;
}
function _dcpOrdenar(lista) {
  const l = lista.slice();
  if (_dcpOrden === "expira") l.sort((a, b) => _dcpDias(a) - _dcpDias(b));
  else if (_dcpOrden === "nuevo") l.sort((a, b) => (b.es_nuevo ? 1 : 0) - (a.es_nuevo ? 1 : 0) || (a.costo || 0) - (b.costo || 0));
  else l.sort((a, b) => (a.costo == null ? -1 : a.costo) - (b.costo == null ? -1 : b.costo)); // barato (gratis primero)
  return l;
}
const _dcpFutgg = (url) => "https://www.fut.gg" + (url || "");

async function abrirDCP() {
  abrirModal(`<h3>🧩 Ayudante de DCP</h3>
    <div class="dcp-top">
      <span class="dcp-sub" id="dcp-sub">Cargando desafíos…</span>
      <label class="dcp-ord">Ordenar
        <select id="dcp-orden">
          <option value="barato">Más barato</option>
          <option value="expira">Expira pronto</option>
          <option value="nuevo">Novedades</option>
        </select>
      </label>
    </div>
    <div id="dcp-club-aviso"></div>
    <div id="dcp-lista" class="dcp-lista"><div class="spinner"></div></div>
    <div class="row"><button class="btn" onclick="cerrarModal()">Cerrar</button></div>`, "modal-dcp");
  $("#dcp-orden").value = _dcpOrden;
  $("#dcp-orden").addEventListener("change", (e) => { _dcpOrden = e.target.value; renderDCPLista(); });
  await renderDCPLista();
}

async function renderDCPLista() {
  const cont = $("#dcp-lista"); if (!cont) return;
  let lista;
  try {
    lista = await api("dcps", {});
  } catch {
    cont.innerHTML = `<div class="pal-empty">No se pudo cargar el catálogo de DCP.</div>`;
    return;
  }
  const est = await api("estado", {});
  const club = est.mi_club_n || 0;
  const sub = $("#dcp-sub"); if (sub) sub.textContent = `${lista.length} desafíos activos`;
  const aviso = $("#dcp-club-aviso");
  if (aviso) {
    aviso.innerHTML = club
      ? `<div class="dcp-club-ok">⭐ Usando tus <b>${club}</b> cartas de Mi club para calcular el ahorro. <button class="linkish" id="dcp-subir">Añadir más</button></div>`
      : `<div class="dcp-club-vacio">Marca las cartas que tienes para ver <b>cuánto ahorras</b> en cada desafío. <button class="btn btn-accent btn-sm" id="dcp-subir">📋 Sube tus cartas</button></div>`;
    const sb = $("#dcp-subir"); if (sb) sb.addEventListener("click", abrirImportarClub);
  }
  const ord = _dcpOrdenar(lista);
  cont.innerHTML = ord.map((d) => {
    const costo = d.costo == null ? "Gratis" : _dineroCorto(d.costo);
    const nuevo = d.es_nuevo ? `<span class="dcp-tag nuevo">NUEVO</span>` : "";
    const rep = d.repetible ? `<span class="dcp-tag">🔁</span>` : "";
    return `<div class="dcp-card" data-id="${d.id}" tabindex="0" role="button" title="Ver requisitos y calcular con tus cartas">
      <img src="${imgOr(d.imagen)}" loading="lazy" alt="">
      <div class="dcp-card-body">
        <div class="dcp-card-t">${_esc(d.nombre || "")} ${nuevo}${rep}</div>
        <div class="dcp-card-meta">
          <span class="dcp-cat">${_esc(d.categoria || "")}</span>
          <span>· ${d.n_retos || 1} reto${(d.n_retos || 1) === 1 ? "" : "s"}</span>
          ${d.expira_en ? `<span>· ⏳ ${_esc(d.expira_en)}</span>` : ""}
        </div>
      </div>
      <div class="dcp-card-costo"><span class="dcp-costo">${costo}</span><span class="dcp-costo-l">mercado</span></div>
    </div>`;
  }).join("");
  cont.querySelectorAll(".dcp-card").forEach((c) => {
    const ir = () => abrirDCPDetalle(c.dataset.id);
    c.addEventListener("click", ir);
    c.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ir(); } });
  });
}

async function abrirDCPDetalle(id) {
  const d = await api("dcp", { id });
  if (d.error) { toast(d.error); return; }
  const costo = d.costo == null ? "Gratis" : _dineroCorto(d.costo) + " monedas";
  const retosHtml = (d.retos_parseados || []).map((r) => `
    <div class="dcp-reto ${r.resolvable ? "" : "especial"}">
      <div class="dcp-reto-h"><b>${_esc(r.nombre || "Reto")}</b>
        <span class="dcp-reto-costo">${r.costo_mas_barato ? _dineroCorto(r.costo_mas_barato) : "—"}</span></div>
      <ul class="dcp-reqs">${(r.requisitos || []).map((q) => `<li>${_esc(q)}</li>`).join("")}</ul>
      ${r.resolvable ? "" : `<div class="dcp-nota">🔒 ${_esc(r.motivo || "requiere cartas especiales")} — solo costo de mercado</div>`}
    </div>`).join("");

  abrirModal(`<h3><button class="linkish dcp-back" id="dcp-back">← DCP</button> ${_esc(d.nombre || "")}</h3>
    <div class="dcp-det-meta">
      <span class="dcp-cat">${_esc(d.categoria || "")}</span>
      ${d.expira_en ? `<span>⏳ ${_esc(d.expira_en)}</span>` : ""}
      <span>💰 ${costo}</span>
    </div>
    ${d.descripcion ? `<p class="dcp-desc">${_esc(d.descripcion)}</p>` : ""}
    <div id="dcp-calc" class="dcp-calc"><div class="spinner"></div></div>
    <div class="dcp-retos">${retosHtml}</div>
    <div class="row" style="justify-content:space-between">
      <a class="btn" href="${_dcpFutgg(d.url)}" target="_blank" rel="noopener">🔗 Ver en FUT.GG</a>
      <button class="btn" id="dcp-back2">← Volver</button>
    </div>`, "modal-dcp");
  $("#dcp-back").addEventListener("click", abrirDCP);
  $("#dcp-back2").addEventListener("click", abrirDCP);

  // "Con tus cartas": cálculo del ahorro (puede tardar un instante por el solver).
  const calc = $("#dcp-calc");
  const res = await api("dcp_calcular", { id });
  if (!calc || !document.body.contains(calc)) return; // el usuario ya cerró/volvió
  if (res.error) { calc.innerHTML = ""; return; }
  if (!res.mi_club_n) {
    calc.innerHTML = `<div class="dcp-calc-vacio">Marca tus cartas en <b>Mi club</b> para ver cuánto te ahorras.
      <button class="btn btn-accent btn-sm" id="dcp-subir2">📋 Sube tus cartas</button></div>`;
    const s2 = $("#dcp-subir2"); if (s2) s2.addEventListener("click", abrirImportarClub);
    return;
  }
  const mercado = res.costo_mercado || 0;
  const ahorro = res.ahorro || 0;
  const conClub = Math.max(0, mercado - ahorro);
  const pct = mercado ? Math.round((ahorro / mercado) * 100) : 0;
  calc.innerHTML = `
    <div class="dcp-ahorro">
      <div class="dcp-ah-col"><span class="dcp-ah-l">Costo mercado</span><b>${_dineroCorto(mercado)}</b></div>
      <div class="dcp-ah-col"><span class="dcp-ah-l">Con tus cartas</span><b class="ok">${_dineroCorto(conClub)}</b></div>
      <div class="dcp-ah-col"><span class="dcp-ah-l">Ahorras</span><b class="save">${ahorro ? _dineroCorto(ahorro) : "—"}${ahorro ? ` · ${pct}%` : ""}</b></div>
    </div>
    <div class="dcp-ah-nota">${res.usados
      ? `Colocas <b>${res.usados}</b> carta${res.usados === 1 ? "" : "s"} tuya${res.usados === 1 ? "" : "s"} · resueltos ${res.n_resueltos}/${res.n_resolubles} retos con requisitos legibles.`
      : `Ninguna de tus cartas encaja aún en los retos resolubles (${res.n_resueltos}/${res.n_resolubles}). Los demás piden cartas especiales.`}
      <span class="dcp-ah-est">Estimación sobre un 11; media/química calculadas por el motor.</span></div>`;
}

window.cerrarModal = cerrarModal;

// ---------- armar con el DT (siempre en modo LOCAL, sin IA remota) ----------
// NOTA DE PUERTO: el modo "Armar con IA" (Claude interpretando lenguaje natural
// con llamadas a la API de Anthropic) y el chat conversacional en streaming NO
// se portaron (ver NO_HACER.md): requieren una API key y una llamada de red a
// un servicio externo, incompatible con "100% client-side". Todo el chat usa
// el DT LOCAL (reglas, en js/domain/iaLocal.js) sobre el mismo motor de dominio.

// ---------- chat con el DT local (reglas, sin IA remota) ----------
const SUGERENCIAS = [
  "Arma un 11 de máxima química",
  "¿Cómo mejoro mi equipo?",
  "Equipo económico bajo 500K",
  "Cambia a 4-4-2",
];

function _esc(s) { return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/\n/g, "<br>"); }
function mdLite(s) {
  return _esc(s).replace(/\*\*(.+?)\*\*/g, "<b>$1</b>").replace(/(^|<br>)\s*[-•]\s+/g, "$1• ");
}
function scrollChat() { const b = $("#chat-msgs"); b.scrollTop = b.scrollHeight; }
function addChatMsg(role, texto) {
  const m = el(`<div class="chat-msg ${role}"></div>`);
  m.innerHTML = texto ? mdLite(texto) : "";
  $("#chat-msgs").appendChild(m); scrollChat();
  return m;
}
function seedChat() {
  addChatMsg("assistant", "¡Hola! 👋 Soy tu **DT**. Pídeme lo que quieras y te armo el equipo: por liga, nación, club, formación, presupuesto o química. También puedo poner o quitar jugadores por su nombre («pon a Mbappé de delantero»), comparar dos cracks o cambiar de táctica. ⚽");
  const wrap = el(`<div class="chat-sugs"></div>`);
  SUGERENCIAS.forEach(s => {
    const b = el(`<button class="sug"></button>`); b.textContent = s;
    b.addEventListener("click", () => { $("#chat-text").value = s; enviarChat(); });
    wrap.appendChild(b);
  });
  $("#chat-msgs").appendChild(wrap);
}
async function toggleChat() {
  const c = $("#chat");
  c.classList.toggle("hidden");
  if (!c.classList.contains("hidden")) {
    if (!$("#chat-msgs").children.length) seedChat();
    $("#chat-text").focus();
  }
}
// El DT puede abrir pantallas de la app (chollos, DCP, 3D, exportar, mi club…)
// disparando el botón correspondiente, que ya tiene su handler cableado.
function ejecutarAccionUI(accion) {
  const mapa = {
    chollos: "btn-chollos", dcp: "btn-dcp", sbc: "btn-sbc", optpos: "btn-optpos",
    sugform: "btn-sugform", "3d": "btn-3d", export: "btn-export", club: "btn-club",
    evolucion: "btn-evolucion", equipo: "btn-equipo", undo: "btn-undo", redo: "btn-redo",
  };
  const b = document.getElementById(mapa[accion] || "");
  if (b) b.click();
}
async function enviarChat() {
  const t = $("#chat-text").value.trim();
  if (!t) return;
  $("#chat-text").value = "";
  const sugs = $("#chat-msgs .chat-sugs"); if (sugs) sugs.remove();
  addChatMsg("user", t);
  const pensando = addChatMsg("assistant", "…");
  $("#chat-send").disabled = true; $("#chat-text").disabled = true;
  try {
    const ev = await api("chat_local", {
      mensaje: t, formacion: state.formacion, asignacion: state.asignacion,
      genero: state.genero === "mixto" ? null : state.genero,
      solo_mi_club: state.soloMiClub, solo_negociables: state.soloNegociables,
    });
    if (ev.error) { pensando.innerHTML = "⚠️ " + _esc(ev.error); return; }
    registrar();
    if (ev.formacion) { state.formacion = ev.formacion; $("#sel-formacion").value = ev.formacion; }
    aplicarEval(ev);
    pensando.innerHTML = mdLite(ev.ia_respuesta || "(hecho)");
    if (ev.ui) ejecutarAccionUI(ev.ui);
  } catch (e) { pensando.innerHTML = "⚠️ " + _esc(e.message || String(e)); }
  finally { $("#chat-send").disabled = false; $("#chat-text").disabled = false; $("#chat-text").focus(); scrollChat(); }
}

// ---------- historial (deshacer / rehacer) ----------
function snapActual() { return JSON.stringify({ f: state.formacion, a: state.asignacion }); }
function registrar() { state.historial.push(snapActual()); if (state.historial.length > 60) state.historial.shift(); state.futuro = []; }
async function aplicarSnap(s) { const o = JSON.parse(s); state.formacion = o.f; $("#sel-formacion").value = o.f; state.asignacion = o.a; await reevaluar(); }
async function deshacer() { if (!state.historial.length) return toast("Nada que deshacer"); state.futuro.push(snapActual()); await aplicarSnap(state.historial.pop()); }
async function rehacer() { if (!state.futuro.length) return toast("Nada que rehacer"); state.historial.push(snapActual()); await aplicarSnap(state.futuro.pop()); }

// ---------- exportar como imagen PNG ----------
async function exportarPNG() {
  toast("Generando imagen…");
  const ev = await api("evaluar", { formacion: state.formacion, asignacion: state.asignacion });
  const def = state.formDefs[state.formacion];
  const W = 720, H = 1080, HEAD = 84, PH = H - HEAD;
  const cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const ctx = cv.getContext("2d");
  ctx.fillStyle = "#0A0E14"; ctx.fillRect(0, 0, W, H);
  const g = ctx.createLinearGradient(0, HEAD, 0, H); g.addColorStop(0, "#0d2417"); g.addColorStop(1, "#0b1712");
  ctx.fillStyle = g; ctx.fillRect(0, HEAD, W, PH);
  ctx.strokeStyle = "rgba(255,255,255,.12)"; ctx.lineWidth = 2;
  ctx.strokeRect(20, HEAD + 16, W - 40, PH - 34);
  ctx.beginPath(); ctx.moveTo(20, HEAD + PH / 2); ctx.lineTo(W - 20, HEAD + PH / 2); ctx.stroke();
  ctx.beginPath(); ctx.arc(W / 2, HEAD + PH / 2, 72, 0, 7); ctx.stroke();
  ctx.fillStyle = "#EAF0F7"; ctx.font = "bold 26px sans-serif"; ctx.textAlign = "left";
  ctx.fillText(def.nombre, 20, 40);
  ctx.textAlign = "right"; ctx.font = "bold 18px sans-serif";
  ctx.fillStyle = "#00E5A0"; ctx.fillText(`Química ${ev.quimica_total}/33`, W - 20, 30);
  ctx.fillStyle = "#F5C451"; ctx.fillText(`Media ${ev.media_equipo}   ${ev.con_precio ? "· " + ev.coste_txt.replace(" monedas", "") : ""}`, W - 20, 56);
  const cards = ev.slots.filter(s => s.jugador);
  await Promise.all(cards.map(s => new Promise(res => {
    const im = new Image(); im.crossOrigin = "anonymous"; im.onload = () => { s._im = im; res(); }; im.onerror = res;
    im.src = imgOr(imgUrl(s.jugador));
  })));
  const cw = 96, ch = 133;
  ev.slots.forEach(s => {
    const co = def.slots[s.i]; const x = 40 + co.x * (W - 80), y = HEAD + 20 + co.y * (PH - 40);
    if (s._im) ctx.drawImage(s._im, x - cw / 2, y - ch / 2, cw, ch);
    ctx.fillStyle = "#cfe"; ctx.font = "bold 11px sans-serif"; ctx.textAlign = "center";
    ctx.fillText(s.etiqueta, x, y - ch / 2 - 4);
  });
  ctx.fillStyle = "#5A6678"; ctx.font = "11px sans-serif"; ctx.textAlign = "left";
  ctx.fillText("Numen · Precios: FUT.GG", 20, H - 8);
  const a = document.createElement("a"); a.download = `equipo_${state.formacion}.png`; a.href = cv.toDataURL("image/png"); a.click();
  toast("Imagen descargada ✓");
}

// ---------- comparar jugadores lado a lado ----------
function abrirComparar() {
  state.comparar = [];
  abrirModal(`<h3>⚖️ Comparar jugadores</h3>
    <input id="cmp-buscar" class="input" type="text" autocomplete="off" placeholder="🔍 Escribe un nombre y elige (hasta 3)…">
    <div id="cmp-sug" class="cmp-sug"></div>
    <div id="cmp-tabla" class="cmp-tabla"></div>
    <div class="row"><button class="btn" onclick="cerrarModal()">Cerrar</button></div>`);
  const inp = $("#cmp-buscar"); inp.focus();
  inp.addEventListener("input", async () => {
    const q = inp.value.trim();
    if (q.length < 2) { $("#cmp-sug").innerHTML = ""; return; }
    const js = await api("jugadores", { texto: q, limite: 6 });
    $("#cmp-sug").innerHTML = js.map(j => `<div class="cmp-op" data-id="${j.id}"><span class="chip-ovr ${ovrClass(j.media)}">${j.media}</span><span class="cmp-op-n">${j.nombre}</span><small>${j.posicion}</small></div>`).join("");
    $("#cmp-sug").querySelectorAll(".cmp-op").forEach(o => o.addEventListener("click", () => agregarComparar(o.dataset.id)));
  });
}
async function agregarComparar(id) {
  if (state.comparar.includes(id) || state.comparar.length >= 3) return;
  state.comparar.push(id);
  $("#cmp-buscar").value = ""; $("#cmp-sug").innerHTML = ""; $("#cmp-buscar").focus();
  await renderComparar();
}
function quitarComparar(id) { state.comparar = state.comparar.filter(x => x !== id); renderComparar(); }
async function renderComparar() {
  const cont = $("#cmp-tabla"); if (!cont) return;
  if (!state.comparar.length) { cont.innerHTML = `<p style="color:var(--txt-dim);font-size:12px">Elige jugadores arriba para compararlos.</p>`; return; }
  const crudas = await Promise.all(state.comparar.map(id => api("ficha", { id }).catch(() => null)));
  // Un id que ya no existe (p. ej. tras refrescar datos) devuelve null: se descarta
  // en vez de romper toda la tabla de comparación.
  state.comparar = state.comparar.filter((_id, i) => crudas[i]);
  const fichas = crudas.filter(Boolean);
  if (!fichas.length) { cont.innerHTML = `<p style="color:var(--txt-dim);font-size:12px">Elige jugadores arriba para compararlos.</p>`; return; }
  const STATS = ["PAC", "SHO", "PAS", "DRI", "DEF", "FIS"];
  const maxDe = {}; STATS.forEach(k => maxDe[k] = Math.max(...fichas.map(f => f.stats[k])));
  const maxMedia = Math.max(...fichas.map(f => f.media));
  cont.innerHTML = fichas.map(f => `
    <div class="cmp-col">
      <button class="cmp-x" data-id="${f.id}" title="Quitar">✕</button>
      <img src="${imgOr(imgUrl(f))}" alt="">
      <div class="cmp-nom">${f.nombre}</div>
      <div class="cmp-sub">${f.posicion} · <b class="${f.media === maxMedia ? 'best' : ''}">${f.media}</b></div>
      <div class="cmp-precio">${f.precio_txt}</div>
      ${STATS.map(k => `<div class="cmp-stat ${f.stats[k] === maxDe[k] ? 'best' : ''}"><span>${k}</span><b>${f.stats[k]}</b></div>`).join("")}
    </div>`).join("");
  cont.querySelectorAll(".cmp-x").forEach(x => x.addEventListener("click", () => quitarComparar(x.dataset.id)));
}

// ---------- sugerir la mejor formación para el plantel ----------
async function sugerirFormacion() {
  abrirModal(`<h3>🎯 Mejor formación para tu plantel</h3>
    <div id="sugform-cont"><div class="spinner"></div>
      <p style="text-align:center;color:var(--txt-dim);font-size:12px">Probando todas las formaciones…</p></div>
    <div class="row"><button class="btn" onclick="cerrarModal()">Cerrar</button></div>`);
  try {
    const r = await api("sugerir_formacion", {
      genero: state.genero === "mixto" ? null : state.genero,
      objetivo: state.objetivo, presupuesto: state.presupuesto,
      solo_negociables: state.soloNegociables, solo_mi_club: state.soloMiClub,
      excluidos: [...state.excluidos],
    });
    const cont = $("#sugform-cont"); if (!cont) return;
    cont.innerHTML = r.ranking.map((f, i) => `
      <div class="sugform-row ${f.formacion === r.mejor ? "best" : ""}" data-f="${f.formacion}" title="Aplicar ${f.nombre}">
        <span class="sf-pos">${i + 1}</span><span class="sf-nom">${f.nombre}</span>
        ${f.ocupados < 11 ? `<span class="sf-q" style="color:#e6795f">⚠️ ${f.ocupados}/11</span>` : ""}
        <span class="sf-q">🧪 ${f.quimica}/33</span><span class="sf-m">⭐ ${f.media}</span></div>`).join("");
    cont.querySelectorAll(".sugform-row").forEach(row => row.addEventListener("click", () => {
      state.formacion = row.dataset.f; $("#sel-formacion").value = row.dataset.f;
      cerrarModal(); armarOptimo();
    }));
  } catch (e) { const c = $("#sugform-cont"); if (c) c.innerHTML = "⚠️ " + _esc(e.message); }
}

// ---------- compartir / importar equipo por código ----------
function compartirCodigo() {
  const a = ((state.ev && state.ev.slots) || []).map(s => s.jugador ? s.jugador.id : null);
  const code = btoa(unescape(encodeURIComponent(JSON.stringify({ f: state.formacion, a }))));
  abrirModal(`<h3>🔗 Compartir / importar equipo</h3>
    <p style="font-size:12px;color:var(--txt-mut);margin-bottom:5px">Tu código (cópialo para compartir):</p>
    <input id="cod-out" class="input" readonly value="${code}">
    <div class="row" style="margin:8px 0 12px"><button class="btn btn-accent" id="cod-copy">📋 Copiar</button></div>
    <p style="font-size:12px;color:var(--txt-mut);margin-bottom:5px">…o pega un código para cargarlo:</p>
    <input id="cod-in" class="input" placeholder="Pega un código aquí">
    <div class="row"><button class="btn" id="cod-load">Cargar</button><button class="btn" onclick="cerrarModal()">Cerrar</button></div>`);
  $("#cod-copy").addEventListener("click", async () => {
    try { await navigator.clipboard.writeText(code); } catch { $("#cod-out").select(); document.execCommand("copy"); }
    toast("Código copiado ✓", "ok");
  });
  $("#cod-load").addEventListener("click", async () => {
    const raw = $("#cod-in").value.trim(); if (!raw) return;
    let obj;
    try { obj = JSON.parse(decodeURIComponent(escape(atob(raw)))); } catch { return toast("Código no válido", "error"); }
    if (!obj || !obj.f || !Array.isArray(obj.a)) return toast("Código no válido", "error");
    if (!state.formDefs[obj.f]) return toast("Formación desconocida en el código", "error");
    const asignacion = {}; obj.a.forEach((id, i) => { asignacion[i] = id || null; });
    registrar();
    const evNew = await api("evaluar", { formacion: obj.f, asignacion });
    state.formacion = obj.f; $("#sel-formacion").value = obj.f; aplicarEval(evNew);
    cerrarModal(); toast("Equipo importado ✓", "ok");
  });
}

// ---------- chollos del mercado (media alta por poco precio) ----------
async function abrirChollos() {
  abrirModal(`<h3>💎 Chollos del mercado</h3>
    <p style="font-size:11.5px;color:var(--txt-mut);margin-bottom:6px">Mucha media por poco precio (negociables, media ≥ 82).</p>
    <div id="chollos-list" class="chollos-list"><div class="spinner"></div></div>
    <div class="row"><button class="btn" onclick="cerrarModal()">Cerrar</button></div>`);
  const js = await api("chollos", { n: 24 });
  const cont = $("#chollos-list"); if (!cont) return;
  cont.innerHTML = js.length ? js.map((j, i) => `
    <div class="chollo-row" data-id="${j.id}" title="Ver ficha de ${j.nombre}">
      <span class="ch-pos-i">${i + 1}</span>
      <span class="chip-ovr ${ovrClass(j.media)}">${j.media}</span>
      <img src="${imgOr(j.img)}" loading="lazy" alt="">
      <span class="ch-nom">${j.nombre}</span><span class="ch-pos">${j.posicion}</span>
      <span class="ch-precio">${j.precio_txt.replace(" monedas", "")}</span>
    </div>`).join("") : `<div class="pal-empty">No hay jugadores negociables con precio.</div>`;
  cont.querySelectorAll(".chollo-row").forEach(r => r.addEventListener("click", () => { cerrarModal(); verFicha(r.dataset.id); }));
}

// ---------- ayuda de atajos de teclado ("?") ----------
function abrirAyuda() {
  abrirModal(`<h3>⌨️ Atajos de teclado</h3>
    <div class="ayuda-list">
      <div><kbd>⌘K</kbd> <kbd>Ctrl+K</kbd><span>Paleta de comandos</span></div>
      <div><kbd>/</kbd><span>Buscar jugador</span></div>
      <div><kbd>Esc</kbd><span>Cerrar modal / chat / cajón · cancelar colocar</span></div>
      <div><kbd>⌘Z</kbd> <kbd>⌘⇧Z</kbd><span>Deshacer / rehacer</span></div>
      <div><kbd>?</kbd><span>Esta ayuda</span></div>
    </div>
    <div class="row"><button class="btn" onclick="cerrarModal()">Cerrar</button></div>`);
}

// ---------- mi club: tus cartas marcadas + valor ----------
async function abrirClub() {
  abrirModal(`<h3>🏛️ Mi club</h3><div id="club-cont"><div class="spinner"></div></div>
    <div class="row">
      <button class="btn btn-accent" id="club-importar">📋 Importar lista</button>
      <button class="btn" onclick="cerrarModal()">Cerrar</button>
    </div>`);
  $("#club-importar").addEventListener("click", abrirImportarClub);
  const r = await api("club", {});
  const cont = $("#club-cont"); if (!cont) return;
  if (!r.n) {
    // Estado vacío honesto: antes solo decía "marca cartas con la ★" sin explicar
    // para qué sirve ni ofrecer la vía rápida (marcar 1.000 cartas a mano no ocurre).
    cont.innerHTML = `<div class="club-vacio">
      <p><b>Tu club está vacío.</b> Cuando marcas las cartas que tienes, se desbloquea
      lo que ninguna otra herramienta hace: <b>armar tu mejor 11 con las cartas que ya
      posees</b> y <b>resolver SBCs con ellas</b> (incluidas las no negociables).</p>
      <p style="color:var(--txt-dim)">Marcarlas de una en una con la ★ son cientos de clics.
      Pulsa <b>📋 Importar lista</b> y pega los nombres de golpe.</p>
    </div>`;
    return;
  }
  cont.innerHTML = `<div class="club-head"><span>${r.n} carta${r.n === 1 ? "" : "s"}</span><b>💰 ${r.valor_txt.replace(" monedas", "")}</b></div>
    <div class="chollos-list">${r.jugadores.map(j => `
      <div class="chollo-row" data-id="${j.id}" title="Ver ficha de ${j.nombre}">
        <span class="chip-ovr ${ovrClass(j.media)}">${j.media}</span>
        <img src="${imgOr(j.img)}" loading="lazy" alt="">
        <span class="ch-nom">${j.nombre}</span><span class="ch-pos">${j.posicion}</span>
        <span class="ch-precio">${j.precio ? j.precio_txt.replace(" monedas", "") : "—"}</span>
      </div>`).join("")}</div>`;
  cont.querySelectorAll(".chollo-row").forEach(row => row.addEventListener("click", () => { cerrarModal(); verFicha(row.dataset.id); }));
}

// ---------- evolución del valor del equipo en el tiempo ----------
function registrarValor() {
  const ev = state.ev;
  if (!ev || !ev.ocupados) return;
  // Una instantánea por apertura (sin bloquear ni fallar) para la evolución del valor.
  api("registrar_valor", { coste: ev.coste_total || 0, media: ev.media_equipo || 0, rating: ev.rating_equipo || 0 }).catch(() => {});
}

function _dineroCorto(v) {
  if (!v) return "—";
  if (v >= 1e6) return (v / 1e6).toFixed(2).replace(/\.?0+$/, "") + "M";
  if (v >= 1e3) return Math.round(v / 1e3) + "K";
  return "" + v;
}

// Mini gráfico de línea SVG (área rellena + puntos), auto-escalado a [min, max].
function graficoLinea(datos, campo, color) {
  const W = 460, H = 140, pl = 8, pr = 8, pt = 12, pb = 16;
  const vals = datos.map(d => d[campo] || 0);
  const min = Math.min(...vals), max = Math.max(...vals), rango = (max - min) || 1;
  const iw = W - pl - pr, ih = H - pt - pb, n = datos.length;
  const x = i => pl + (n <= 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = v => pt + ih - ((v - min) / rango) * ih;
  const pts = datos.map((d, i) => `${x(i).toFixed(1)},${y(d[campo] || 0).toFixed(1)}`).join(" ");
  const area = `${pl},${(pt + ih).toFixed(1)} ${pts} ${(pl + iw).toFixed(1)},${(pt + ih).toFixed(1)}`;
  const dots = datos.map((d, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(d[campo] || 0).toFixed(1)}" r="2.4" fill="${color}"/>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" class="evo-svg" role="img" aria-label="Gráfico de evolución">
    <polygon points="${area}" fill="${color}22"/>
    <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    ${dots}</svg>`;
}

async function abrirEvolucion() {
  abrirModal(`<h3>📈 Evolución del equipo</h3>
    <div id="evo-cont"><div class="spinner"></div></div>
    <div class="row"><button class="btn" onclick="cerrarModal()">Cerrar</button></div>`);
  const h = await api("evolucion", {});
  const cont = $("#evo-cont"); if (!cont) return;
  if (!h.length) {
    cont.innerHTML = `<div class="pal-empty">Aún no hay historial. Se guarda una instantánea del valor de tu equipo cada vez que abres la app; vuelve dentro de unos días para ver la curva.</div>`;
    return;
  }
  const ult = h[h.length - 1], prim = h[0];
  const dRat = ult.rating - prim.rating, dCoste = ult.coste - prim.coste;
  const delta = (v, money) => v === 0 ? "" :
    `<span class="evo-delta ${v > 0 ? "up" : "down"}">${v > 0 ? "▲" : "▼"} ${money ? _dineroCorto(Math.abs(v)) : Math.abs(v)}</span>`;
  cont.innerHTML = `
    <div class="evo-stats">
      <div><span>Media EA</span><b>${ult.rating}</b>${delta(dRat, false)}</div>
      <div><span>Valor</span><b>${_dineroCorto(ult.coste)}</b>${delta(dCoste, true)}</div>
      <div><span>Registros</span><b>${h.length}</b></div>
    </div>
    <p class="evo-cap">💰 Valor del equipo óptimo</p>
    ${graficoLinea(h, "coste", "#3DDC97")}
    <p class="evo-cap">⭐ Media EA</p>
    ${graficoLinea(h, "rating", "#5B8DEF")}
    <div class="evo-fechas"><span>${prim.fecha}</span><span>${ult.fecha}</span></div>`;
}

// ---------- importar el club pegando una lista de nombres ----------
function abrirImportarClub() {
  abrirModal(`<h3>📋 Importar tu club</h3>
    <p style="font-size:12px;color:var(--txt-mut);margin-bottom:6px">
      Pega los nombres de tus cartas: <b>uno por línea</b> (o separados por comas).
      No hacen falta tildes ni mayúsculas. Si tienes varias versiones de un jugador,
      se elige la de mayor media y te aviso para que lo ajustes con la ★.</p>
    <textarea id="imp-txt" class="input imp-txt" rows="9" spellcheck="false"
      placeholder="Mbappe&#10;vinicius&#10;Rodri&#10;Jude Bellingham"></textarea>
    <label class="check" style="margin:8px 2px">
      <input type="checkbox" id="imp-reemplazar"> Reemplazar mi club (en vez de añadir)
    </label>
    <div id="imp-res"></div>
    <div class="row">
      <button class="btn btn-accent" id="imp-go">Importar</button>
      <button class="btn" onclick="cerrarModal()">Cancelar</button>
    </div>`);
  const txt = $("#imp-txt"); txt.focus();
  $("#imp-go").addEventListener("click", async () => {
    const valor = txt.value.trim();
    if (!valor) { toast("Pega al menos un nombre", "warn"); return; }
    const btn = $("#imp-go"); btn.disabled = true; btn.textContent = "⏳ Importando…";
    try {
      const r = await api("importar_club", { texto: valor, reemplazar: $("#imp-reemplazar").checked });
      if (!r.ok) { toast(r.error || "No se pudo importar", "warn"); return; }
      const res = $("#imp-res"); if (!res) return;
      res.innerHTML = `
        <div class="imp-ok">✅ <b>${r.marcados}</b> marcadas · tu club tiene <b>${r.n}</b> cartas</div>
        ${r.aproximados && r.aproximados.length ? `<div class="imp-avisos"><b>Coincidencias aproximadas — comprueba que son estos:</b>
          ${r.aproximados.map(a => `<div>· “${_esc(a.texto)}” → <b>${_esc(a.elegido)}</b> (${a.media})</div>`).join("")}</div>` : ""}
        ${r.ambiguos.length ? `<div class="imp-avisos"><b>Varias versiones — elegí la de más media:</b>
          ${r.ambiguos.map(a => `<div>· “${_esc(a.texto)}” → ${_esc(a.elegido)} (${a.media}) <span style="color:var(--txt-dim)">+${a.otras} más</span></div>`).join("")}</div>` : ""}
        ${r.no_encontrados.length ? `<div class="imp-avisos err"><b>No encontré:</b>
          ${r.no_encontrados.map(n => `<div>· ${_esc(n)}</div>`).join("")}</div>` : ""}`;
      await cargarLista();          // las ★ de la lista se refrescan
      toast(`🏛️ Club: ${r.n} cartas`, "ok");
    } finally { btn.disabled = false; btn.textContent = "Importar"; }
  });
}

// ---------- bienvenida / onboarding de primer uso ----------
function abrirOnboarding() {
  abrirModal(`<h3>👋 Bienvenido a Numen</h3>
    <p style="font-size:13px;color:var(--txt-mut);margin-bottom:4px">Arma tu equipo ideal de EA SPORTS FC 26 con química, precios y un DT local. Funciona 100% sin conexión.</p>
    <div class="onb-list">
      <div><span>⚡</span> <b>Armar óptimo</b> — el mejor 11 al instante (química + media).</div>
      <div><span>🤖</span> <b>DT local</b> — pídele que te arme un equipo con lenguaje normal (sin IA remota).</div>
      <div><span>🎯</span> <b>Sugerir formación</b> · <span>🔀</span> <b>Optimizar posiciones</b> · <span>💎</span> <b>Chollos</b>.</div>
      <div><span>⌨️</span> <b>Paleta de comandos</b> con <kbd>⌘K</kbd> / <kbd>Ctrl+K</kbd> — pulsa <kbd>?</kbd> para ver los atajos.</div>
    </div>
    <div class="row"><button class="btn btn-accent" id="onb-go">Empezar 🚀</button></div>`);
  $("#onb-go").addEventListener("click", cerrarModal);
}

// ---------- paleta de comandos (⌘K / Ctrl+K) ----------
function abrirPaleta() {
  const cmds = [
    { i: "⚡", t: "Armar óptimo", run: armarOptimo },
    { i: "🎯", t: "Sugerir mejor formación", run: sugerirFormacion },
    { i: "🔀", t: "Optimizar posiciones", run: () => $("#btn-optpos").click() },
    { i: "📊", t: "Estadísticas del equipo", run: () => { if (state.ev) renderEquipo(state.ev); abrirDetalle(); } },
    { i: "🎥", t: "Cancha 3D (on/off)", run: toggle3D },
    { i: "🤖", t: "Asistente IA (chat)", run: toggleChat },
    { i: "🧩", t: "SBC", run: abrirSBC },
    { i: "⚖️", t: "Comparar jugadores", run: abrirComparar },
    { i: "💾", t: "Guardar plantilla", run: guardarPlantilla },
    { i: "📁", t: "Cargar / comparar plantillas", run: abrirCargar },
    { i: "🖼️", t: "Exportar imagen PNG", run: exportarPNG },
    { i: "↶", t: "Deshacer", run: deshacer },
    { i: "↷", t: "Rehacer", run: rehacer },
    { i: "🔗", t: "Compartir / importar equipo (código)", run: compartirCodigo },
    { i: "💎", t: "Chollos del mercado", run: abrirChollos },
    { i: "📈", t: "Evolución del valor del equipo", run: abrirEvolucion },
    { i: "🏛️", t: "Mi club (tus cartas + valor)", run: abrirClub },
    { i: "📋", t: "Importar mi club (pegar lista de nombres)", run: abrirImportarClub },
    { i: "👋", t: "Bienvenida / cómo empezar", run: abrirOnboarding },
    { i: "🔍", t: "Buscar jugador", run: () => $("#buscar").focus() },
    { i: "⌨️", t: "Atajos de teclado (ayuda)", run: abrirAyuda },
  ];
  Object.values(state.formDefs).forEach(f => cmds.push({
    i: "🧭", t: "Formación: " + f.nombre,
    run: () => { state.formacion = f.clave; $("#sel-formacion").value = f.clave; armarOptimo(); },
  }));
  abrirModal(`<h3>⌘ Paleta de comandos</h3>
    <input id="pal-q" class="input" type="text" autocomplete="off" placeholder="Escribe una acción… (↑↓ y Enter)">
    <div id="pal-list" class="pal-list"></div>`);
  const inp = $("#pal-q"), list = $("#pal-list");
  let sel = 0;
  const render = () => {
    const q = inp.value.trim().toLowerCase();
    const f = cmds.filter(c => !q || c.t.toLowerCase().includes(q));
    sel = Math.max(0, Math.min(sel, f.length - 1));
    list.innerHTML = f.length ? f.map((c, k) =>
      `<div class="pal-row ${k === sel ? "sel" : ""}" data-k="${k}"><span class="pal-i">${c.i}</span>${c.t}</div>`).join("")
      : `<div class="pal-empty">Sin resultados</div>`;
    list._f = f;
  };
  const run = (c) => { cerrarModal(); if (c) c.run(); };
  render(); inp.focus();
  inp.addEventListener("input", () => { sel = 0; render(); });
  inp.addEventListener("keydown", (e) => {
    const f = list._f || [];
    if (e.key === "ArrowDown") { e.preventDefault(); sel = Math.min(sel + 1, f.length - 1); render(); }
    else if (e.key === "ArrowUp") { e.preventDefault(); sel = Math.max(sel - 1, 0); render(); }
    else if (e.key === "Enter") { e.preventDefault(); run(f[sel]); }
  });
  list.addEventListener("click", (e) => {
    const row = e.target.closest(".pal-row"); if (row) run((list._f || [])[+row.dataset.k]);
  });
}

// ---------- eventos ----------
function wireEventos() {
  // Menú "⋯ Más": abre/cierra, se cierra al elegir algo, al pulsar fuera o con Esc.
  const masBtn = $("#btn-mas"), masMenu = $("#mas-menu");
  const cerrarMas = () => { masMenu.hidden = true; masBtn.setAttribute("aria-expanded", "false"); };
  masBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const abierto = !masMenu.hidden;
    masMenu.hidden = abierto;
    masBtn.setAttribute("aria-expanded", String(!abierto));
  });
  masMenu.addEventListener("click", (e) => { if (e.target.closest(".btn")) cerrarMas(); });
  document.addEventListener("click", (e) => {
    if (!masMenu.hidden && !e.target.closest(".mas-wrap")) cerrarMas();
  });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") cerrarMas(); });

  $("#btn-chollos").addEventListener("click", abrirChollos);
  $("#btn-sbc").addEventListener("click", abrirSBC);
  $("#btn-dcp").addEventListener("click", abrirDCP);
  $("#btn-comparar").addEventListener("click", abrirComparar);
  $("#btn-ia").addEventListener("click", toggleChat);
  $("#btn-club").addEventListener("click", abrirClub);
  $("#btn-evolucion").addEventListener("click", abrirEvolucion);
  $("#chat-close").addEventListener("click", () => $("#chat").classList.add("hidden"));
  $("#chat-send").addEventListener("click", enviarChat);
  $("#chat-text").addEventListener("keydown", (e) => { if (e.key === "Enter") enviarChat(); });
  // NOTA DE PUERTO: adjuntar/pegar/soltar una imagen en el chat requería la
  // visión de la IA remota (no portada); esos listeners se retiraron.
  $("#btn-undo").addEventListener("click", deshacer);
  $("#btn-redo").addEventListener("click", rehacer);
  $("#btn-export").addEventListener("click", exportarPNG);
  $("#btn-3d").addEventListener("click", toggle3D);
  $("#btn-sugform").addEventListener("click", sugerirFormacion);
  $("#btn-optpos").addEventListener("click", async () => {
    if (!state.ev || !state.ev.ocupados) return toast("Arma un equipo primero");
    registrar();
    const antes = state.ev.quimica_total;
    const ev = await api("optimizar_posiciones", { formacion: state.formacion, asignacion: state.asignacion });
    aplicarEval(ev);
    const d = ev.quimica_total - antes;
    toast(d > 0 ? `🔀 Química ${antes} → ${ev.quimica_total} (+${d})` : "🔀 Ya estaban en la mejor colocación");
  });
  $("#btn-equipo").addEventListener("click", () => { if (state.ev) renderEquipo(state.ev); abrirDetalle(); });
  // Cerrar el cajón de detalle (botón ✕ visible solo en ventanas estrechas).
  $("#detalle").addEventListener("click", (e) => { if (e.target.closest(".det-cerrar")) $("#detalle").classList.remove("abierto"); });
  // Parallax: la cámara del estadio sigue suavemente al cursor (solo en 3D).
  const cw = document.querySelector(".campo-wrap");
  if (cw) {
    cw.addEventListener("pointermove", (e) => {
      if (!state.tresD || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      const r = cw.getBoundingClientRect();
      const dx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width / 2)));
      const dy = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (r.height / 2)));
      cw.style.setProperty("--mx", (dx * 7).toFixed(1) + "%");
      cw.style.setProperty("--my", (dy * 4).toFixed(1) + "%");
    });
    cw.addEventListener("pointerleave", () => { cw.style.setProperty("--mx", "0%"); cw.style.setProperty("--my", "0%"); });
  }
  if (state.tresD) aplicar3D(false);   // aplica el 3D desde el arranque (sin parpadeo)
  $("#chk-miclub").addEventListener("change", (e) => { state.soloMiClub = e.target.checked; armarOptimo(); });
  document.addEventListener("keydown", (e) => {
    const mod = e.ctrlKey || e.metaKey;
    const enInput = /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "");
    if (mod && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? rehacer() : deshacer(); }
    else if (mod && e.key.toLowerCase() === "y") { e.preventDefault(); rehacer(); }
    else if (mod && e.key.toLowerCase() === "k") { e.preventDefault(); abrirPaleta(); }
    else if (e.key === "Escape") {   // cerrar, en orden: colocar → modal → chat → cajón
      if (state.armado) desarmarColocar();
      else if (!$("#overlay").classList.contains("hidden")) cerrarModal();
      else if (!$("#chat").classList.contains("hidden")) $("#chat").classList.add("hidden");
      else if ($("#detalle").classList.contains("abierto")) $("#detalle").classList.remove("abierto");
    }
    else if (e.key === "/" && !enInput) { e.preventDefault(); $("#buscar").focus(); }
    else if (e.key === "?" && !enInput) { e.preventDefault(); abrirAyuda(); }
  });
  // Robustez: errores no capturados y estado de conexión → aviso amable (no consola muda).
  window.addEventListener("unhandledrejection", (e) => {
    const m = (e.reason && e.reason.message) || String(e.reason || "error");
    toast("⚠️ " + m, "error");
  });
  window.addEventListener("offline", () => toast("📴 Sin conexión — ⟳ Datos e imágenes pueden fallar", "warn"));
  window.addEventListener("online", () => toast("🟢 Conexión restablecida", "ok"));
  $("#sel-formacion").addEventListener("change", (e) => { state.fijados.clear(); state.formacion = e.target.value; armarOptimo(); });
  $("#sel-objetivo").addEventListener("change", (e) => { state.objetivo = e.target.value; armarOptimo(); });
  $("#sel-presupuesto").addEventListener("change", (e) => { state.presupuesto = e.target.value ? +e.target.value : null; armarOptimo(); });
  $("#chk-negociables").addEventListener("change", (e) => { state.soloNegociables = e.target.checked; armarOptimo(); });
  $("#seg-genero").addEventListener("click", (e) => {
    if (!e.target.dataset.gen) return;
    $("#seg-genero").querySelectorAll("button").forEach(b => { b.classList.remove("on"); b.setAttribute("aria-pressed", "false"); });
    e.target.classList.add("on"); e.target.setAttribute("aria-pressed", "true"); state.genero = e.target.dataset.gen; armarOptimo();
  });
  const chipQ = $("#hud-quimica").closest(".hud-chip");
  if (chipQ) { chipQ.style.cursor = "pointer"; chipQ.title = "Ver de qué se compone la química"; chipQ.addEventListener("click", verQuimica); }
  $("#btn-armar").addEventListener("click", armarOptimo);
  $("#btn-guardar").addEventListener("click", guardarPlantilla);
  $("#btn-cargar").addEventListener("click", abrirCargar);
  // NOTA DE PUERTO: sin backend de red no hay botón "Actualizar datos" ni
  // "Modo móvil" (ver NO_HACER.md); se retiraron del HTML y de aquí.

  $("#buscar").addEventListener("input", () => { clearTimeout(state.buscarT); state.buscarT = setTimeout(cargarLista, 220); });
  ["#f-pos", "#f-gen", "#f-orden", "#f-acel", "#f-fili", "#f-pdebil", "#f-ps-plus"].forEach(s => $(s).addEventListener("change", cargarLista));
  // Liga y Nación son campos de texto: filtran al escribir (con un pequeño retardo).
  ["#f-liga", "#f-nacion"].forEach(s => $(s).addEventListener("input", () => {
    clearTimeout(state.filtroTxtT); state.filtroTxtT = setTimeout(cargarLista, 220);
  }));
  $("#f-media").addEventListener("input", (e) => { $("#f-media-val").textContent = e.target.value; });
  $("#f-media").addEventListener("change", cargarLista);
  $("#f-precio").addEventListener("input", (e) => {
    const v = +e.target.value; $("#f-precio-val").textContent = v >= 15000000 ? "∞" : (v / 1000000).toFixed(1) + "M";
  });
  $("#f-precio").addEventListener("change", cargarLista);

  // soltar en la lista = quitar del campo
  const lista = $("#lista");
  lista.addEventListener("dragover", (e) => e.preventDefault());
  lista.addEventListener("drop", (e) => {
    let d; try { d = JSON.parse(e.dataTransfer.getData("text/plain")); } catch { return; }
    if (d.src === "slot") { registrar(); state._asigPrev = { ...state.asignacion }; state.asignacion[d.slot] = null; reevaluar(); }
  });
}

window.addEventListener("DOMContentLoaded", () => init().catch(e => { document.body.innerHTML = `<pre style="color:#f66;padding:20px">${e.stack || e}</pre>`; }));

// ==========================================================================
//  PWA — service worker (offline + instalable) y botón "📲 Instalar app".
//  Todo aislado y con guardas: si el navegador no soporta algo, la web sigue
//  funcionando igual (nada de esto es obligatorio para usar la app).
// ==========================================================================

// 1) Registrar el service worker. Se hace tras 'load' para no competir con el
//    primer render ni con la carga del seed (14 MB). Ruta RELATIVA: en GitHub
//    Pages la app vive bajo /numen/, así que el scope queda acotado ahí.
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch((e) => {
      console.warn("No se pudo registrar el service worker:", e);
    });
  });
}

// 2) Botón "Instalar app": capturamos beforeinstallprompt (guardándolo y
//    cancelando el mini-infobar de Chrome) y mostramos nuestro botón; al
//    pulsarlo, disparamos el prompt nativo. Se oculta al instalar o si ya
//    está instalada (display-mode: standalone / iOS standalone).
(() => {
  let deferido = null; // el evento guardado, para dispararlo desde el botón
  const boton = document.getElementById("btn-instalar");

  const yaInstalada = () =>
    window.matchMedia("(display-mode: standalone)").matches ||
    window.navigator.standalone === true; // Safari iOS

  if (boton && !yaInstalada()) {
    boton.addEventListener("click", async () => {
      if (!deferido) return;
      deferido.prompt();
      try { await deferido.userChoice; } catch { /* cerró el diálogo */ }
      deferido = null;       // el prompt nativo solo se puede usar una vez
      boton.hidden = true;
    });
  }

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferido = e;
    if (boton && !yaInstalada()) boton.hidden = false;
  });

  window.addEventListener("appinstalled", () => {
    deferido = null;
    if (boton) boton.hidden = true;
  });
})();
