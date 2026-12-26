# tools/perf

Recorrido de rendimiento del marketplace (T5 de `docs/architecture/PLAN-fundacion-v3.md`). Abre cada ruta en Chromium
con perfil móvil (Pixel 7, CPU 4 veces más lenta, red 4G), pulsa Tab para tener una interacción y mide LCP, INP, CLS y
TTFB. Escribe `out/informe-<fecha>.md` y `.json` con el p75 por ruta (`out/` no se versiona).

## Uso

1. Entorno local (`docs/deploy/entorno-local.md`): Postgres de Docker y backend con el perfil `local`.
2. Una vez, en `tools/perf`: `npm ci` y `npx playwright install chromium`.
3. Build del frontend con la API en el mismo origen y servidor de medición (HTTP/2, como Vercel):

   ```powershell
   cd frontend
   $env:VITE_API_BASE_URL='https://localhost:5175/api/v1'; npm run build
   cd ../tools/perf
   npm run serve
   ```

   `serve.mjs` sirve `frontend/dist` en `https://localhost:5175` con HTTP/2, brotli y las reescrituras y cabeceras
   de `frontend/vercel.json`, y pasa `/api/v1` al backend (`--api`, por defecto `http://localhost:8081`) sin cabecera
   `Origin`, así que no hay CORS. La primera vez genera un certificado autofirmado en `out/` con `openssl` (viene con
   Git para Windows). Opciones: `--dist`, `--port`, `--api`.
4. En otra terminal: `npm run perf -- --base https://localhost:5175 [--runs 5] [--fresh] [--gate] [--desktop] [--rum]`.

- `--fresh`: contexto nuevo (sin caché ni cookies) en cada visita, como la primera visita de un usuario.
- `--gate`: sale con 1 si alguna ruta con carcasa (`inicio`, `categorias`, `tiendas` y `servicios`) tiene un LCP p75 por
  encima de 2500 ms o si, en alguna visita, su LCP final no lo pintó la carcasa del build (`#app-shell`) sino la app. Un
  LCP previo más pequeño (p. ej. texto de la cabecera antes de que llegue la fuente del título) no cuenta. Las rutas
  con datos y `carrito` se miden y salen en el informe, pero no cuentan para el umbral (ADR 0014 §2.2).
- `--only inicio,categorias`: mide solo esas rutas (por nombre). Con `--gate` deben estar las cuatro con carcasa.
- `--cookie nombre=valor`: cookie solo para el dominio de `--base`, p. ej. la `_vercel_jwt` de un preview protegido
  (se obtiene abriendo el enlace temporal `?_vercel_share=…`). Nunca pongas el acceso en la URL de `--base`.
- Contra un host que no es local, las peticiones a `/events/*` se cortan en el navegador: un preview de Vercel usa la
  API de producción y no debe dejar visitas falsas en la analítica.
- El informe incluye el protocolo, y por ruta el elemento LCP, su tamaño, el número de LCP registrados y en cuántas
  visitas el LCP final salió de la carcasa.

Sin `--base`, el recorrido mide `http://localhost:5174`, el `npx vite preview --port 5174 --strictPort` de antes
(HTTP/1.1, build con `VITE_API_BASE_URL='http://localhost:8081/api/v1'`).

Mide el build, no `npm run dev`: el servidor de desarrollo sirve cientos de módulos sueltos y los tiempos no se parecen
a producción.

`--rum` fuerza el muestreo de `lib/rum.ts`, así que cada visita llega a `POST /rum` y suma filas en `web_vitals_daily`.
Solo se acepta contra `localhost`, porque contra producción ensuciaría las métricas reales.

Límites: el INP sale de una sola tecla (no de un clic real) y el LCP deja de medirse con esa tecla. Las rutas
`producto`, `categoria` y `tienda` toman el primer enlace de la página anterior, así que dependen de los datos.
