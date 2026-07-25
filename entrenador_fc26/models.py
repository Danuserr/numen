"""Modelo de dominio: `Jugador`.

Antes cada jugador era un dict con claves string sueltas ("nombre", "media"...)
esparcidas por todo el codigo, sin validacion y con la identidad resuelta por
id() del objeto en memoria (fragil). Ahora es una dataclass tipada con una
identidad estable (`ea_base_id`), y la conversion desde/hacia dict vive solo
aqui, en la frontera de datos.
"""

from __future__ import annotations

from dataclasses import dataclass, field, asdict
from typing import Any, Optional

# Los 6 atributos "de cara" en el orden canonico que usa EA / FUT.GG.
STATS = ("velocidad", "tiro", "pase", "regate", "defensa", "fisico")


def _int(valor: Any, defecto: int = 0) -> int:
    """Coacciona a int de forma segura.

    La API puede mandar un stat como null (JSON) o como string ("98"); ambos
    romperian la aritmetica mas adelante. Aqui normalizamos en el borde para que
    el resto del programa nunca vea None ni strings en los campos numericos.
    """
    if isinstance(valor, bool):  # bool es subclase de int; lo tratamos aparte
        return int(valor)
    if isinstance(valor, int):
        return valor
    if isinstance(valor, float):
        # NaN != NaN; lo descartamos
        return int(valor) if valor == valor else defecto
    if isinstance(valor, str):
        try:
            return int(float(valor.strip()))
        except (ValueError, AttributeError):
            return defecto
    return defecto


def _precio(valor: Any) -> Optional[int]:
    """Coacciona el precio de mercado preservando el None.

    A diferencia de los stats, `None` es significativo: la carta no es negociable.
    Pero un precio en string ("20000") romperia el sorted() del optimizador y del
    SBC, asi que todo lo demas se normaliza a int aqui, en la frontera.
    """
    if valor is None or valor == "":
        return None
    return _int(valor)


@dataclass
class Jugador:
    nombre: str
    posicion: str
    velocidad: int = 0
    tiro: int = 0
    pase: int = 0
    regate: int = 0
    defensa: int = 0
    fisico: int = 0
    playstyles: list[str] = field(default_factory=list)
    playstyles_plus: list[str] = field(default_factory=list)
    media: int = 0            # overall real de EA (0 si no se conoce)
    genero: str = "M"          # "M" | "F"
    carta: str = ""            # rareza/version de la carta
    ea_base_id: Optional[int] = None
    # Datos de quimica (pueden faltar segun la fuente; se capturan si estan).
    liga: Optional[str] = None
    nacion: Optional[str] = None
    club: Optional[str] = None
    # Extras de la carta (para foto y desempates deportivos).
    imagen_url: Optional[str] = None       # URL de la carta (webp; se pide en PNG al mostrar)
    pie: Optional[str] = None              # "Right" | "Left"
    altura: Optional[int] = None           # cm
    posiciones_alt: list[str] = field(default_factory=list)
    precio: Optional[int] = None           # precio de mercado en monedas (None si no tradeable)
    es_icono: bool = False                 # carta Icon (bonus de quimica)
    es_heroe: bool = False                 # carta Hero (bonus de quimica)
    es_sbc: bool = False                   # se consigue por SBC
    es_objetivo: bool = False              # se consigue por Objetivos
    es_evolution: bool = False             # es una Evolution
    rareza: Optional[str] = None           # nombre de la rareza/promo (p. ej. "TOTS", "FUTTIES ICON")
    pie_malo: int = 0                      # weak foot (1-5 estrellas)
    filigranas: int = 0                    # skill moves (1-5 estrellas)
    aceleracion: Optional[str] = None      # tipo de aceleracion (CONTROLLED/EXPLOSIVE/LENGTHY)
    wr_ataque: Optional[str] = None        # work rate ofensivo (High/Med/Low)
    wr_defensa: Optional[str] = None       # work rate defensivo

    @property
    def id(self) -> str:
        """Identidad estable del jugador (no depende de id() en memoria)."""
        if self.ea_base_id is not None:
            return f"ea:{self.ea_base_id}"
        return f"nombre:{self.nombre}"

    @property
    def todos_los_playstyles(self) -> list[str]:
        """PlayStyles normales + los '+' (util para busquedas 'tiene X')."""
        return list(self.playstyles) + list(self.playstyles_plus)

    def tiene_playstyle(self, ps: str, solo_plus: bool = False) -> bool:
        if solo_plus:
            return ps in self.playstyles_plus
        return ps in self.playstyles or ps in self.playstyles_plus

    # -- conversion dict <-> Jugador (frontera de datos) --------------------

    @classmethod
    def from_dict(cls, d: dict[str, Any]) -> "Jugador":
        """Crea un Jugador desde un dict del cache o del adaptador de FUT.GG.

        Tolera dicts antiguos (sin playstyles_plus/liga/...) y coacciona tipos.
        """
        return cls(
            nombre=str(d.get("nombre", "") or ""),
            posicion=str(d.get("posicion", "") or ""),
            velocidad=_int(d.get("velocidad")),
            tiro=_int(d.get("tiro")),
            pase=_int(d.get("pase")),
            regate=_int(d.get("regate")),
            defensa=_int(d.get("defensa")),
            fisico=_int(d.get("fisico")),
            playstyles=list(d.get("playstyles") or []),
            playstyles_plus=list(d.get("playstyles_plus") or []),
            media=_int(d.get("media")),
            genero="F" if d.get("genero") == "F" else "M",
            carta=str(d.get("carta", "") or ""),
            ea_base_id=d.get("ea_base_id", d.get("_ea_base")),
            liga=d.get("liga"),
            nacion=d.get("nacion"),
            club=d.get("club"),
            imagen_url=d.get("imagen_url"),
            pie=d.get("pie"),
            altura=d.get("altura"),
            posiciones_alt=list(d.get("posiciones_alt") or []),
            precio=_precio(d.get("precio")),   # blinda caches ya escritas
            es_icono=bool(d.get("es_icono")),
            es_heroe=bool(d.get("es_heroe")),
            es_sbc=bool(d.get("es_sbc")),
            es_objetivo=bool(d.get("es_objetivo")),
            es_evolution=bool(d.get("es_evolution")),
            rareza=d.get("rareza"),
            pie_malo=_int(d.get("pie_malo")),
            filigranas=_int(d.get("filigranas")),
            aceleracion=d.get("aceleracion"),
            wr_ataque=d.get("wr_ataque"),
            wr_defensa=d.get("wr_defensa"),
        )

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)
