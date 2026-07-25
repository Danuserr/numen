"""Entrenador FC 26 — herramienta de scouting y armado de alineaciones.

Descarga la base de jugadores de EA SPORTS FC 26 desde FUT.GG, la cachea, y
ayuda a armar el 11 ideal por formacion, comparar jugadores y filtrar el plantel.

Estructura del paquete:
    config      -> constantes (formaciones, playstyles, pesos, rutas, tema)
    models      -> el modelo de dominio `Jugador` (dataclass tipada)
    domain/     -> logica pura (scoring, alineaciones, analisis) sin UI ni red
    data/       -> acceso a FUT.GG, adaptador y repositorio con cache
    ui/         -> interfaz Tkinter (presenter headless + app + campo)
"""

__version__ = "1.0.0"
