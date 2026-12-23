# ADR 0014 — LCP del marketplace: carcasa prerenderizada en las rutas sin datos

- Estado: **Aceptado con cambios** (2026-12-23). Se descarta el middleware de Vercel (antes 2.2) por coste, por decisión del usuario. El nombre del archivo se conserva para no romper enlaces.
- Autor: sesión `arquitecto`
- Relacionado: `docs/architecture/PLAN-lcp-marketplace.md` (plan de tareas), `tools/perf`, rama `fix/cls-marketplace` (75dede6e, CLS), F6 de `PLAN-f6-apps-frontend.md` (topes de `check-bundle.mjs`).

## 1. Contexto

`tools/perf` (Pixel 7, CPU 4x, 4G de 1,6 Mbps y 150 ms) da un LCP p75 de 5,7 a 7,9 s en todas las rutas del marketplace. El objetivo es ≤ 2,5 s.

Se midió de nuevo con trazas de Playwright sobre el build de 75dede6e. Cada visita usa un contexto nuevo, así que la caché está fría. Hubo 3 visitas por ruta. El servidor imita a Vercel: brotli, `/assets` inmutable, fallback SPA y proxy de `/api/v1` al backend local.

| Ruta | HTTP/1.1 | HTTP/2 | HTTP/2 + todo el JS precargado | HTTP/2 + carcasa en el HTML | HTTP/2, CPU 1x |
|---|---|---|---|---|---|
| `/` | 9,1 (7,2) | 5,4 (3,7) | 5,7 (3,9) | **1,2** | — |
| `/buscar` | 10,5 (7,7) | 6,7 (4,3) | 6,0 (4,2) | 7,4 ✗ | — |
| `/producto/:id` | 7,9 (5,1) | 7,4 (4,6) | 5,9 (3,9) | — | 3,6 (2,6) |
| `/categorias` | 6,5 (5,0) | 6,4 (6,1) | 5,0 (4,0) | 5,2 ✗ | 2,7 (2,3) |
| `/tiendas/:id` | 7,1 (4,9) | 6,4 (4,5) | — | — | — |
| `/carrito` | 6,5 (4,1) | 4,5 (3,6) | 4,9 (3,6) | **1,8** | 2,9 (2,3) |

Las cifras son el LCP p75 en segundos. Entre paréntesis va el momento en que React monta la cabecera. Los prototipos de medición están en `docs/architecture/lcp-mediciones/` (`serve.mjs` y `trace.mjs`).

Lo que muestran las trazas:

1. **El elemento LCP siempre es texto.** Es el `<h1>` de la página (o el párrafo inicial en `/carrito`). Nunca es una imagen ni una fuente. El texto aparece solo cuando React ha montado la ruta y, en las páginas con datos, cuando la API ha respondido.
2. **HTTP/2 ahorra entre 0,5 y 3,5 s, pero no basta.** El preview local usa HTTP/1.1 y exagera la cascada. Aun con HTTP/2, React monta la cabecera a los 3,6–4,6 s.
3. **El límite es el volumen de JS, no el número de archivos ni la cascada.**
   - Antes de pintar se descargan 245–290 kB de JS brotli. A 1,6 Mbps eso son unos 1,4 s de transferencia, se pida como se pida.
   - Con la CPU sin ralentizar, la cabecera sigue llegando a los 2,2–2,6 s.
   - Pedir todos los chunks en el HTML desde el primer momento (`modulepreload` de los 60–100 archivos) no mejora nada. Las 245 kB compiten por el mismo enlace.
   - Con la CPU a 4x se suman entre 1,0 y 2,6 s de tareas largas.
4. **Con el `<h1>` en el HTML, el LCP baja a 1,1–1,8 s.** Pero tiene que medir exactamente lo mismo que el que pinta React. En `/categorias` y `/buscar`, la carcasa escrita a mano medía unos píxeles menos (10 989 px² frente a 11 285). Chrome registró el `<h1>` de React como un LCP nuevo, así que el LCP volvió a 4,5–7,4 s.
5. **La sesión retrasa los datos.**
   - `context.ts` espera a `getAuthService()` en cada GET del catálogo.
   - Ese servicio baja su chunk solo después de montar la página. Luego hace `POST /auth/refresh`, que para un visitante siempre devuelve 401.
   - En `/producto/:id` el producto se pide a los 4,5 s, justo cuando termina el refresh. Sin esa espera saldría unos 0,6–0,9 s antes.

Conclusión: si el LCP depende de que React pinte, no puede bajar de unos 2,6 s con este perfil, ni con HTTP/2 ni con la CPU a 1x. La única palanca que lo deja por debajo de 2,5 s es que el HTML ya traiga el contenido que está sobre el pliegue. Sin un servicio que genere HTML por petición, eso solo es posible en las rutas cuyo contenido sobre el pliegue no depende de datos.

## 2. Decisiones

### 2.1 Carcasa prerenderizada en el build para las rutas sin datos

- `/`, `/categorias`, `/servicios` y `/tiendas` se sirven con un HTML propio, generado en el build.
- Ese HTML trae la cabecera y el bloque que está sobre el pliegue: el título, la entrada y el esqueleto del resto.
- La carcasa se renderiza con `renderToString` a partir de **los mismos componentes** que usa la página (`PageHeader`, `Container`, el hero). Así su `<h1>` mide igual que el de la app.
- No se admiten carcasas escritas a mano. El punto 4 del contexto muestra que una diferencia de pocos píxeles anula la mejora.
- La cabecera de la carcasa es estática, con la misma altura (`--header-h`) y los mismos tokens. La búsqueda es un `<form action="/buscar">` normal, así que funciona antes de que cargue el JS.
- Sigue el sistema de diseño: tokens, contraste, objetivos de 44 px y esqueleto con `ap-skeleton-delay` (§22.5).

### 2.2 Las rutas con datos quedan fuera del objetivo de 2,5 s

- `/producto/:id`, `/tiendas/:id`, `/categoria/:slug`, `/servicio/:id` y `/buscar` siguen con el `index.html` común y sin carcasa.
- Su título depende de la API (o, en `/buscar`, de la consulta de la URL). Una carcasa del build sin ese dato pintaría un `<h1>` distinto, y Chrome registraría el de React como un LCP nuevo.
- Solo mejoran por 2.4, que adelanta sus datos unos 0,6–0,9 s. Su LCP esperado queda entre 3,5 y 6 s.
- **Descartado: middleware de Vercel** (Routing Middleware que rellenaba una plantilla con el dato público). Bajaría estas rutas a unos 1,4–2,0 s, pero cada carga completa sería una invocación cobrada y el usuario no puede asumir ese coste.
- **Alternativa futura sin coste: prerender del catálogo en el build.** El build pediría a la API los productos, almacenes, categorías y servicios publicados y escribiría un HTML por URL con su título. Límites:
  - hay que reconstruir y desplegar cada vez que cambia el catálogo (alta, baja o cambio de nombre), y el tiempo de build crece con el número de productos;
  - entre un cambio de nombre y el siguiente build, el HTML trae el nombre antiguo. React pinta el nuevo, Chrome registra un segundo LCP y en esa URL se pierde la mejora (y se ve el cambio de texto);
  - las URL que no existían en el build (productos nuevos) y `/buscar` siguen sin carcasa.
  Se reabre si el RUM (tarea 10) muestra que las rutas con datos son la mayoría de las cargas completas.

### 2.3 Traspaso de la carcasa a la app

- La carcasa vive en `<div id="app-shell">`, delante de `#root`. Mientras exista, `#root` queda oculto por CSS.
- La página que corresponde a la carcasa llama a `useShellHandoff(true)` al montar, porque su contenido sobre el pliegue no espera datos.
- `useShellHandoff` retira la carcasa y muestra `#root` en un `useLayoutEffect`, antes de pintar. No hay ningún fotograma intermedio, así que no hay salto (CLS) ni parpadeo. El `<h1>` de React mide lo mismo, así que Chrome no registra un LCP nuevo.
- Si la ruta no es de las de la carcasa, o pasan 10 s, la carcasa se retira al montar la app.
- No se usa `hydrateRoot`. Exigiría que las rutas existan de forma síncrona al arrancar, y hoy se añaden con `patchRoutesOnNavigation`.

### 2.4 El catálogo público no espera al refresh si no hay pista de sesión

- El servicio de sesión guarda `localStorage['ap:session-hint'] = '1'` al iniciar sesión o renovarla, y lo borra al cerrarla o cuando el refresh da 401.
- Sin esa pista, los GET del catálogo salen sin token y sin esperar. La sesión se recupera en segundo plano, como ahora.
- Con la pista, todo sigue como hoy, porque el precio depende de quién compra.
- No se cambia nada en el backend.
- Es la única mejora de las rutas con datos (2.2).

### 2.5 Se mide como en producción

- `tools/perf` incorpora un servidor que imita a Vercel: HTTP/2, brotli, las cabeceras de `vercel.json` y las reescrituras a las carcasas.
- También incorpora visitas en frío (`--fresh`). Hoy un mismo contexto sirve todas las visitas, así que de la segunda en adelante el JS sale de la caché.
- El criterio es un LCP p75 ≤ 2,5 s con `--runs 5 --fresh` contra ese servidor, solo en `/`, `/categorias`, `/servicios` y `/tiendas`. Las rutas con datos y `/carrito` se miden e informan, pero no cuentan para `--gate`.
- La validación final se hace contra un preview de Vercel solo si no tiene coste (los previews del plan Hobby no se cobran).

## 3. Opciones descartadas

| Opción | Motivo, con lo medido |
|---|---|
| (2) Nueva división del bundle con topes revisados | Precargar todo el JS desde el HTML no cambia el LCP (de 4,5–7,4 a 4,9–6,0 s, dentro del ruido). Agrupar chunks solo añade de 20 a 150 kB. Los topes de `check-bundle.mjs` se mantienen. |
| (3) Quitar la cascada de `patchRoutesOnNavigation` | Mismo experimento: aunque las rutas y sus dependencias se pidan al inicio, el enlace sigue saturado. Quitarla solo rompería el aislamiento entre apps de F6. |
| (1) solo con carcasas escritas a mano | Basta un `<h1>` 3 % mayor en React para volver a 4,5–7,4 s (punto 4 del contexto). |
| SSR completo (modo framework de React Router) o render en el backend | Habría que reescribir el router, los servicios y el despliegue, y necesitaría un servidor de HTML por petición. |
| Middleware de Vercel para las rutas con datos | Coste por invocación que el usuario no puede asumir (2.2). |
| Bajar el JS crítico a menos de 100 kB | Con la CPU a 1x la cabecera llega a los 2,2 s. Haría falta quitar más de la mitad del JS, y React con Base UI no lo permite. |
| (4) por sí sola | Ahorra 0,6–0,9 s en las rutas con datos. Se mantiene (2.4) porque es la única mejora de las rutas con datos, pero no alcanza el objetivo. |
| (5) por sí sola | HTTP/2 baja el LCP a 4,5–7,4 s. Es la forma correcta de medir (2.5), no una solución. |

## 4. Impacto esperado

| Rutas | Mecanismo | LCP p75 esperado (HTTP/2) |
|---|---|---|
| `/`, `/categorias`, `/servicios`, `/tiendas` | Carcasa del build (2.1) | 1,1–1,8 s. Medido en `/` y `/carrito` con un `<h1>` idéntico. |
| `/producto/:id`, `/tiendas/:id`, `/categoria/:slug`, `/servicio/:id`, `/buscar` | Solo la pista de sesión (2.4) | 3,5–6 s, fuera del objetivo (2.2). |
| `/carrito` | Sin carcasa (ver §5) | Unos 4,2 s. Con 2.4 la sesión deja de retrasarlo. |

## 5. Consecuencias y riesgos

- **`/carrito` queda fuera del objetivo.**
  - Su título depende del carrito guardado en `localStorage` («Tu carrito está vacío» o la lista). Una carcasa del build mostraría el estado equivocado a quien tiene productos.
  - Casi nunca es la página de entrada: el LCP solo cuenta en cargas completas, y a `/carrito` se llega navegando dentro de la app.
  - La tarea 10 lo comprueba con RUM (`web_vitals_daily` por ruta).
  - `tools/perf` lo sigue midiendo, pero no lo cuenta para el criterio.
- **Seguridad.** Las carcasas son estáticas y no llevan datos de vendedores ni scripts en línea. La CSP (`script-src 'self'`) no cambia.
- **Sin coste nuevo.** Las carcasas son archivos estáticos del build. No hay funciones ni middleware en Vercel.
- **Las rutas con datos siguen lentas** (3,5–6 s). Si el RUM muestra que son la mayoría de las cargas completas, se reabre el prerender del catálogo (2.2).
- **Las carcasas tienen que seguir iguales a la app.** Si un cambio en `PageHeader` o en el hero rompe la igualdad, el LCP vuelve a 5 s sin que nadie lo note. Por eso `tools/perf` comprueba en cada ruta que solo hay un elemento LCP y que llega antes de 2,5 s.
- **Interactividad.** Mientras la carcasa está visible, la página no es interactiva salvo los enlaces y el formulario de búsqueda. El INP no empeora, porque la app sigue llegando cuando llega hoy (unos 3,6 s).
- **Desajuste entre versiones.** Plantilla, CSS y JS salen del mismo build, así que no puede llegar una carcasa de una versión con el JS de otra.
- **Requisito previo:** `fix/cls-marketplace` tiene que estar en `develop`. La reserva de alto de `<main>` es la que debe imitar la carcasa.
