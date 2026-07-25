"""Constantes y configuracion central del programa.

Aqui viven las cosas que antes estaban repartidas y duplicadas: el catalogo de
PlayStyles (estaba en futgg_data y ademas una lista suelta en la UI), el mapa de
alias, las formaciones y los pesos por posicion. Tener una unica fuente de verdad
evita que la UI y la capa de datos se desincronicen.
"""

from __future__ import annotations

import os
import sys

# ---------------------------------------------------------------------------
# Rutas: la cache es un dato de USUARIO (mutable, re-descargable), asi que va en
# el directorio de datos del sistema, no junto al codigo. El seed de respaldo si
# viaja con el paquete (solo lectura).
# ---------------------------------------------------------------------------
PAQUETE_DIR = os.path.dirname(os.path.abspath(__file__))
SEED_RUTA = os.path.join(PAQUETE_DIR, "data", "seed.json")


def _dir_datos_usuario() -> str:
    """Directorio de datos de usuario por SO (sin dependencias externas)."""
    if sys.platform == "darwin":
        base = os.path.expanduser("~/Library/Application Support")
    elif sys.platform.startswith("win"):
        base = os.environ.get("APPDATA", os.path.expanduser("~"))
    else:
        base = os.environ.get("XDG_DATA_HOME", os.path.expanduser("~/.local/share"))
    return os.path.join(base, "EntrenadorFC26")


CACHE_RUTA = os.path.join(_dir_datos_usuario(), "jugadores_cache.json")
PLANTILLAS_RUTA = os.path.join(_dir_datos_usuario(), "plantillas.json")
MI_CLUB_RUTA = os.path.join(_dir_datos_usuario(), "mi_club.json")
CONFIG_RUTA = os.path.join(_dir_datos_usuario(), "config.json")  # ajustes (p. ej. API key)

# Umbral minimo de jugadores para aceptar una descarga como valida. Por debajo
# de esto tratamos la respuesta como sospechosa (API cambiada, respuesta vacia)
# y NO machacamos la cache buena.
MINIMO_JUGADORES_VALIDOS = 50

# ---------------------------------------------------------------------------
# Fuentes segun SO (evita el fallback silencioso de fuentes en macOS).
# ---------------------------------------------------------------------------
if sys.platform == "darwin":
    UI_FONT = "Helvetica Neue"
    MONO_FONT = "Menlo"
elif sys.platform.startswith("win"):
    UI_FONT = "Segoe UI"
    MONO_FONT = "Consolas"
else:
    UI_FONT = "DejaVu Sans"
    MONO_FONT = "DejaVu Sans Mono"

# Tema (oscuro por defecto; la UI puede alternar a claro).
# El menu seleccionador (sidebar) sigue el tema (claves "barra_*"), sin color
# propio: barra=fondo, barra_texto=texto, etc.
TEMA_OSCURO = {
    "fondo": "#0f172a", "panel": "#111827", "salida": "#0b1220",
    "texto": "#e2e8f0", "titulo": "#f8fafc", "sutil": "#94a3b8",
    "borde": "#334155", "acento": "#2563eb", "peligro": "#dc2626",
    "ok": "#059669", "fila_alt": "#0b1626", "seleccion": "#1e3a8a",
    "barra": "#0f172a", "barra_texto": "#e2e8f0", "barra_sutil": "#94a3b8",
    "barra_btn": "#111827", "barra_btn_acento": "#2563eb", "barra_linea": "#334155",
}
TEMA_CLARO = {
    "fondo": "#f1f5f9", "panel": "#ffffff", "salida": "#ffffff",
    "texto": "#0f172a", "titulo": "#0f172a", "sutil": "#475569",
    "borde": "#cbd5e1", "acento": "#2563eb", "peligro": "#dc2626",
    "ok": "#059669", "fila_alt": "#f8fafc", "seleccion": "#bfdbfe",
    "barra": "#e2e8f0", "barra_texto": "#0f172a", "barra_sutil": "#475569",
    "barra_btn": "#ffffff", "barra_btn_acento": "#2563eb", "barra_linea": "#cbd5e1",
}

# ---------------------------------------------------------------------------
# Mapa de EA IDs de playstyles -> nombre legible (del propio bundle de FUT.GG).
# ---------------------------------------------------------------------------
PLAYSTYLES: dict[int, str] = {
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
}

# Variantes de nombre (legal completo) -> nombre canonico (habitual).
ALIAS_NOMBRES: dict[str, str] = {
    "Vinícius José de Oliveira Júnior": "Vinícius Jr.",
    "Nuno Alexandre Tavares Mendes": "Nuno Mendes",
    "Rodrigo Hernández Cascante": "Rodri",
}

# ---------------------------------------------------------------------------
# Formaciones. Cada slot = (etiqueta, tiers de posiciones elegibles).
# El tier 0 es la posicion natural; los siguientes son suplencias (con
# penalizacion creciente en el scoring). Catalogo ampliado respecto a las 4
# originales.
# ---------------------------------------------------------------------------
POR = ("POR", [["GK"]])
DFD = ("DFD", [["RB"], ["RM", "RW"], ["CB", "LB"]])
DFI = ("DFI", [["LB"], ["LM", "LW"], ["CB", "RB"]])
DFC = ("DFC", [["CB"], ["CDM"], ["RB", "LB"]])
MCD = ("MCD", [["CDM"], ["CM"], ["CB"]])
MC = ("MC", [["CM"], ["CDM", "CAM"]])
MCO = ("MCO", [["CAM"], ["CM"], ["LW", "RW"]])
MI = ("MI", [["LM"], ["LW"], ["CM", "CAM"]])
MD = ("MD", [["RM"], ["RW"], ["CM", "CAM"]])
EI = ("EI", [["LW"], ["LM"], ["CAM", "ST"]])
ED = ("ED", [["RW"], ["RM"], ["CAM", "ST"]])
DC = ("DC", [["ST"], ["CAM"], ["LW", "RW"]])

# Cada entrada: clave -> (etiqueta_larga, [slots], "categoria")
FORMACIONES: dict[str, tuple] = {
    "4-3-3":   ("4-3-3 (ofensivo)",   [POR, DFD, DFC, DFC, DFI, MCD, MC, MC, EI, DC, ED], "ofensivo"),
    "4-4-2":   ("4-4-2 (clasico)",    [POR, DFD, DFC, DFC, DFI, MD, MC, MC, MI, DC, DC], "balanceado"),
    "5-3-2":   ("5-3-2 (defensivo)",  [POR, DFD, DFC, DFC, DFC, DFI, MCD, MC, MC, DC, DC], "defensivo"),
    "4-2-3-1": ("4-2-3-1 (balanceado)", [POR, DFD, DFC, DFC, DFI, MCD, MCD, MI, MCO, MD, DC], "balanceado"),
    "4-2-1-3": ("4-2-1-3 (rapido)",   [POR, DFD, DFC, DFC, DFI, MCD, MCD, MCO, EI, DC, ED], "rapido"),
    "3-4-3":   ("3-4-3 (ofensivo)",   [POR, DFC, DFC, DFC, MD, MC, MC, MI, EI, DC, ED], "ofensivo"),
    "4-1-2-1-2": ("4-1-2-1-2 (diamante)", [POR, DFD, DFC, DFC, DFI, MCD, MC, MC, MCO, DC, DC], "balanceado"),
    "4-3-2-1": ("4-3-2-1 (arbol)",    [POR, DFD, DFC, DFC, DFI, MCD, MC, MC, MCO, MCO, DC], "ofensivo"),
}
FORMACION_POR_DEFECTO = "4-2-3-1"

# En que destaca cada formacion (se muestra junto al selector).
DESTACA_FORMACION: dict[str, str] = {
    "4-3-3": "Presion alta y amplitud: ataque demoledor por bandas.",
    "4-4-2": "Equilibrio clasico con dos puntas y juego por fuera.",
    "5-3-2": "Muro defensivo: ideal para aguantar y salir al contragolpe.",
    "4-2-3-1": "La mas equilibrada del meta: doble pivote solido y un '10'.",
    "4-2-1-3": "Contragolpes verticales con tres puntas anchas y rapidas.",
    "3-4-3": "Muy ofensiva: domina el mediocampo y presiona arriba.",
    "4-1-2-1-2": "Diamante en el medio: control total del centro.",
    "4-3-2-1": "Dos mediapuntas: juego asociativo por dentro (arbol de navidad).",
}

# Coordenadas relativas (x, y en 0..1) de cada etiqueta de slot para dibujar el
# campo. y=0 es la porteria propia (abajo), y=1 el ataque (arriba); en el Canvas
# se invierte. Sirve para todas las formaciones (se posiciona por etiqueta y, si
# una formacion repite etiqueta, la app reparte en X).
COORDS_SLOT: dict[str, tuple[float, float]] = {
    "POR": (0.50, 0.06),
    "DFI": (0.16, 0.24), "DFC": (0.50, 0.20), "DFD": (0.84, 0.24),
    "MCD": (0.50, 0.40),
    "MI": (0.16, 0.55), "MC": (0.50, 0.55), "MD": (0.84, 0.55),
    "MCO": (0.50, 0.70),
    "EI": (0.18, 0.86), "ED": (0.82, 0.86), "DC": (0.50, 0.90),
}

# ---------------------------------------------------------------------------
# Pesos de los 6 stats por posicion, para calcular una "aptitud de rol" (0..1).
# Se usa como desempate fino entre jugadores de la misma media y como columna
# informativa. Orden de stats: velocidad, tiro, pase, regate, defensa, fisico.
# ---------------------------------------------------------------------------
_ST = ("velocidad", "tiro", "pase", "regate", "defensa", "fisico")
PESOS_POSICION: dict[str, dict[str, float]] = {
    "GK":  {"velocidad": .05, "tiro": .10, "pase": .20, "regate": .25, "defensa": .30, "fisico": .10},
    "CB":  {"velocidad": .15, "tiro": .02, "pase": .10, "regate": .08, "defensa": .40, "fisico": .25},
    "RB":  {"velocidad": .25, "tiro": .05, "pase": .18, "regate": .15, "defensa": .25, "fisico": .12},
    "LB":  {"velocidad": .25, "tiro": .05, "pase": .18, "regate": .15, "defensa": .25, "fisico": .12},
    "CDM": {"velocidad": .12, "tiro": .10, "pase": .22, "regate": .16, "defensa": .28, "fisico": .12},
    "CM":  {"velocidad": .12, "tiro": .15, "pase": .28, "regate": .22, "defensa": .13, "fisico": .10},
    "CAM": {"velocidad": .14, "tiro": .20, "pase": .26, "regate": .28, "defensa": .04, "fisico": .08},
    "LM":  {"velocidad": .24, "tiro": .14, "pase": .20, "regate": .26, "defensa": .06, "fisico": .10},
    "RM":  {"velocidad": .24, "tiro": .14, "pase": .20, "regate": .26, "defensa": .06, "fisico": .10},
    "LW":  {"velocidad": .26, "tiro": .18, "pase": .16, "regate": .30, "defensa": .02, "fisico": .08},
    "RW":  {"velocidad": .26, "tiro": .18, "pase": .16, "regate": .30, "defensa": .02, "fisico": .08},
    "ST":  {"velocidad": .22, "tiro": .34, "pase": .08, "regate": .20, "defensa": .02, "fisico": .14},
}

# PlayStyles relevantes por posicion (para el bonus de rol en el armado del 11).
PS_RELEVANTES: dict[str, set[str]] = {
    "GK":  {"Rush Out", "Far Reach", "Footwork", "Cross Claimer", "Deflector", "Far Throw", "Aerial Fortress"},
    "CB":  {"Anticipate", "Intercept", "Block", "Slide Tackle", "Aerial", "Bruiser", "Power Header", "Jockey"},
    "RB":  {"Quick Step", "Rapid", "Intercept", "Anticipate", "Whipped Pass", "Relentless", "Press Proven", "Jockey"},
    "LB":  {"Quick Step", "Rapid", "Intercept", "Anticipate", "Whipped Pass", "Relentless", "Press Proven", "Jockey"},
    "CDM": {"Intercept", "Anticipate", "Block", "Slide Tackle", "Press Proven", "Bruiser", "Long Ball", "Relentless", "Enforcer"},
    "CM":  {"Incisive Pass", "Pinged Pass", "Tiki Taka", "Press Proven", "Long Ball", "Power Shot", "Relentless"},
    "CAM": {"Incisive Pass", "Tiki Taka", "Technical", "First Touch", "Flair", "Pinged Pass", "Finesse Shot", "Trickster"},
    "LM":  {"Rapid", "Quick Step", "Technical", "Trickster", "Whipped Pass", "First Touch"},
    "RM":  {"Rapid", "Quick Step", "Technical", "Trickster", "Whipped Pass", "First Touch"},
    "LW":  {"Rapid", "Quick Step", "Technical", "Trickster", "Flair", "Finesse Shot", "Trivela", "First Touch"},
    "RW":  {"Rapid", "Quick Step", "Technical", "Trickster", "Flair", "Finesse Shot", "Trivela", "First Touch"},
    "ST":  {"Finesse Shot", "Power Shot", "Chip Shot", "Rapid", "Acrobatic", "Power Header", "Trivela", "First Touch"},
}

# Penalizacion (en puntos de media equivalentes) por jugar fuera de la posicion
# natural, segun el tier del slot en el que encaja el jugador.
PENALIZACION_TIER = (0.0, 3.0, 6.0)
