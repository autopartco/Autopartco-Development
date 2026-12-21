# tools/perf

Recorrido de rendimiento del marketplace (T5 de `docs/architecture/PLAN-fundacion-v3.md`). Abre cada ruta en Chromium
con perfil móvil (Pixel 7, CPU 4 veces más lenta, red 4G), pulsa Tab para tener una interacción y mide LCP, INP, CLS y
TTFB. Escribe `out/informe-<fecha>.md` y `.json` con el p75 por ruta (`out/` no se versiona).

## Uso

1. Entorno local (`docs/deploy/entorno-local.md`): Postgres de Docker y backend con el perfil `local`.
2. Build del frontend servido en `5174` (CORS lo permite por defecto):

   ```powershell
   cd frontend
   $env:VITE_API_BASE_URL='http://localhost:8081/api/v1'; npm run build; npx vite preview --port 5174 --strictPort
   ```

3. Una vez, en `tools/perf`: `npm ci` y `npx playwright install chromium`.
4. `npm run perf -- [--runs 3] [--desktop] [--rum] [--base http://localhost:5174]`.

Mide el build, no `npm run dev`: el servidor de desarrollo sirve cientos de módulos sueltos y los tiempos no se parecen
a producción.

`--rum` fuerza el muestreo de `lib/rum.ts`, así que cada visita llega a `POST /rum` y suma filas en `web_vitals_daily`.
Solo se acepta contra `localhost`, porque contra producción ensuciaría las métricas reales.

Límites: el INP sale de una sola tecla (no de un clic real) y el LCP deja de medirse con esa tecla. Las rutas
`producto`, `categoria` y `tienda` toman el primer enlace de la página anterior, así que dependen de los datos.
