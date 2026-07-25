/**
 * Constantes y configuracion central (puerto 1:1 de config.py).
 *
 * Aqui viven las cosas que antes estaban repartidas: el catalogo de PlayStyles,
 * las formaciones y los pesos por posicion. Unica fuente de verdad para que la
 * UI y la capa de datos no se desincronicen.
 */
"use strict";

// Umbral minimo de jugadores para aceptar una descarga como valida (no aplica
// sin backend de red, pero se conserva el valor por trazabilidad).
export const MINIMO_JUGADORES_VALIDOS = 50;

// ---------------------------------------------------------------------------
// Mapa de EA IDs de playstyles -> nombre legible.
// ---------------------------------------------------------------------------
export const PLAYSTYLES = {
  0: "Finesse Shot", 1: "Chip Shot", 2: "Power Shot", 3: "Dead Ball",
  4: "Power Header", 5: "Incisive Pass", 6: "Pinged Pass", 7: "Long Ball",
  8: "Tiki Taka", 9: "Whipped Pass", 10: "Jockey", 11: "Block",
  12: "Intercept", 13: "Anticipate", 14: "Slide Tackle", 15: "Bruiser",
  16: "Technical", 17: "Rapid", 18: "Flair", 19: "First Touch",
  20: "Trickster", 21: "Press Proven", 22: "Quick Step", 23: "Relentless",
  24: "Trivela", 25: "Acrobatic", 26: "Long Throw", 27: "Aerial",
  28: "Far Throw", 29: "Footwork", 30: "Cross Claimer", 31: "Rush Out",
  32: "Far Reach", 33: "Deflector", 34: "Low Driven", 35: "Aerial Fortress",
  36: "Enforcer", 37: "Game Changer", 38: "Inventive", 39: "Precision Header",
};

// Variantes de nombre (legal completo) -> nombre canonico (habitual).
export const ALIAS_NOMBRES = {
  "Vinícius José de Oliveira Júnior": "Vinícius Jr.",
  "Nuno Alexandre Tavares Mendes": "Nuno Mendes",
  "Rodrigo Hernández Cascante": "Rodri",
};

// ---------------------------------------------------------------------------
// Formaciones. Cada slot = [etiqueta, tiers de posiciones elegibles].
// El tier 0 es la posicion natural; los siguientes son suplencias (con
// penalizacion creciente en el scoring).
// ---------------------------------------------------------------------------
const POR = ["POR", [["GK"]]];
const DFD = ["DFD", [["RB"], ["RM", "RW"], ["CB", "LB"]]];
const DFI = ["DFI", [["LB"], ["LM", "LW"], ["CB", "RB"]]];
const DFC = ["DFC", [["CB"], ["CDM"], ["RB", "LB"]]];
const MCD = ["MCD", [["CDM"], ["CM"], ["CB"]]];
const MC = ["MC", [["CM"], ["CDM", "CAM"]]];
const MCO = ["MCO", [["CAM"], ["CM"], ["LW", "RW"]]];
const MI = ["MI", [["LM"], ["LW"], ["CM", "CAM"]]];
const MD = ["MD", [["RM"], ["RW"], ["CM", "CAM"]]];
const EI = ["EI", [["LW"], ["LM"], ["CAM", "ST"]]];
const ED = ["ED", [["RW"], ["RM"], ["CAM", "ST"]]];
const DC = ["DC", [["ST"], ["CAM"], ["LW", "RW"]]];

// clave -> [nombre_largo, [slots], categoria]
export const FORMACIONES = {
  "4-3-3": ["4-3-3 (ofensivo)", [POR, DFD, DFC, DFC, DFI, MCD, MC, MC, EI, DC, ED], "ofensivo"],
  "4-4-2": ["4-4-2 (clasico)", [POR, DFD, DFC, DFC, DFI, MD, MC, MC, MI, DC, DC], "balanceado"],
  "5-3-2": ["5-3-2 (defensivo)", [POR, DFD, DFC, DFC, DFC, DFI, MCD, MC, MC, DC, DC], "defensivo"],
  "4-2-3-1": ["4-2-3-1 (balanceado)", [POR, DFD, DFC, DFC, DFI, MCD, MCD, MI, MCO, MD, DC], "balanceado"],
  "4-2-1-3": ["4-2-1-3 (rapido)", [POR, DFD, DFC, DFC, DFI, MCD, MCD, MCO, EI, DC, ED], "rapido"],
  "3-4-3": ["3-4-3 (ofensivo)", [POR, DFC, DFC, DFC, MD, MC, MC, MI, EI, DC, ED], "ofensivo"],
  "4-1-2-1-2": ["4-1-2-1-2 (diamante)", [POR, DFD, DFC, DFC, DFI, MCD, MC, MC, MCO, DC, DC], "balanceado"],
  "4-3-2-1": ["4-3-2-1 (arbol)", [POR, DFD, DFC, DFC, DFI, MCD, MC, MC, MCO, MCO, DC], "ofensivo"],
};
export const FORMACION_POR_DEFECTO = "4-2-3-1";

// En que destaca cada formacion (se muestra junto al selector).
export const DESTACA_FORMACION = {
  "4-3-3": "Presion alta y amplitud: ataque demoledor por bandas.",
  "4-4-2": "Equilibrio clasico con dos puntas y juego por fuera.",
  "5-3-2": "Muro defensivo: ideal para aguantar y salir al contragolpe.",
  "4-2-3-1": "La mas equilibrada del meta: doble pivote solido y un '10'.",
  "4-2-1-3": "Contragolpes verticales con tres puntas anchas y rapidas.",
  "3-4-3": "Muy ofensiva: domina el mediocampo y presiona arriba.",
  "4-1-2-1-2": "Diamante en el medio: control total del centro.",
  "4-3-2-1": "Dos mediapuntas: juego asociativo por dentro (arbol de navidad).",
};

// Coordenadas relativas (x, y en 0..1) de cada etiqueta de slot para dibujar el
// campo. y=0 es la porteria propia (abajo), y=1 el ataque (arriba); en el
// render web se invierte.
export const COORDS_SLOT = {
  POR: [0.50, 0.06],
  DFI: [0.16, 0.24], DFC: [0.50, 0.20], DFD: [0.84, 0.24],
  MCD: [0.50, 0.40],
  MI: [0.16, 0.55], MC: [0.50, 0.55], MD: [0.84, 0.55],
  MCO: [0.50, 0.70],
  EI: [0.18, 0.86], ED: [0.82, 0.86], DC: [0.50, 0.90],
};

// ---------------------------------------------------------------------------
// Pesos de los 6 stats por posicion, para calcular una "aptitud de rol" (0..1).
// Orden de stats: velocidad, tiro, pase, regate, defensa, fisico.
// ---------------------------------------------------------------------------
export const PESOS_POSICION = {
  GK: { velocidad: .05, tiro: .10, pase: .20, regate: .25, defensa: .30, fisico: .10 },
  CB: { velocidad: .15, tiro: .02, pase: .10, regate: .08, defensa: .40, fisico: .25 },
  RB: { velocidad: .25, tiro: .05, pase: .18, regate: .15, defensa: .25, fisico: .12 },
  LB: { velocidad: .25, tiro: .05, pase: .18, regate: .15, defensa: .25, fisico: .12 },
  CDM: { velocidad: .12, tiro: .10, pase: .22, regate: .16, defensa: .28, fisico: .12 },
  CM: { velocidad: .12, tiro: .15, pase: .28, regate: .22, defensa: .13, fisico: .10 },
  CAM: { velocidad: .14, tiro: .20, pase: .26, regate: .28, defensa: .04, fisico: .08 },
  LM: { velocidad: .24, tiro: .14, pase: .20, regate: .26, defensa: .06, fisico: .10 },
  RM: { velocidad: .24, tiro: .14, pase: .20, regate: .26, defensa: .06, fisico: .10 },
  LW: { velocidad: .26, tiro: .18, pase: .16, regate: .30, defensa: .02, fisico: .08 },
  RW: { velocidad: .26, tiro: .18, pase: .16, regate: .30, defensa: .02, fisico: .08 },
  ST: { velocidad: .22, tiro: .34, pase: .08, regate: .20, defensa: .02, fisico: .14 },
};

// PlayStyles relevantes por posicion (para el bonus de rol en el armado del 11).
export const PS_RELEVANTES = {
  GK: new Set(["Rush Out", "Far Reach", "Footwork", "Cross Claimer", "Deflector", "Far Throw", "Aerial Fortress"]),
  CB: new Set(["Anticipate", "Intercept", "Block", "Slide Tackle", "Aerial", "Bruiser", "Power Header", "Jockey"]),
  RB: new Set(["Quick Step", "Rapid", "Intercept", "Anticipate", "Whipped Pass", "Relentless", "Press Proven", "Jockey"]),
  LB: new Set(["Quick Step", "Rapid", "Intercept", "Anticipate", "Whipped Pass", "Relentless", "Press Proven", "Jockey"]),
  CDM: new Set(["Intercept", "Anticipate", "Block", "Slide Tackle", "Press Proven", "Bruiser", "Long Ball", "Relentless", "Enforcer"]),
  CM: new Set(["Incisive Pass", "Pinged Pass", "Tiki Taka", "Press Proven", "Long Ball", "Power Shot", "Relentless"]),
  CAM: new Set(["Incisive Pass", "Tiki Taka", "Technical", "First Touch", "Flair", "Pinged Pass", "Finesse Shot", "Trickster"]),
  LM: new Set(["Rapid", "Quick Step", "Technical", "Trickster", "Whipped Pass", "First Touch"]),
  RM: new Set(["Rapid", "Quick Step", "Technical", "Trickster", "Whipped Pass", "First Touch"]),
  LW: new Set(["Rapid", "Quick Step", "Technical", "Trickster", "Flair", "Finesse Shot", "Trivela", "First Touch"]),
  RW: new Set(["Rapid", "Quick Step", "Technical", "Trickster", "Flair", "Finesse Shot", "Trivela", "First Touch"]),
  ST: new Set(["Finesse Shot", "Power Shot", "Chip Shot", "Rapid", "Acrobatic", "Power Header", "Trivela", "First Touch"]),
};

// Penalizacion (en puntos de media equivalentes) por jugar fuera de la posicion
// natural, segun el tier del slot en el que encaja el jugador.
export const PENALIZACION_TIER = [0.0, 3.0, 6.0];
