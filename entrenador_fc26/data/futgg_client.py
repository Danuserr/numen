"""Cliente HTTP de FUT.GG: SOLO habla con la red y devuelve cartas crudas.

No conoce el modelo `Jugador` (de eso se encarga el adaptador). Mejoras de
robustez frente a la version original:
  - Detecta respuestas que NO son JSON (p. ej. un HTML de bloqueo de Cloudflare
    o una pagina de mantenimiento con status 200) y las envuelve en ErrorFutGG,
    en vez de reventar con un "Expecting value: line 1 column 1" incomprensible.
  - Clasifica los errores: un 404/403 permanente no se reintenta 3 veces; un 429
    respeta la cabecera Retry-After.
  - timeout, pausa y reintentos son parametros configurables (no hardcodeados).
  - Sin sleep inutil despues del ultimo intento.
"""

from __future__ import annotations

import json
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from typing import Callable, Optional

# Endpoint publico que usa la propia web de FUT.GG. 30 cartas por pagina;
# sorts=-overall las ordena de mejor a peor media.
API_JUGADORES = "https://www.fut.gg/api/fut/players/v2/26/"

_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) "
        "Chrome/120.0 Safari/537.36"
    ),
    "Accept": "application/json",
}


class ErrorFutGG(Exception):
    """Cualquier fallo al hablar con la API de FUT.GG."""


@dataclass
class OpcionesDescarga:
    paginas: int = 25
    incluir_porteros: bool = True
    incluir_gama_media: bool = True    # también cartas de gama media/baja (SBC, equipos baratos)
    # El suelo estaba en 78: sin cartas por debajo no existe el "fodder" barato que
    # alimenta cualquier SBC real, y exigir química multiplicaba el coste por ~20 (no
    # porque el solver fuera malo, sino porque no había cartas baratas que compartieran
    # liga). Con la guardia de frescura de 6 h, las páginas extra salen baratas.
    media_desde: int = 60              # muestreo por nivel de media (inclusive)
    media_hasta: int = 87
    paginas_por_media: int = 2         # ~60 cartas por nivel de media
    timeout: float = 30.0
    reintentos: int = 3
    espera: float = 1.5      # backoff base entre reintentos
    pausa: float = 0.25      # cortesia entre paginas


def _pedir_json(url: str, opciones: OpcionesDescarga) -> dict:
    """GET a `url` y devuelve el JSON parseado. Reintenta solo lo que tiene
    sentido reintentar; distingue 'no es JSON' de 'fallo de red'."""
    ultimo_error: Optional[Exception] = None
    for intento in range(opciones.reintentos):
        try:
            req = urllib.request.Request(url, headers=_HEADERS)
            with urllib.request.urlopen(req, timeout=opciones.timeout) as resp:
                ctype = (resp.headers.get_content_type() or "").lower()
                cuerpo = resp.read()
                try:
                    texto = cuerpo.decode("utf-8")
                except UnicodeDecodeError as e:
                    raise ErrorFutGG(
                        f"Respuesta no decodificable de FUT.GG ({url}): {e}"
                    ) from e
                if "json" not in ctype and not texto.lstrip().startswith(("{", "[")):
                    # Casi seguro un HTML de bloqueo/mantenimiento, no datos.
                    raise ErrorFutGG(
                        "FUT.GG devolvio contenido que no es JSON "
                        f"(content-type={ctype!r}); posible bloqueo anti-bot o "
                        "cambio de la API."
                    )
                try:
                    return json.loads(texto)
                except json.JSONDecodeError as e:
                    raise ErrorFutGG(
                        f"FUT.GG devolvio un cuerpo no-JSON ({url}): {e}"
                    ) from e
        except urllib.error.HTTPError as e:
            # 4xx (salvo 429) son permanentes: no tiene sentido reintentar.
            if e.code == 429:
                espera = _retry_after(e, opciones.espera * (intento + 1))
                ultimo_error = e
            elif 400 <= e.code < 500:
                raise ErrorFutGG(f"FUT.GG respondio {e.code} para {url}: {e.reason}") from e
            else:
                ultimo_error = e
                espera = opciones.espera * (intento + 1)
            if intento < opciones.reintentos - 1:
                time.sleep(espera)
        except (urllib.error.URLError, TimeoutError) as e:
            ultimo_error = e
            if intento < opciones.reintentos - 1:
                time.sleep(opciones.espera * (intento + 1))
    raise ErrorFutGG(f"No se pudo contactar a FUT.GG ({url}): {ultimo_error}")


_RETRY_AFTER_MAX = 30.0  # tope: un Retry-After enorme no debe colgar el hilo (y el spinner)


def _retry_after(err: urllib.error.HTTPError, defecto: float) -> float:
    try:
        valor = err.headers.get("Retry-After")
        if valor:
            # Acotado: el header lo controla el servidor; 'Retry-After: 3600' no debe
            # dormir el hilo de la petición una hora.
            return min(float(valor), _RETRY_AFTER_MAX)
    except (ValueError, AttributeError):
        pass
    return min(defecto, _RETRY_AFTER_MAX)


def descargar_cartas(
    opciones: Optional[OpcionesDescarga] = None,
    progreso: Optional[Callable[[str], None]] = None,
    cancelar: Optional[Callable[[], bool]] = None,
) -> list[dict]:
    """Descarga las cartas crudas mejor valoradas (jugadores de campo + porteros).

    Devuelve la lista de dicts crudos de FUT.GG (sin convertir ni deduplicar).
    Lanza ErrorFutGG ante un fallo de red/formato.
    """
    opciones = opciones or OpcionesDescarga()

    def avisar(msg: str) -> None:
        if progreso:
            progreso(msg)

    def abortado() -> bool:
        return bool(cancelar and cancelar())

    cartas: list[dict] = []

    for pagina in range(1, opciones.paginas + 1):
        if abortado():
            break
        avisar(f"Descargando jugadores... pagina {pagina}/{opciones.paginas}")
        url = f"{API_JUGADORES}?page={pagina}&sorts=-overall"
        datos = _pedir_json(url, opciones)
        pagina_cartas = datos.get("data") or []
        if not pagina_cartas:
            break
        cartas.extend(pagina_cartas)
        time.sleep(opciones.pausa)

    if opciones.incluir_porteros and not abortado():
        paginas_gk = max(2, opciones.paginas // 8)
        for pagina in range(1, paginas_gk + 1):
            if abortado():
                break
            avisar(f"Descargando porteros... pagina {pagina}/{paginas_gk}")
            url = f"{API_JUGADORES}?page={pagina}&sorts=-overall&positions=0"
            datos = _pedir_json(url, opciones)
            pagina_cartas = datos.get("data") or []
            if not pagina_cartas:
                break
            cartas.extend(pagina_cartas)
            time.sleep(opciones.pausa)

    # Gama media: muestrear cada nivel de media (78-87 por defecto) para poder armar
    # equipos de media baja / SBC baratos. Bajar por paginas normales seria lentisimo
    # (~300 cartas por nivel), asi que se pide cada media exacta con el filtro overall.
    if opciones.incluir_gama_media and not abortado():
        for media in range(opciones.media_desde, opciones.media_hasta + 1):
            if abortado():
                break
            for pagina in range(1, opciones.paginas_por_media + 1):
                if abortado():
                    break
                avisar(f"Descargando gama media... media {media} (pagina {pagina})")
                url = (f"{API_JUGADORES}?page={pagina}&sorts=-overall"
                       f"&overall__gte={media}&overall__lte={media}")
                datos = _pedir_json(url, opciones)
                pagina_cartas = datos.get("data") or []
                if not pagina_cartas:
                    break
                cartas.extend(pagina_cartas)
                time.sleep(opciones.pausa)

    avisar(f"Descarga de red completa: {len(cartas)} cartas crudas.")
    return cartas
