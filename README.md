# The Squad — FC 26

Armador de equipos de **EA SPORTS FC 26 / Ultimate Team**: química, precios,
presupuesto, SBC, "mi club", DT local (IA) y export. Es una **web estática (PWA)**
que corre 100% en el navegador; los datos de jugadores vienen de un `data/seed.json`
que se regenera automáticamente desde **FUT.GG**.

## Estructura

```
index.html · style.css · app.js      # la app (ES modules)
js/                                  # dominio portado a JS (química, sbc, optimizar, IA…)
icons/                               # íconos de la PWA
data/seed.json                       # catálogo de jugadores (generado; se commitea)
scripts/generar_seed.py              # regenera data/seed.json desde FUT.GG
entrenador_fc26/                     # descargador probado (subset: models/config/data)
.github/workflows/refresh.yml        # robot: re-descarga cada 6 h y republica
```

## El robot (auto-actualización cada 6 h)

Un GitHub Action corre en cron cada 6 horas:

1. Ejecuta `python scripts/generar_seed.py` → baja el catálogo de FC26 desde FUT.GG.
2. Si el seed cambió, hace commit de `data/seed.json`.
3. GitHub Pages republica el sitio con los datos frescos.

Guardia: si FUT.GG devuelve muy pocos jugadores (posible bloqueo anti-bot), el
script **aborta sin sobreescribir** el seed, para no publicar datos rotos.

## Correr en local

```bash
python3 -m http.server 8000     # y abrir http://localhost:8000
```

Regenerar el catálogo a mano:

```bash
python3 scripts/generar_seed.py
```

## Notas

- Las **fotos de las cartas** se cargan del CDN público de FUT.GG (campo
  `imagen_url` de cada jugador). Con internet se ven reales; sin internet caen a
  una silueta.
- Sin dependencias de terceros: la app es HTML/CSS/JS y el scraper usa solo la
  librería estándar de Python.
