# Numen — Estado del proyecto (handoff)

> Documento vivo. Se actualiza a medida que avanzamos. Si se acaban los tokens,
> desde aquí se puede retomar todo sin perder contexto.
> **Última actualización:** DCP verificado + memoria de la IA + el DT hace acciones de la app + rebrand a Numen. (Se borró la carpeta vieja Fut → Papelera.)

## Qué es
**Numen** (antes "The Squad"): armador de equipos de EA SPORTS FC 26 / Ultimate
Team. **Web/PWA** que corre 100% en el navegador. Química, precios, presupuesto,
SBC/DCP, "mi club", DT local (IA en español, sin internet), export PNG, y un
**Ayudante de DCP** que usa tus cartas para decirte cuánto ahorras.

## Dónde está / cómo correr
- **Carpeta del proyecto:** `/Users/konko555/Desktop/the-squad` (repo git, sin remoto aún). *(La app se llama Numen; la carpeta aún se llama "the-squad".)*
- **Correr en local:** `cd ~/Desktop/the-squad && python3 -m http.server 8000` → abrir `http://localhost:8000`.
  - ⚠️ El **service worker cachea fuerte**: para ver cambios frescos, usa un puerto nuevo (8001/8002…) o borra el SW en la consola:
    `navigator.serviceWorker.getRegistrations().then(r=>r.forEach(x=>x.unregister())); caches.keys().then(k=>k.forEach(c=>caches.delete(c)))` y recarga. Y al publicar, sube `VERSION` en `sw.js`.
- **Datos:** `data/seed.json` (18.960 jugadores) y `data/sbc.json` (51 DCP). **Robot:** `.github/workflows/refresh.yml` los refresca cada 6 h (`scripts/generar_seed.py` + `generar_sbc.py`); solo corre una vez publicado en GitHub.

## ✅ Terminado y verificado
- **Todos los jugadores de FC 26** (18.960, verificados).
- **Interfaz móvil** (barra inferior Cancha/Jugadores/Armar/Ajustes, cancha grande).
- **Buscador** pro: relevancia, perdona erratas (mesi→Messi), busca por club/liga/país, resalta, "¿quisiste decir…?".
- **PWA + SEO**: service worker (instalable + offline + no re-baja 14 MB), Open Graph, manifest, botón "Instalar".
- **DCP (Ayudante de desafíos)**: 51 activos, costo de mercado, y con tus cartas el ahorro (18/51 resolubles; ej. Renato Sanches 99K→70K, ahorras 29K).
- **IA "DT local"** — verificado:
  - Entiende **nombres** ("pon a Mbappé"), compara, ~13 intents, perdona typos, tono fácil.
  - **Memoria**: seguimientos heredan el equipo anterior ("ahora con química máxima" recuerda LaLiga + 4-3-3).
  - **Hace acciones de la app** desde el chat: "muéstrame los chollos", "abre los desafíos (DCP)", "exporta como imagen", "ve mi club", "vista 3D", "optimiza posiciones", "sugiere formación", "evolución", "deshacer/rehacer".
- **Rebrand a Numen** (título, marca ✦ Numen, manifest, Open Graph, textos).

## 🔜 Pendiente
1. **Iconos nuevos** — esperando el archivo. El usuario debe guardar el icono como
   `~/Desktop/numen.png` (1024×1024). Luego: `sips` para generar 512/192/apple-180/favicon-32 (+ maskable), reemplazar `icons/`, subir `sw.js` VERSION. *(El icono es una "N" de estrellas verde menta con una punta dorada, fondo azul noche.)*
2. **Guardar tus cartas + código de respaldo** — Decisión: **sin login, 100% gratis**. Se guarda en el aparato (localStorage, ya existe "Mi club") + falta el botón **Exportar/Importar** un código para mover/respaldar entre aparatos.
3. **Rendimiento** — "Armar óptimo" se congela ~1 s con 18.960 jugadores (peor en móvil). Optimizar.
4. **(Opcional) Renombrar la carpeta** `the-squad` → `numen`.
5. **Publicar** (GitHub Pages) — ⏸️ **CONGELADO hasta el OK del usuario**. Al publicar: crear repo, subir `sw.js` VERSION, `og:image` 1200×630 con el arte, ajustar URLs `/numen/` al repo/dominio real (hoy placeholder `danuserr.github.io/numen/`).

## 🧭 Decisiones tomadas
- **Nombre:** Numen. · **100% gratis**, sin servidores de pago. · **Sin login** → datos en el aparato + código de respaldo.
- **Claude de verdad:** opcional, "trae tu propia clave" (el usuario paga por uso); deprior­izado. La IA **gratis** (local) es lo principal.
- **Se borró la app vieja Python (`~/Desktop/Fut`)** → movida a la Papelera (recuperable hasta vaciarla). Numen no dependía de ella.

## ⏳ Decisiones pendientes del usuario
- ¿**Dominio propio**? (hoy las URLs asumen `danuserr.github.io/numen/`). · ¿Cuándo **publicar**?

## ▶️ Cómo continuar (nueva sesión)
1. Leer este archivo. 2. `git -C ~/Desktop/the-squad log --oneline -15`. 3. Retomar por: iconos (si ya está `numen.png`), export/import de cartas, y perf. 4. **No publicar** sin OK del usuario.
