# PLAN — LCP del marketplace ≤ 2,5 s

Decisión y mediciones: `docs/adr/0014-lcp-marketplace-carcasa-y-html-en-el-borde.md`.

## Objetivo y alcance

LCP p75 ≤ 2,5 s en las rutas del marketplace sin datos sobre el pliegue: `/`, `/categorias`, `/servicios` y `/tiendas`. Las rutas con datos solo reciben la pista de sesión y quedan fuera del umbral (ADR 0014 §2.2: sin middleware de Vercel por coste). Se mide con `tools/perf`: perfil móvil, HTTP/2, `--runs 5 --fresh`.

- **Entra:**
  - carcasa del build para `/`, `/categorias`, `/servicios` y `/tiendas`;
  - traspaso de la carcasa a la app;
  - pista de sesión en el catálogo (la única mejora de las rutas con datos);
  - servidor de medición con HTTP/2 y visitas en frío en `tools/perf`.
- **No entra:**
  - SSR o `hydrateRoot`;
  - cambios en `apps.ts`, en `patchRoutesOnNavigation` o en la división de chunks;
  - los topes de `check-bundle.mjs`;
  - el portal y el admin;
  - carcasa o HTML por petición para `/producto/:id`, `/tiendas/:id`, `/categoria/:slug`, `/servicio/:id` y `/buscar` (middleware descartado; prerender del catálogo anotado como alternativa futura en el ADR);
  - `/carrito` y las rutas con sesión;
  - cambios en el backend.

## Componentes

| Componente | Ubicación | Responsabilidad |
|---|---|---|
| Vistas de carcasa | `frontend/src/shell/views.tsx` | Composición estática sobre el pliegue de cada ruta, con los mismos componentes que la página. Sin hooks de sesión, ubicación ni `window`. |
| Render de carcasas | `frontend/src/shell/render.tsx` + `frontend/scripts/build-shells.mjs` | En el build: `vite build --ssr` y `renderToString`. Escribe `dist/_shell/<ruta>.html` (HTML completo, con las mismas etiquetas `<script>` y `<link>` que `index.html`). |
| Traspaso | `frontend/src/shell/handoff.ts` | `useShellHandoff(ready)` y `retireShell()`. |
| Pista de sesión | `frontend/src/features/auth/session-hint.ts` | Lee y escribe `ap:session-hint`. La consultan `context.ts` y `http-auth-service.ts`. |
| Servidor de medición | `tools/perf/serve.mjs` | HTTP/2 con certificado autofirmado, brotli, cabeceras y reescrituras de `vercel.json` y proxy de `/api/v1`. Hecho (tarea 1). |

## Contratos

### Plantillas (`dist/_shell/`)

| Archivo | Ruta |
|---|---|
| `inicio.html` | `/` |
| `categorias.html` | `/categorias` |
| `servicios.html` | `/servicios` |
| `tiendas.html` | `/tiendas` |

- Sin marcadores: ninguna tarea rellena plantillas, así que se generan completas en el build.
- Estructura de cada plantilla:

  ```html
  <body><div id="app-shell" data-shell="categorias">…cabecera estática + main…</div><div id="root"></div>…</body>
  ```

- CSS en `index.css`: `#app-shell ~ #root { display: none }`.

### `vercel.json`

- Reescrituras de las rutas estáticas, antes del comodín: `{ "source": "/categorias", "destination": "/_shell/categorias.html" }` (y una por cada archivo de la tabla anterior).
- `/_shell/(.*)` lleva `Cache-Control: no-cache`, igual que `index.html`.
- El comodín actual se mantiene.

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
- `--gate`: sale con 1 si alguna ruta con carcasa (`inicio`, `categorias`, `tiendas`, `servicios`) tiene un LCP p75 > 2500 ms o registró más de un LCP. Las demás rutas (`buscar`, `producto`, `categoria`, `tienda`, `carrito`) se miden e informan, pero no cuentan. Hoy `tour.mjs` excluye solo `carrito`: lo ajusta la tarea 6.

## Decisiones clave

Las justifica el ADR 0014 en §2 y §3.

- Plantillas generadas con los componentes reales, no escritas a mano. Un `<h1>` con unos píxeles de diferencia anula la mejora.
- Sin middleware ni SSR: sin coste en Vercel y sin tocar el router ni el despliegue. Las rutas con datos quedan fuera del objetivo.
- No se cambia el bundle: el cuello está en los bytes y la CPU, no en el número de archivos.

## Tareas

Hechas: 0 (PR #224) y 1 (`chore/perf-h2`, 96c7cc86). Secuencia pendiente: 6 → 2 → 3 → 4 → 5 → 8 → 9 → 10. La tarea 7 puede ir en paralelo con las tareas 3 a 5: toca otros archivos.

### 0. Integrar el arreglo del CLS — hecha
- **Modelo:** —. **Agente:** usuario.
- **Instrucción:** fusionar `fix/cls-marketplace` (75dede6e) en `develop`.
- **Aceptación:** `git merge-base --is-ancestor 75dede6e origin/develop` termina con código 0.

### 1. Servidor de medición y visitas en frío en `tools/perf` — hecha (`chore/perf-h2`, 96c7cc86)
- **Modelo:** Sonnet. **Agente:** sesión principal (`tools/` no es el área de ningún agente).
- **Archivos:** `tools/perf/serve.mjs` (nuevo), `tools/perf/tour.mjs`, `tools/perf/package.json` (script `serve`), `tools/perf/README.md`.
- **Instrucción:**
  - Implementar `serve.mjs` según «Contratos / tools/perf». Base: el prototipo `docs/architecture/lcp-mediciones/serve.mjs`.
    - HTTP/2 con `node:http2` y un certificado autofirmado generado al arrancar en `tools/perf/out/` (el `.gitignore` ya lo excluye; con openssl o `node:crypto`).
    - Brotli precalculado.
    - Cabeceras y reescrituras leídas de `frontend/vercel.json`.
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
- **Aceptación:** la tabla tiene las 9 rutas, con el LCP p75, el elemento LCP y el número de LCP de cada una. Referencia de la tarea 1 (`--runs 3 --fresh`): `/carrito` 4,8 s, las demás entre 5 y 8 s, todas con 2 LCP.

### 3. Vistas y render de carcasas
- **Modelo:** Opus (estructura nueva del build; la igualdad de tamaños es crítica). **Agente:** `frontend`.
- **Archivos:** `frontend/src/shell/views.tsx`, `frontend/src/shell/render.tsx`, `frontend/scripts/build-shells.mjs`, `frontend/package.json` (`build` pasa a ser `tsc -b && vite build && vite build --ssr src/shell/render.tsx --outDir dist-ssr && node scripts/build-shells.mjs`), `frontend/src/index.css` (regla `#app-shell ~ #root`). Puede extraer de las páginas de esas 4 rutas el bloque sobre el pliegue a componentes compartidos (`HomeHero`, `PageIntro`), sin cambiar cómo se ven.
- **Contexto:**
  - ADR 0014 §2.1 y «Contratos / Plantillas».
  - Las páginas actuales están en `features/marketplace/pages/` y `features/services/pages/`.
  - La cabecera estática debe medir `--header-h`. Seguir `docs/design/AUTOPARTCO_DESIGN_SYSTEM.md` (§17, §22.5 y §22.6).
- **Instrucción:**
  - Componer las 4 vistas con los mismos componentes que la página.
  - `build-shells.mjs` toma `dist/index.html`, inserta el HTML de cada vista en `#app-shell` y escribe `dist/_shell/*.html`. Después borra `dist-ssr`.
  - Ningún módulo de `src/shell` puede usar `window`, `localStorage` ni servicios.
- **Aceptación:**
  - `npm run build` genera los 4 archivos.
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
- **Archivos:** `frontend/src/shell/handoff.ts` (y su `.test.ts`), `frontend/src/apps/marketplace/layout/root-layout.tsx` y las páginas de `/`, `/categorias`, `/servicios` y `/tiendas`.
- **Instrucción:** implementar `useShellHandoff` y `retireShell` según «Contratos».
  - Las 4 páginas llaman `useShellHandoff(true)`.
  - `RootLayout` llama a `retireShell()` si la ruta no coincide con `data-shell` y programa la red de seguridad de 10 s.
- **Aceptación:**
  - Las pruebas unitarias de `handoff` pasan (retira la carcasa una sola vez y no hace nada si no existe).
  - Con el build y las reescrituras de la tarea 4, `tools/perf` da en `/`, `/categorias`, `/servicios` y `/tiendas` un solo elemento LCP, CLS < 0,05 y LCP p75 ≤ 2500 ms: `npm run perf -- --base https://localhost:5175 --runs 5 --fresh --gate` sale con 0.

### 6. `--gate` solo en las rutas con carcasa
- **Modelo:** Haiku. **Agente:** sesión principal.
- **Archivos:** `tools/perf/tour.mjs` (el comentario de cabecera, líneas 7–8, y el filtro del bloque `if (GATE)`, hoy `.filter((r) => r.name !== 'carrito')`, línea 203 en 96c7cc86), `tools/perf/README.md`.
- **Instrucción:** sustituir el filtro por `const GATED = new Set(['inicio', 'categorias', 'tiendas', 'servicios'])` y `.filter((r) => GATED.has(r.name))`. Actualizar el comentario y el README: las demás rutas se informan pero no cuentan (ADR 0014 §2.2).
- **Aceptación:** con el build actual, `--gate` sale con 1 y solo nombra `inicio`, `categorias`, `tiendas` y `servicios`. El informe sigue listando las 9 rutas.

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
- **Instrucción:** revisar que:
  - las carcasas no lleven scripts en línea ni datos de usuarios o vendedores, y que la CSP y las cabeceras de `vercel.json` se apliquen igual a `/_shell/*`;
  - las reescrituras no expongan otras rutas ni cambien `/portal` y `/admin`;
  - la pista de sesión no exponga datos (solo `'1'`) ni cambie decisiones de autorización, y que con pista el catálogo siga enviando el token.
- **Aceptación:** informe sin hallazgos altos o críticos abiertos.

### 9. Validación en un preview de Vercel (solo si no tiene coste)
- **Modelo:** Haiku. **Agente:** sesión principal. **Requiere autorización:** despliegue de preview.
- **Condición:** solo si el preview no tiene coste. Los previews del plan Hobby no se cobran; si el proyecto está en otro plan o el preview generaría cargos, se omite y vale la tarea 5 como criterio.
- **Instrucción:**
  - Desplegar la rama en un preview.
  - Ejecutar `npm run perf -- --base <url-preview> --runs 5 --fresh --gate`. Si el preview tiene protección, pasar el bypass como cabecera `x-vercel-protection-bypass` (añadir `--header` a `tour.mjs` si hace falta), nunca en la URL.
- **Aceptación:** `--gate` pasa y las 4 rutas con carcasa reciben su `_shell/*.html` (lo confirma el `<h1>` en el HTML de la respuesta).

### 10. Seguimiento en RUM
- **Modelo:** Haiku. **Agente:** `database` (consulta de solo lectura que ejecuta la sesión principal con autorización).
- **Instrucción:** 7 días después de publicar, consultar `web_vitals_daily` en Supabase Production: LCP p75 por ruta antes y después, y qué parte de las cargas completas entra por `/carrito`.
- **Aceptación:** tabla en este plan. Si `/carrito` supera el 5 % de las cargas completas, abrir una decisión sobre su carcasa. Si las rutas con datos son la mayoría de las cargas completas, reabrir el prerender del catálogo (ADR 0014 §2.2).

## Riesgos y puntos a verificar

- **La carcasa y la app dejan de coincidir.** Un cambio en `PageHeader` o en el hero puede romper la igualdad de tamaños. `--gate` lo detecta (un segundo LCP mayor) y debe ejecutarse antes de cada publicación que toque esas vistas.
- **Las rutas con datos siguen fuera del objetivo** (3,5–6 s). La tarea 10 mide cuánto pesan en las cargas completas.
- **`/carrito` fuera del objetivo.** La tarea 10 confirma que no es una página de entrada.

## Partida

Tarea 2, 2026-12-24: build de `develop` 2796b17f servido con `npm run serve`, medido con
`npm run perf -- --base https://localhost:5175 --runs 5 --fresh`. Perfil móvil (Pixel 7, CPU 4x, 4G), protocolo h2.
Valores p75. «Gate» marca las rutas que cuentan para `--gate` (tarea 6).

| Ruta | URL | LCP | Elemento LCP | Tamaño | Nº LCP | CLS | Gate |
|---|---|---|---|---|---|---|---|
| inicio | `/` | 6028 ms | `h1#hero-title` «Repuestos y servicios para tu…» | 35125 | 2 | 0,023 | sí |
| buscar | `/buscar?q=pastillas%20de%20freno` | 5912 ms | `h1` «Resultados para “pastillas de…» | 16836 | 2 | 0 | no |
| producto | `/producto/065ee359-…` | 5380 ms | `h1` «Pastillas de freno delanteras…» | 30401 | 2 | 0 | no |
| categorias | `/categorias` | 4548 ms | `h1` «Categorías de repuestos» | 10989 | 2 | 0 | sí |
| categoria | `/categoria/motor` | 7124 ms | `p` «Sin compatibilidad publicada:…» | 10960 | 3 | 0 | no |
| tiendas | `/tiendas` | 4720 ms | `p` «Almacenes y talleres cerca de…» | 16280 | 2 | 0 | sí |
| tienda | `/tiendas/58c4319e-…` | 5412 ms | `h1` «Autopartes El Cóndor» | 9953 | 2 | 0,024 | no |
| servicios | `/servicios` | 5784 ms | `div` «Alineación, cambio de aceite,…» | 42572 | 2 | 0,044 | sí |
| carrito | `/carrito` | 4980 ms | `h1` «Tu carrito está vacío» | 9324 | 3 | 0 | no |

Notas:

- Ninguna ruta cumple 2,5 s y todas registran 2 o 3 LCP: el elemento final lo pinta React después de la primera
  pintura (la cabecera).
- En `/tiendas` y `/servicios` el LCP no es el `h1`, sino el párrafo de introducción (`p`, `div`). La carcasa de la
  tarea 3 tiene que reproducir ese bloque con el mismo tamaño, no solo el título.
- En `/categoria/motor` el LCP es un aviso de compatibilidad que depende de los datos (3 LCP).
- Una primera pasada tras suspender el equipo dio `/buscar` en 13 s y omitió `producto` (backend en frío). Se repitió
  con el backend caliente; esta tabla es la segunda pasada.
