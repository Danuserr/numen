# Numen — Estado del proyecto (handoff)

> Documento vivo. Se actualiza a medida que avanzamos. Si se acaban los tokens,
> desde aquí se puede retomar todo sin perder contexto.
> **Última actualización:** rebrand a Numen + DCP verificado.

## Qué es
**Numen** (antes "The Squad"): armador de equipos de EA SPORTS FC 26 / Ultimate
Team. **Web/PWA** que corre 100% en el navegador. Química, precios, presupuesto,
SBC/DCP, "mi club", DT local (IA en español, sin internet), export PNG, y ahora
un **Ayudante de DCP** que usa tus cartas para decirte cuánto ahorras.

## Dónde está / cómo correr
- **Carpeta del proyecto (la buena):** `/Users/konko555/Desktop/the-squad` (repo git, sin remoto aún).
- **App vieja en Python (a limpiar):** `/Users/konko555/Desktop/Fut`.
- **Correr en local:** `cd ~/Desktop/the-squad && python3 -m http.server 8000` → abrir `http://localhost:8000`.
  - Para ver cambios frescos hay que **limpiar el service worker** (en la consola del navegador:
    `navigator.serviceWorker.getRegistrations().then(r=>r.forEach(x=>x.unregister())); caches.keys().then(k=>k.forEach(c=>caches.delete(c)))`) y recargar.
- **Datos:** `data/seed.json` (18.960 jugadores) y `data/sbc.json` (51 DCP).
- **Robot:** `.github/workflows/refresh.yml` corre cada 6 h `scripts/generar_seed.py` + `scripts/generar_sbc.py` y commitea los datos (solo funciona una vez publicado en GitHub).

## ✅ Terminado y verificado
- **Todos los jugadores de FC 26** (18.960, verificados que son FC 26).
- **Interfaz móvil** (barra inferior Cancha/Jugadores/Armar/Ajustes, cancha grande).
- **IA "DT local"**: entiende nombres ("pon a Mbappé"), compara, ~13 intents, perdona typos, tono fácil. *Falta: memoria.*
- **PWA + SEO**: service worker (instalable + offline + no re-baja 14 MB), Open Graph, manifest completo, botón "Instalar".
- **Buscador**: ordena por relevancia, perdona erratas (mesi→Messi), busca por club/liga/país, resalta, "¿quisiste decir…?".
- **DCP (Ayudante de desafíos)**: baja los 51 activos, muestra costo de mercado, y con tus cartas calcula el ahorro (18/51 resolubles; ej. Renato Sanches: 99K→70K, ahorras 29K). Los que piden cartas especiales/límites máx. se marcan "solo mercado".
- **Rebrand a Numen** (título, marca, manifest, Open Graph, textos). *Falta: los iconos.*

## 🔜 Pendiente
1. **Iconos nuevos** — esperando el archivo. El usuario debe guardar el icono como
   `~/Desktop/numen.png` (1024×1024). Luego: `sips` para generar 512/192/apple-180/favicon-32 + maskable, reemplazar `icons/`, y actualizar `sw.js` VERSION.
2. **Memoria de la IA** — que el chat recuerde el equipo/lo anterior ("y ahora más barato"). No empezada.
3. **Guardar tus cartas + código de respaldo** — Decisión tomada: **sin login, 100% gratis**. Se guarda en el aparato (localStorage, ya existe "Mi club") + botón **Exportar/Importar** un código para mover/respaldar. Falta construir el export/import.
4. **Rendimiento** — "Armar óptimo" se congela ~1 s con 18.960 jugadores (peor en móvil). Optimizar.
5. **Limpiar `/Users/konko555/Desktop/Fut`** — el usuario pidió borrar cosas viejas/desactualizadas. **HACER CON CUIDADO**: primero analizar y confirmar qué es basura (cachés, worktrees, builds) vs. el proyecto real, antes de borrar.
6. **Publicar** (GitHub Pages) — ⏸️ **CONGELADO hasta el OK del usuario**. Al publicar: crear repo, subir `sw.js` VERSION, crear `og:image` 1200×630 con el arte, y ajustar las URLs `/numen/` al repo/dominio real (hoy son placeholder `danuserr.github.io/numen/`).

## 🧭 Decisiones tomadas
- **Nombre:** Numen.
- **100% gratis**, sin servidores de pago.
- **Sin login** → datos en el aparato + código de respaldo para moverlos.
- **Claude de verdad:** opcional, "trae tu propia clave" (el usuario paga por uso). La IA **gratis** (local) es lo principal. Deprior­izado.

## ⏳ Decisiones pendientes del usuario
- ¿**Dominio propio**? (hoy las URLs asumen `danuserr.github.io/numen/`).
- ¿Cuándo **publicar**?

## 🗂️ Commits clave (rama main de the-squad)
- Base (app + catálogo + móvil + robot), PWA/SEO+IA, Búsqueda, DCP datos+robot, DCP pantalla (WIP), Rebrand a Numen, y el fix del ahorro. `git log --oneline` para verlos.

## ▶️ Cómo continuar (nueva sesión)
1. Leer este archivo.
2. `git -C ~/Desktop/the-squad log --oneline -12` para ver lo último.
3. Retomar por: iconos (si ya está `numen.png`), memoria de la IA, export/import, y perf.
4. **No publicar** sin OK del usuario.
