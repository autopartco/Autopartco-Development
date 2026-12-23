# PLAN — LCP del marketplace ≤ 2,5 s

Decisión y mediciones: `docs/adr/0014-lcp-marketplace-carcasa-y-html-en-el-borde.md`.

## Objetivo y alcance

LCP p75 ≤ 2,5 s en las rutas de entrada del marketplace. Se mide con `tools/perf`: perfil móvil, HTTP/2, `--runs 5 --fresh`.

- **Entra:**
  - carcasa del build para `/`, `/categorias`, `/servicios` y `/tiendas`;
  - middleware de Vercel para `/producto/:id`, `/tiendas/:id`, `/categoria/:slug`, `/servicio/:id` y `/buscar`;
  - traspaso de la carcasa a la app;
  - pista de sesión en el catálogo;
  - servidor de medición con HTTP/2 y visitas en frío en `tools/perf`.
- **No entra:**
  - SSR o `hydrateRoot`;
  - cambios en `apps.ts`, en `patchRoutesOnNavigation` o en la división de chunks;
  - los topes de `check-bundle.mjs`;
  - el portal y el admin;
  - `/carrito` y las rutas con sesión;
  - cambios en el backend.

## Componentes

| Componente | Ubicación | Responsabilidad |
|---|---|---|
| Vistas de carcasa | `frontend/src/shell/views.tsx` | Composición estática sobre el pliegue de cada ruta, con los mismos componentes que la página. Sin hooks de sesión, ubicación ni `window`. |
| Render de carcasas | `frontend/src/shell/render.tsx` + `frontend/scripts/build-shells.mjs` | En el build: `vite build --ssr` y `renderToString`. Escribe `dist/_shell/<ruta>.html` (HTML completo, con las mismas etiquetas `<script>` y `<link>` que `index.html`). |
| Traspaso | `frontend/src/shell/handoff.ts` | `useShellHandoff(ready)` y `retireShell()`. |
| Middleware | `frontend/middleware.ts` + `frontend/src/shell/fill.ts` | Elige la plantilla, pide el dato público con límite de espera y rellena los marcadores escapados. |
| Pista de sesión | `frontend/src/features/auth/session-hint.ts` | Lee y escribe `ap:session-hint`. La consultan `context.ts` y `http-auth-service.ts`. |
| Servidor de medición | `tools/perf/serve.mjs` | HTTP/2 con certificado autofirmado, brotli, cabeceras y reescrituras de `vercel.json`, middleware importado y proxy de `/api/v1`. |

## Contratos

### Plantillas (`dist/_shell/`)

| Archivo | Ruta | Marcadores |
|---|---|---|
| `inicio.html` | `/` | — |
| `categorias.html` | `/categorias` | — |
| `servicios.html` | `/servicios` | — |
| `tiendas.html` | `/tiendas` | — |
| `producto.html` | `/producto/:id` | `title`, `image`, `meta` |
| `tienda.html` | `/tiendas/:id` | `title`, `meta` |
| `categoria.html` | `/categoria/:slug` | `title`, `meta` |
| `servicio.html` | `/servicio/:id` | `title`, `meta` |
| `buscar.html` | `/buscar` | `query` |

- Marcadores: comentarios `<!--ap:title-->`, `<!--ap:query-->`, `<!--ap:meta-->` y el atributo `data-ap-image`. Solo los sustituye `fill.ts`.
- Si la plantilla se sirve sin rellenar, los comentarios no se ven y el bloque del título queda como esqueleto.
- Estructura de cada plantilla:

  ```html
  <body><div id="app-shell" data-shell="producto">…cabecera estática + main…</div><div id="root"></div>…</body>
  ```

- CSS en `index.css`: `#app-shell ~ #root { display: none }`.

### `vercel.json`

- Reescrituras de las rutas estáticas, antes del comodín: `{ "source": "/categorias", "destination": "/_shell/categorias.html" }` (y una por cada ruta de 2.1).
- `/_shell/(.*)` lleva `Cache-Control: no-cache`, igual que `index.html`.
- El comodín actual se mantiene.

### `frontend/src/shell/fill.ts`

```ts
export type ShellData = { title: string; description?: string; imageUrl?: string; canonicalPath: string }
/** Pura y sin E/S: escapa HTML y atributos (& < > " ' `) y rellena los marcadores. */
export function fillShell(template: string, data: ShellData | null, query?: string): string
/** Plantilla y petición pública (o null) de una ruta. */
export function shellRoute(pathname: string): { template: string; api: string | null } | null
```

### `frontend/middleware.ts`

```ts
export const config = { matcher: ['/producto/:id', '/tiendas/:id', '/categoria/:slug', '/servicio/:id', '/buscar'] }
export default async function middleware(request: Request): Promise<Response | undefined>
```

- Sin cookies ni `Authorization` hacia la API: solo `Accept`.
- Petición con `AbortSignal.timeout(400)`. Si falla, la respuesta no es 2xx o se pasa del límite, usa la plantilla sin datos.
- Un 404 de la API devuelve la plantilla sin datos y la app muestra su propio 404.
- Respuesta: `content-type: text/html; charset=utf-8`, `cache-control: no-cache` y las cabeceras de seguridad de `vercel.json`. El middleware las vuelve a poner, porque su respuesta no pasa por el bloque `headers`.
- La base de la API sale de `process.env.VITE_API_BASE_URL`, igual que en el build.

### `useShellHandoff`

```ts
/** Retira #app-shell y muestra #root en un layout effect cuando `ready` es true. No hace nada si no hay carcasa. */
export function useShellHandoff(ready: boolean): void
export function retireShell(): void // idempotente; RootLayout la llama si la ruta no es la de data-shell, y como red a los 10 s
```

### Pista de sesión

- `localStorage['ap:session-hint']`: `'1'` o ausente.
- `bearer()` en `context.ts` devuelve `undefined` sin esperar a `getAuthService()` cuando no hay pista.
- `getAuthService()` sigue arrancando la recuperación en segundo plano, como hoy.

### `tools/perf`

```
npm run serve -- --dist ../../frontend/dist [--port 5175] [--api http://localhost:8081]   # https://localhost:5175, h2
npm run perf  -- --base https://localhost:5175 --runs 5 --fresh [--gate]
```

- El build para medir se hace con `VITE_API_BASE_URL=https://localhost:5175/api/v1`: el proxy de `serve` evita CORS.
- `--fresh`: un contexto nuevo en cada visita.
- El informe añade por ruta el elemento LCP, su tamaño y cuántos LCP se registraron.
- `--gate`: sale con 1 si alguna ruta de entrada (todas menos `carrito`) tiene un LCP p75 > 2500 ms o registró más de un LCP mayor que el primero.

## Decisiones clave

Las justifica el ADR 0014 en §2 y §3.

- Plantillas generadas con los componentes reales, no escritas a mano. Un `<h1>` con unos píxeles de diferencia anula la mejora.
- Middleware antes que SSR: no toca el router ni el despliegue, y si falla queda lo que se sirve hoy.
- No se cambia el bundle: el cuello está en los bytes y la CPU, no en el número de archivos.

## Tareas

Secuencia: 0 → 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10. La tarea 7 puede ir en paralelo con las tareas 3 a 6: toca otros archivos.

### 0. Integrar el arreglo del CLS
- **Modelo:** —. **Agente:** usuario.
- **Instrucción:** fusionar `fix/cls-marketplace` (75dede6e) en `develop`.
- **Aceptación:** `git merge-base --is-ancestor 75dede6e origin/develop` termina con código 0.

### 1. Servidor de medición y visitas en frío en `tools/perf`
- **Modelo:** Sonnet. **Agente:** sesión principal (`tools/` no es el área de ningún agente).
- **Archivos:** `tools/perf/serve.mjs` (nuevo), `tools/perf/tour.mjs`, `tools/perf/package.json` (script `serve`), `tools/perf/README.md`.
- **Instrucción:**
  - Implementar `serve.mjs` según «Contratos / tools/perf». Base: el prototipo `docs/architecture/lcp-mediciones/serve.mjs`.
    - HTTP/2 con `node:http2` y un certificado autofirmado generado al arrancar en `tools/perf/out/` (el `.gitignore` ya lo excluye; con openssl o `node:crypto`).
    - Brotli precalculado.
    - Cabeceras y reescrituras leídas de `frontend/vercel.json`.
    - Si existe `frontend/middleware.ts`, importarlo (Node 24 elimina los tipos) y aplicarlo a su `matcher`.
    - Proxy de `/api/v1` sin cabecera `Origin`.
  - En `tour.mjs`:
    - añadir `--fresh` (contexto nuevo por visita) y `ignoreHTTPSErrors` para `https://localhost`;
    - registrar el elemento, el tamaño y el número de LCP;
    - añadir `--gate` con la regla de «Contratos».
- **Aceptación:**
  - Con el build actual, `npm run perf -- --base https://localhost:5175 --runs 3 --fresh` informa protocolo `h2` y un LCP de `/carrito` entre 3,5 y 5,5 s.
  - `--gate` sale con 1.
  - Sin `--fresh`, `tour.mjs` se comporta como hoy (un contexto para todas las visitas).

### 2. Medición de partida
- **Modelo:** Haiku. **Agente:** sesión principal.
- **Instrucción:** con el entorno local y el servidor de la tarea 1, ejecutar `npm run perf -- --base https://localhost:5175 --runs 5 --fresh` y añadir la tabla al final de este plan, en la sección «Partida».
- **Aceptación:** la tabla tiene las 9 rutas, con el LCP p75 y el elemento LCP de cada una.

### 3. Vistas y render de carcasas
- **Modelo:** Opus (estructura nueva del build; la igualdad de tamaños es crítica). **Agente:** `frontend`.
- **Archivos:** `frontend/src/shell/views.tsx`, `frontend/src/shell/render.tsx`, `frontend/scripts/build-shells.mjs`, `frontend/package.json` (`build` pasa a ser `tsc -b && vite build && vite build --ssr src/shell/render.tsx --outDir dist-ssr && node scripts/build-shells.mjs`), `frontend/src/index.css` (regla `#app-shell ~ #root`). Puede extraer de las páginas el bloque sobre el pliegue a componentes compartidos (`HomeHero`, `PageIntro`), sin cambiar cómo se ven.
- **Contexto:**
  - ADR 0014 §2.1 y «Contratos / Plantillas».
  - Las páginas actuales están en `features/marketplace/pages/` y `features/services/pages/`.
  - La cabecera estática debe medir `--header-h`. Seguir `docs/design/AUTOPARTCO_DESIGN_SYSTEM.md` (§17, §22.5 y §22.6).
- **Instrucción:**
  - Componer cada vista con los mismos componentes que la página. Las de datos llevan los marcadores.
  - `build-shells.mjs` toma `dist/index.html`, inserta el HTML de cada vista en `#app-shell` y escribe `dist/_shell/*.html`. Después borra `dist-ssr`.
  - Ningún módulo de `src/shell` puede usar `window`, `localStorage` ni servicios.
- **Aceptación:**
  - `npm run build` genera los 9 archivos.
  - `npm run check:bundle` pasa sin cambiar los topes.
  - Ningún archivo de `_shell` contiene `<script>` en línea.
  - Prueba `src/shell/views.test.ts` (vitest y jsdom): cada vista renderiza un único `<h1>` con las mismas clases que el de su página.

### 4. Reescrituras en `vercel.json`
- **Modelo:** Haiku. **Agente:** `frontend`.
- **Archivos:** `frontend/vercel.json`.
- **Instrucción:** añadir las reescrituras y la cabecera `no-cache` de «Contratos / vercel.json». No tocar la CSP.
- **Aceptación:** `tools/perf/serve.mjs` sirve `/categorias` desde `_shell/categorias.html`. `/portal` y `/admin` siguen recibiendo `index.html`.

### 5. Traspaso de la carcasa a la app
- **Modelo:** Sonnet. **Agente:** `frontend`.
- **Archivos:** `frontend/src/shell/handoff.ts` (y su `.test.ts`), `frontend/src/apps/marketplace/layout/root-layout.tsx`, las páginas de las 9 rutas.
- **Instrucción:** implementar `useShellHandoff` y `retireShell` según «Contratos».
  - Las páginas sin datos llaman `useShellHandoff(true)`.
  - Las de datos llaman a `useShellHandoff` cuando el dato principal está pintado.
  - `RootLayout` llama a `retireShell()` si la ruta no coincide con `data-shell` y programa la red de seguridad de 10 s.
- **Aceptación:**
  - Las pruebas unitarias de `handoff` pasan (retira la carcasa una sola vez y no hace nada si no existe).
  - Con el build y las reescrituras de la tarea 4, `tools/perf` da en `/`, `/categorias`, `/servicios` y `/tiendas` un solo elemento LCP, CLS < 0,05 y LCP p75 ≤ 2500 ms (con `--gate`, solo esas rutas).

### 6. Middleware de rutas con datos
- **Modelo:** Opus (lógica crítica: escapado y XSS). **Agente:** `frontend`. **Requiere autorización:** activar Routing Middleware en Vercel (uso medido del plan).
- **Archivos:** `frontend/middleware.ts`, `frontend/src/shell/fill.ts` (y su `.test.ts`), `frontend/tsconfig.node.json` si hace falta para compilar `middleware.ts`.
- **Contexto:** ADR 0014 §2.2, «Contratos / fill.ts» y «Contratos / middleware.ts». Peticiones públicas: `GET /marketplace/products/{id}`, `/marketplace/stores/{id}`, la categoría por slug y el servicio por id. Ver `features/marketplace/api/http/paths.ts`.
- **Instrucción:** implementar `fillShell`, `shellRoute` y el middleware. No usar dependencias nuevas: solo Web API (`fetch`, `Response`, `AbortSignal.timeout`).
- **Aceptación:**
  - `fill.test.ts` cubre:
    - un nombre con `<script>`, `"`, `'`, `` ` `` y `&` sale escapado en el texto, en `<title>` y en `content` de las meta;
    - con `data === null` no queda ningún marcador visible;
    - una ruta fuera del `matcher` da `null`.
  - Con `tools/perf/serve.mjs`:
    - `/producto/:id` devuelve el nombre en el `<h1>` del HTML;
    - si el backend se detiene, devuelve la plantilla en menos de 500 ms;
    - `npm run perf -- --runs 5 --fresh --gate` pasa en las 8 rutas de entrada.

### 7. Pista de sesión en el catálogo
- **Modelo:** Sonnet. **Agente:** `frontend`.
- **Archivos:** `frontend/src/features/auth/session-hint.ts` (y su `.test.ts`), `frontend/src/features/auth/api/http/http-auth-service.ts`, `frontend/src/features/marketplace/api/http/context.ts`.
- **Instrucción:** implementar ADR 0014 §2.4.
  - Escribir la pista al iniciar sesión y en cada refresh correcto.
  - Borrarla al cerrar sesión y cuando el refresh da 401.
  - En `bearer()`, sin pista, devolver `undefined` sin esperar.
- **Aceptación:**
  - Pruebas unitarias: sin pista, `get('/marketplace/products/x')` no espera a `getAuthService()` (servicio simulado que nunca resuelve, y la petición sale igual); con pista, lleva `Authorization`.
  - En una traza de `/producto/:id` en frío, la petición del producto sale antes de que termine `POST /auth/refresh`.

### 8. Revisión de seguridad
- **Modelo:** Opus. **Agente:** `qa-seguridad`.
- **Alcance:** solo el diff de las tareas 3 a 7.
- **Instrucción:** revisar:
  - escapado e inyección en `fill.ts` y `middleware.ts`;
  - que el middleware no reenvíe cookies ni cabeceras de identidad;
  - que la CSP y las cabeceras de seguridad sean las mismas en las respuestas del middleware;
  - que la pista de sesión no exponga datos (solo `'1'`) ni cambie decisiones de autorización.
- **Aceptación:** informe sin hallazgos altos o críticos abiertos.

### 9. Validación en un preview de Vercel
- **Modelo:** Haiku. **Agente:** sesión principal. **Requiere autorización:** despliegue de preview y token de bypass de la protección.
- **Instrucción:**
  - Desplegar la rama en un preview.
  - Ejecutar `npm run perf -- --base <url-preview> --runs 5 --fresh --gate`. Pasar el bypass como cabecera `x-vercel-protection-bypass` (añadir `--header` a `tour.mjs` si hace falta) y nunca en la URL.
  - Anotar el TTFB del middleware y el elemento LCP de `/producto/:id` con un producto que tenga foto.
- **Aceptación:** `--gate` pasa y el TTFB de las rutas con middleware es ≤ 600 ms p75. Si la imagen pasa a ser el LCP, su LCP es ≤ 2500 ms; si no, abrir la decisión de 2.2 (precargar la imagen principal).

### 10. Seguimiento en RUM
- **Modelo:** Haiku. **Agente:** `database` (consulta de solo lectura que ejecuta la sesión principal con autorización).
- **Instrucción:** 7 días después de publicar, consultar `web_vitals_daily` en Supabase Production: LCP p75 por ruta antes y después, y qué parte de las cargas completas entra por `/carrito`.
- **Aceptación:** tabla en este plan. Si `/carrito` supera el 5 % de las cargas completas, abrir una decisión sobre su carcasa.

## Riesgos y puntos a verificar

- **La carcasa y la app dejan de coincidir.** Un cambio en `PageHeader` o en el hero puede romper la igualdad de tamaños. `--gate` lo detecta (un segundo LCP mayor) y debe ejecutarse antes de cada publicación que toque esas vistas.
- **La imagen como LCP en producción.** Los datos locales no la convierten en LCP. Se verifica en la tarea 9.
- **Límites y coste del middleware en Vercel.** Se revisan antes de la tarea 6.
- **Latencia desde el borde hasta el VPS.** Está acotada por el límite de 400 ms. Si el TTFB p75 pasa de 600 ms, el middleware puede servir solo la consulta de búsqueda y el `<title>`.
- **Metadatos duplicados.** El `<title>` y las meta de la app (si las cambia al montar) deben coincidir con los del middleware.
- **`/carrito` fuera del objetivo.** La tarea 10 confirma que no es una página de entrada.

## Partida

Pendiente de la tarea 2. Referencia del ADR 0014: con HTTP/2, LCP p75 de 4,5 a 7,4 s.
