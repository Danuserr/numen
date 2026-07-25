#!/usr/bin/env python3
"""Regenera data/seed.json con TODO el catálogo de FC26 desde FUT.GG.

El listado global (?sorts=-overall) tope a 10.000 cartas, pero el catálogo real
ronda las ~26k cartas (~16-18k personas). Para traer TODO barremos por nivel de
media EXACTO (overall__gte=m & overall__lte=m) siguiendo el cursor `next`, y
deduplicamos por jugador (su mejor carta) con el adaptador ya probado del repo.

Pensado para correr en local y en CI (GitHub Actions) cada 6 h.
Reutiliza entrenador_fc26.data.{futgg_client,adapter} (solo librería estándar).
"""
from __future__ import annotations

import json
import os
import sys
import time

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, REPO)

from entrenador_fc26.data import futgg_client
from entrenador_fc26.data.adapter import cartas_a_jugadores

API = futgg_client.API_JUGADORES
SEED = os.path.join(REPO, "data", "seed.json")

MEDIA_MAX = 99
MEDIA_MIN = 40
MIN_JUGADORES = 5000     # guardia: no sobreescribir con un seed raquítico (bloqueo)
PAUSA = 0.25             # cortesía entre páginas


def log(msg: str) -> None:
    print(msg, flush=True)


def _paginar(url_base: str, opciones) -> list[dict]:
    """Sigue el cursor `next` de un listado; devuelve todas sus cartas.
    Corta al vaciarse o al perder `next`. Robusto al 404 de borde."""
    cartas: list[dict] = []
    page = 1
    while True:
        url = f"{url_base}&page={page}"
        try:
            datos = futgg_client._pedir_json(url, opciones)
        except futgg_client.ErrorFutGG as e:
            if "respondio 404" in str(e):   # nos pasamos del final del listado
                break
            raise
        data = datos.get("data") or []
        cartas.extend(data)
        siguiente = datos.get("next")
        if not data or not siguiente:
            break
        page = siguiente
        time.sleep(PAUSA)
    return cartas


def descargar_todo(opciones) -> list[dict]:
    """Barre cada nivel de media exacto (de 99 a 40) para cubrir el catálogo
    entero, sorteando el tope de 10.000 del listado global."""
    cartas: list[dict] = []
    for media in range(MEDIA_MAX, MEDIA_MIN - 1, -1):
        base = f"{API}?sorts=-overall&overall__gte={media}&overall__lte={media}"
        nivel = _paginar(base, opciones)
        if nivel:
            cartas.extend(nivel)
            log(f"  media {media}: +{len(nivel)} cartas (acumulado {len(cartas)})")
        time.sleep(PAUSA)
    return cartas


def main() -> None:
    opciones = futgg_client.OpcionesDescarga()
    t0 = time.time()
    log("Descargando el catálogo completo de FC26 desde FUT.GG (por nivel de media)…")
    cartas = descargar_todo(opciones)
    jugadores = cartas_a_jugadores(cartas)
    log(f"Cartas crudas: {len(cartas)} | jugadores únicos: {len(jugadores)} "
        f"| {time.time() - t0:.0f}s")

    if len(jugadores) < MIN_JUGADORES:
        log(f"ABORTO: solo {len(jugadores)} jugadores (< {MIN_JUGADORES}). "
            "Posible bloqueo anti-bot de FUT.GG; NO sobreescribo el seed.")
        sys.exit(1)

    seed = [j.to_dict() for j in jugadores]
    os.makedirs(os.path.dirname(SEED), exist_ok=True)
    tmp = SEED + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(seed, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, SEED)   # escritura atómica
    log(f"OK: {len(jugadores)} jugadores -> data/seed.json "
        f"({os.path.getsize(SEED) // 1024} KB) en {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
