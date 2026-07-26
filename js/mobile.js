/**
 * Chrome móvil: barra de navegación inferior + hoja de "Ajustes".
 *
 * No reimplementa nada: reutiliza los botones y handlers que ya existen en
 * app.js delegando con .click(). Toda la presentación (mostrar/ocultar, qué
 * vista se ve) vive en clases sobre #app que solo tienen efecto dentro de las
 * media queries de móvil (style.css). En escritorio la nav está oculta por CSS
 * y este script es inofensivo. Robusto a rotación/resize (no mueve nodos del
 * DOM; solo alterna clases y cablea clicks una vez).
 */
"use strict";

const app = document.getElementById("app");
if (app) {
  // --- Barra inferior (se coloca como fila real del grid de #app en móvil) ---
  const nav = document.createElement("nav");
  nav.className = "m-nav";
  nav.setAttribute("aria-label", "Navegación");
  nav.innerHTML =
    '<button type="button" data-vista="cancha" class="on" aria-label="Ver la cancha">🏟️<span>Cancha</span></button>' +
    '<button type="button" data-vista="lista" aria-label="Ver jugadores">📋<span>Jugadores</span></button>' +
    '<button type="button" id="m-armar" class="m-fab" aria-label="Armar equipo óptimo">⚡<span>Armar</span></button>' +
    '<button type="button" id="m-cfg-btn" aria-label="Ajustes y herramientas">⚙️<span>Ajustes</span></button>';
  app.appendChild(nav);

  const setVista = (v) => {
    app.classList.toggle("m-vista-lista", v === "lista");
    app.classList.toggle("m-vista-cancha", v !== "lista");
    nav.querySelectorAll("[data-vista]").forEach((b) =>
      b.classList.toggle("on", b.dataset.vista === v)
    );
  };
  const cerrarCfg = () => app.classList.remove("m-cfg");

  app.classList.add("m-vista-cancha");

  nav.querySelectorAll("[data-vista]").forEach((b) =>
    b.addEventListener("click", () => { setVista(b.dataset.vista); cerrarCfg(); })
  );

  // ⚡ Armar: usa el botón real y salta a la cancha para ver el resultado.
  document.getElementById("m-armar").addEventListener("click", () => {
    document.getElementById("btn-armar")?.click();
    setVista("cancha");
    cerrarCfg();
  });

  // ⚙️ abre/cierra la hoja con formación, género, presupuesto, DT, SBC, etc.
  document.getElementById("m-cfg-btn").addEventListener("click", (e) => {
    e.stopPropagation();
    app.classList.toggle("m-cfg");
  });

  // Cualquier acción lanzada desde la hoja la cierra.
  [
    "btn-armar", "btn-ia", "btn-sbc", "btn-dcp", "btn-chollos", "btn-guardar",
    "btn-cargar", "btn-optpos", "btn-sugform", "btn-comparar", "btn-3d",
    "btn-export", "btn-club", "btn-evolucion",
  ].forEach((id) =>
    document.getElementById(id)?.addEventListener("click", cerrarCfg)
  );

  // Tocar fuera de la topbar cierra la hoja abierta.
  document.addEventListener("click", (e) => {
    if (
      app.classList.contains("m-cfg") &&
      !e.target.closest(".topbar") &&
      e.target.id !== "m-cfg-btn"
    ) {
      cerrarCfg();
    }
  });

  // Colocar un jugador desde la lista (botón ＋) salta a la cancha para elegir
  // casilla. Va en fase de CAPTURA porque el botón hace stopPropagation: en fase
  // de burbuja el evento nunca llegaría hasta aquí.
  document.addEventListener("click", (e) => {
    if (e.target.closest(".chip-place")) setVista("cancha");
  }, true);
}
