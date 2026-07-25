"""Adaptador: traduce una carta cruda de FUT.GG al modelo `Jugador`.

Separa el ACCESO a datos (futgg_client) de la FORMA del dominio. Si algun dia se
anade otra fuente, basta escribir otro adaptador que produzca `Jugador`.

Mejoras respecto al original:
  - Separa PlayStyles normales de los '+' (antes se fusionaban y se perdia la
    distincion, que en FC 26 es justo lo que diferencia a una carta).
  - Captura liga/nacion/club si la carta los trae (para quimica/filtros futuros).
  - Coacciona tipos (via Jugador.from_dict / _int), asi la cache nunca guarda
    None ni strings en los campos numericos.
"""

from __future__ import annotations

from typing import Optional

from ..models import Jugador, _int, _precio
from .. import config


def _nombre_de(carta: dict) -> str:
    for clave in ("commonName", "cardName", "nickname"):
        val = carta.get(clave)
        if val:
            return val
    nombre = " ".join(x for x in (carta.get("firstName"), carta.get("lastName")) if x)
    return nombre or f"Jugador {carta.get('eaId', '?')}"


def _nombres_playstyle(ids) -> list[str]:
    nombres: list[str] = []
    for i in ids or []:
        nombre = config.PLAYSTYLES.get(i)
        if nombre and nombre not in nombres:
            nombres.append(nombre)
    return nombres


def _nombre_entidad(carta: dict, *claves: str) -> Optional[str]:
    """Nombre de una entidad anidada (league/nation/club vienen como dicts con
    'name'); tolera que sea un dict, un string o que falte."""
    for c in claves:
        v = carta.get(c)
        if isinstance(v, dict):
            nombre = v.get("name")
            if nombre:
                return str(nombre)
        elif v:
            return str(v)
    return None


def carta_a_jugador(carta: dict) -> Jugador:
    fs = carta.get("faceStatsV2") or {}
    posicion = carta.get("position", "") or ""

    if posicion == "GK":
        # Los porteros no traen los 6 stats normales; usamos sus stats de portero
        # para que su "media" sea coherente y el puesto POR se pueda llenar.
        velocidad = fs.get("gkFaceSpeed", 0)
        tiro = fs.get("gkFaceKicking", 0)
        pase = fs.get("gkFaceHandling", 0)
        regate = fs.get("gkFaceReflexes", 0)
        defensa = fs.get("gkFacePositioning", 0)
        fisico = fs.get("gkFaceDiving", 0)
    else:
        velocidad = fs.get("facePace", 0)
        tiro = fs.get("faceShooting", 0)
        pase = fs.get("facePassing", 0)
        regate = fs.get("faceDribbling", 0)
        defensa = fs.get("faceDefending", 0)
        fisico = fs.get("facePhysicality", 0)

    return Jugador(
        nombre=_nombre_de(carta),
        posicion=posicion,
        velocidad=_int(velocidad),
        tiro=_int(tiro),
        pase=_int(pase),
        regate=_int(regate),
        defensa=_int(defensa),
        fisico=_int(fisico),
        playstyles=_nombres_playstyle(carta.get("playStyleEaIds")),
        playstyles_plus=_nombres_playstyle(carta.get("playStylePlusEaIds")),
        media=_int(carta.get("overall", 0)),
        genero="F" if carta.get("gender") == 2 else "M",
        carta=carta.get("rarityName") or carta.get("quality") or "",
        ea_base_id=carta.get("basePlayerEaId"),
        liga=_nombre_entidad(carta, "league", "leagueName"),
        nacion=_nombre_entidad(carta, "nation", "nationName"),
        club=_nombre_entidad(carta, "club", "uniqueClub", "clubName", "teamName"),
        # La carta ORIGINAL completa (con media, stats, banderas...) es
        # cardImageUrl; imageUrl es solo el render del jugador.
        imagen_url=carta.get("cardImageUrl") or carta.get("imageUrl"),
        pie=carta.get("foot"),
        altura=_int(carta.get("height")) or None,
        posiciones_alt=list(carta.get("alternativePositions") or []),
        # None = no negociable (se preserva); cualquier otra cosa se coacciona a int,
        # porque todo el dominio ordena y hace aritmetica con el precio.
        precio=_precio(carta.get("price")),
        es_icono=bool(carta.get("isIcon")),
        es_heroe=bool(carta.get("isHero")),
        es_sbc=bool(carta.get("isSbc")),
        es_objetivo=bool(carta.get("isObjective")),
        es_evolution=bool(carta.get("isEvolutionPlayerItem")
                          or carta.get("isMyEvolutionsPlayerItem") or carta.get("evolutionId")),
        rareza=carta.get("rarityName"),
        pie_malo=_int(carta.get("weakFoot")),
        filigranas=_int(carta.get("skillMoves")),
        aceleracion=carta.get("accelerateType"),
        wr_ataque=carta.get("attackingWorkrate"),
        wr_defensa=carta.get("defensiveWorkrate"),
    )


def cartas_a_jugadores(cartas: list[dict]) -> list[Jugador]:
    """Convierte y deduplica: una entrada por persona real, con su mejor carta
    (mayor media). Ordenada de mayor a menor media."""
    vistos: dict[object, Jugador] = {}
    orden: list[object] = []
    for c in cartas:
        j = carta_a_jugador(c)
        clave = j.ea_base_id if j.ea_base_id is not None else j.nombre
        anterior = vistos.get(clave)
        if anterior is None:
            vistos[clave] = j
            orden.append(clave)
        elif j.media > anterior.media:
            vistos[clave] = j
    jugadores = [vistos[k] for k in orden]
    jugadores.sort(key=lambda j: j.media, reverse=True)
    return jugadores
