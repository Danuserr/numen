/**
 * Lectura de los DCP (Desafios de Creacion de Plantillas = SBC) de FUT.GG.
 *
 * LOGICA PURA: no toca red, ni UI, ni el estado de la app. Solo traduce el
 * texto libre de los requisitos de cada reto (ej "Min. Team Rating: 90") al
 * objeto `req` que entiende el motor `domain/sbc.js` (resolverSbc), y decide si
 * un reto se puede resolver con nuestro motor o si pide cartas especiales que
 * no sabemos modelar (TOTW/TOTS, calidades exactas, plantillas de menos de 11...).
 *
 * No reinventa el solucionador: se limita a PARSEAR. Quien resuelve es sbc.js.
 */
"use strict";

// El motor arma siempre un 11; por eso solo resolvemos plantillas de 11.
const TAM_PLANTILLA = 11;

/**
 * Traduce los requisitos de UN reto a { req, squad, resolvable, motivo }.
 *   - req: objeto para sbc.resolverSbc (min_rating, min_quimica, liga, nacion, umbral).
 *   - squad: nº de jugadores del reto (11 por defecto si no se indica).
 *   - resolvable: true si TODOS los requisitos son traducibles a nuestro motor.
 *   - motivo: por que NO se puede resolver (para mostrarlo tal cual al usuario).
 *
 * `ligas` y `naciones` son Set con los nombres EXACTOS presentes en el catalogo,
 * para clasificar un "Min. N Players from: X" como liga, nacion o (no soportado) club.
 */
export function parsearReto(reto, ligas, naciones) {
  const req = {};
  let squad = TAM_PLANTILLA;
  let squadExplicito = false;
  let resolvable = true;
  let motivo = null;
  const bloquear = (m) => { resolvable = false; if (!motivo) motivo = m; };

  for (const crudo of reto.requisitos || []) {
    const t = String(crudo || "").trim();
    let m;

    if ((m = t.match(/^Min\.\s*Team Rating:\s*(\d+)/i))) {
      req.min_rating = Math.max(req.min_rating || 0, +m[1]);

    } else if ((m = t.match(/^Min\.\s*Squad Total Chemistry Points:\s*(\d+)/i))) {
      req.min_quimica = Math.max(req.min_quimica || 0, +m[1]);

    } else if ((m = t.match(/^Number of players:\s*(\d+)/i))) {
      squad = +m[1];
      squadExplicito = true;

    } else if ((m = t.match(/^Min\.\s*(\d+)\s*Players?\s*from:\s*(.+?)\s*$/i))) {
      const min = +m[1];
      const nombre = m[2].trim();
      if (ligas.has(nombre)) {
        if (req.liga) bloquear("pide varias ligas distintas");
        else req.liga = { nombre, min };
      } else if (naciones.has(nombre)) {
        if (req.nacion) bloquear("pide varias naciones distintas");
        else req.nacion = { nombre, min };
      } else {
        // Un club concreto (ej "Paris SG"): el motor no filtra por club.
        bloquear(`pide jugadores de ${nombre}`);
      }

    } else if ((m = t.match(/^Min\.\s*(\d+)\s*players?\s*with\s*minimum\s*OVR\s*of\s*(\d+)/i))) {
      if (req.umbral) bloquear("pide varios umbrales de media");
      else req.umbral = { media: +m[2], min: +m[1] };

    } else if (/^Min\.\s*\d+\s*Players?\s*:/i.test(t)) {
      // "Min. N Players: Team of the Week OR ... / Rare": cartas especificas.
      bloquear("pide cartas especiales (TOTW/TOTS/…)");

    } else if (/^Exact/i.test(t)) {
      bloquear("pide una cantidad o media exactas");

    } else if (/^Max\./i.test(t)) {
      bloquear("tiene un limite maximo que el motor no aplica");

    } else if (/^Player quality/i.test(t)) {
      bloquear("exige una calidad de carta concreta");

    } else if (/(Leagues|Nationalities|Clubs)\s+in\s+Squad/i.test(t)) {
      bloquear("exige variedad de ligas/naciones/clubes");

    } else if (t) {
      bloquear("incluye un requisito no soportado");
    }
  }

  // Solo sabemos armar un 11 completo.
  if (squadExplicito && squad !== TAM_PLANTILLA) {
    bloquear(`es una plantilla de ${squad}, no de 11`);
  }

  // Sin ningun requisito legible de media/quimica/liga/nacion no hay nada que resolver.
  if (resolvable && !req.min_rating && !req.min_quimica && !req.liga && !req.nacion && !req.umbral) {
    bloquear("sin requisitos de media/quimica legibles");
  }

  return { req, squad, resolvable, motivo };
}

/** Parsea todos los retos de un DCP. Devuelve el array de resultados de parsearReto. */
export function parsearDcp(dcp, ligas, naciones) {
  return (dcp.retos || []).map((r) => parsearReto(r, ligas, naciones));
}
