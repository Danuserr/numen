#!/usr/bin/env python3
"""Descarga los DCP (SBC) activos de FC 26 desde FUT.GG -> data/sbc.json.

Cada DCP se recorta a lo esencial (nombre, premio, costo de mercado, cuándo
expira y los requisitos en texto de cada reto) para que el archivo sea liviano.
Pensado para correr en local y en CI (GitHub Actions) cada 6 h, junto al seed.
"""
from __future__ import annotations

import json
import os
import sys
import time

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, REPO)

from entrenador_fc26.data import futgg_client

API = "https://www.fut.gg/api/fut/sbc/26/"
SALIDA = os.path.join(REPO, "data", "sbc.json")
MIN_DCP = 10  # guardia: no sobreescribir con una lista raquítica (posible bloqueo)


def log(msg: str) -> None:
    print(msg, flush=True)


def _recortar_reto(c: dict) -> dict:
    """Solo lo que sirve para mostrar y para resolver con tus cartas."""
    return {
        "nombre": c.get("name"),
        "requisitos": c.get("requirementsText") or [],
        "costo_mas_barato": c.get("cheapestSolutionPrice"),
    }


def _recortar_dcp(s: dict) -> dict:
    premios = s.get("awards") or []
    premio = None
    if premios:
        p = premios[0]
        premio = {"count": p.get("count"), "no_negociable": p.get("isUntradeable")}
    return {
        "id": s.get("id"),
        "ea_id": s.get("eaId"),
        "nombre": s.get("name"),
        "descripcion": s.get("description"),
        "categoria": (s.get("category") or {}).get("name"),
        "expira_en": s.get("expiresIn"),
        "fin": s.get("endTime"),
        "costo": s.get("cost"),
        "repetible": bool(s.get("isRepeatable")),
        "n_retos": s.get("challengesCount"),
        "imagen": s.get("imageUrl"),
        "url": s.get("url"),
        "es_nuevo": bool(s.get("isNew")),
        "premio": premio,
        "retos": [_recortar_reto(c) for c in (s.get("challenges") or [])],
    }


def descargar(opciones) -> list[dict]:
    dcps: list[dict] = []
    page = 1
    while True:
        datos = futgg_client._pedir_json(f"{API}?page={page}", opciones)
        lote = datos.get("data") or []
        if not lote:
            break
        dcps.extend(lote)
        log(f"  página {page}: +{len(lote)} DCP (acumulado {len(dcps)})")
        siguiente = datos.get("next")
        if not siguiente:
            break
        page = siguiente
        time.sleep(0.3)
    return dcps


def main() -> None:
    opciones = futgg_client.OpcionesDescarga()
    log("Descargando los DCP activos de FC 26 desde FUT.GG…")
    crudos = descargar(opciones)
    if len(crudos) < MIN_DCP:
        log(f"ABORTO: solo {len(crudos)} DCP (< {MIN_DCP}). Posible bloqueo; no sobreescribo.")
        sys.exit(1)
    dcps = [_recortar_dcp(s) for s in crudos]
    os.makedirs(os.path.dirname(SALIDA), exist_ok=True)
    tmp = SALIDA + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump(dcps, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, SALIDA)
    log(f"OK: {len(dcps)} DCP -> data/sbc.json ({os.path.getsize(SALIDA) // 1024} KB)")


if __name__ == "__main__":
    main()
