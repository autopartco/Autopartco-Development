# PLAN F6 — Tres apps en el frontend (marketplace, portal, admin)

Hallazgo F6 de `PLAN-saneamiento-v3.md`. Base de la v4.3.

## Objetivo y alcance

Que cada app descargue solo su propio código al entrar.

- **Entra:** separar las rutas y las carcasas en `src/apps/{marketplace,portal,admin}`. La cabecera, el pie y los avisos del marketplace se cargan solo en el marketplace. Una comprobación de bundle en CI.
- **No entra:** varios `index.html` o despliegues separados, cambiar las URL, rediseñar pantallas, mover `features/`.

## Situación medida (build de `develop`, 2026-12-19)

- **Entrada inicial:** unos 230 kB gzip en cualquier ruta. El chunk `index` pesa 111 kB, `react-router` 43 kB y Base UI compartido 35 kB.
- **El chunk `index` incluye, en todas las rutas:**
  - `react-dom` (inevitable);
  - `sonner`, unos 68 kB sin comprimir;
  - la carcasa del marketplace (`RootLayout`, `SiteHeader`, `SiteFooter`) y lo que esta arrastra: `SearchBox`, `LocationPicker` con `photon-geocoder`, `account-menu`, `notifications-menu`, `cart-source` y `seller/hooks`;
  - `router.tsx` y `lazy-pages.tsx` con las ~110 rutas, y `portal/lib/sections.ts`.
- **Lo que ya va aparte:** las pantallas y las carcasas del portal y del admin (`PortalRoot`, `AdminRoot`) ya son diferidas. Lo que sobra está en la raíz: el portal y el admin cargan la carcasa del marketplace sin usarla.

## Decisión

**Una sola SPA y un solo `index.html`, con un módulo de rutas diferido por app** (`lazy` de React Router en la ruta raíz de cada app).

- **Lo que queda en la entrada:** React, el router, `TooltipProvider`, la sesión y la recuperación ante un build viejo.
- **Marketplace:** su carcasa y sus rutas llegan en el chunk `apps/marketplace`.
- **Portal y admin:** usan su propio chunk y ya tienen su propio `Toaster`.

Alternativas descartadas:

- **Multi-page de Vite** (tres HTML con reescrituras por prefijo en Vercel): obliga a recargar la página completa al pasar de una app a otra (por ejemplo, de «Vender» al portal), duplica el arranque de sesión y cambia el despliegue. Se reconsidera en la v4.3 si el portal pasa a otro dominio.
- **Solo hacer diferida la cabecera:** quita peso, pero deja las ~110 rutas y `sections.ts` en la entrada y no prepara la v4.3.

## Componentes y contratos

```
src/main.tsx                    sin cambios (monta <App/>)
src/App.tsx                     TooltipProvider + RouterProvider(router)
src/app/router.tsx              solo la raíz: 3 ramas + RouteError + NotFound
src/app/shared/                 route-error, page-fallback, route-progress, legacy-redirect
src/apps/marketplace/routes.tsx export const routes: RouteObject[]  (raíz con MarketplaceLayout)
src/apps/marketplace/layout/    root-layout, site-header, site-footer (movidos desde src/app)
src/apps/marketplace/pages.ts   lazy() de las pantallas del marketplace, cuenta y checkout
src/apps/portal/routes.tsx      export const routes: RouteObject[]  (hoy bajo path 'portal')
src/apps/portal/pages.ts        lazy() del portal
src/apps/admin/routes.tsx       export const routes: RouteObject[]
src/apps/admin/pages.ts         lazy() del admin
```

Raíz del router (contrato):

```ts
const apps = {
  portal: () => import('@/apps/portal/routes'),
  admin: () => import('@/apps/admin/routes'),
  marketplace: () => import('@/apps/marketplace/routes'),
}
const appOf = (path: string) => path.startsWith('/portal') ? 'portal' : path.startsWith('/admin') ? 'admin' : 'marketplace'

createBrowserRouter([{ id: 'root', errorElement: <RouteError /> }], {
  // Añade las rutas de la app la primera vez que se navega a ella; las pantallas siguen siendo lazy() dentro.
  async patchRoutesOnNavigation({ path, patch }) {
    const app = appOf(path)
    if (loaded.has(app)) return
    loaded.add(app)
    patch('root', (await apps[app]()).routes)
  },
})
```

`patchRoutesOnNavigation` conserva los `errorElement`, las rutas anidadas y la precarga de React Router 8. Si al ejecutar la tarea 1 resulta inviable, la alternativa es una ruta `lazy` por prefijo que monte `<Routes>`, a costa de perder los `errorElement` por ruta.

Reglas:

- **Importaciones entre apps:** prohibidas. Lo compartido vive en `features/`, `components/` y `lib/`. Lo controla un oxlint `no-restricted-imports`, o `import/no-restricted-paths` si oxlint no lo admite.
- **Precarga por intención:** `preloadPortalSectionIntent` y similares siguen igual, pero importan `apps/portal/pages.ts`.
- **URL:** ninguna cambia. `vercel.json` queda igual.

## Tareas

1. **Esqueleto de la raíz y app admin** · Opus decide la variante del router y Sonnet implementa · `frontend`
   - **Archivos:** `src/app/router.tsx`, `src/apps/admin/*`, `src/app/shared/*`.
   - **Contexto:** sección «Componentes y contratos». Mover las rutas `admin` a `apps/admin/routes.tsx` con diferido en la raíz.
   - **Aceptación:** `/admin/*` funciona igual (navegar, error de ruta, 404 interno) y no hay rutas del admin en `router.tsx`.
2. **App portal** · Sonnet · `frontend`
   - **Archivos:** `src/apps/portal/*`, `features/portal/lib/preload.ts`.
   - **Contexto:** igual que la tarea 1, para `portal/*`, con `RequirePermission` y `PortalHomeRedirect`.
   - **Aceptación:** al abrir `/portal/x/inicio` en el build de producción no se piden los chunks de `search-box`, `location-picker` ni `site-header`; la precarga al pasar el cursor por el menú sigue funcionando.
3. **App marketplace y carcasa** · Sonnet · `frontend`
   - **Archivos:** `src/apps/marketplace/*`, borrar `src/app/{root-layout,site-header,site-footer,lazy-pages}.tsx`.
   - **Contexto:** mover la carcasa y las rutas públicas, de cuenta y de checkout. `NotFound` queda en el marketplace.
   - **Aceptación:** las rutas públicas se ven igual (cabecera, pie, foco al navegar, `ScrollRestoration`, avisos) y la entrada pesa ≤ 120 kB gzip.
4. **Guardas** · Haiku · `frontend`
   - **Archivos:** `.oxlintrc.json`, `frontend/scripts/check-bundle.mjs`, `package.json`, `.github/workflows/ci.yml`.
   - **Contexto:** regla que prohíbe importar `@/apps/*` desde otra app. El script lee `dist/.vite/manifest.json` (con `build.manifest: true`) y falla si el grafo estático de la entrada contiene `search-box`, `location-picker`, `site-header` o `sonner`, o si la entrada pasa de 120 kB gzip.
   - **Aceptación:** `npm run check:bundle` en verde en CI; si se vuelve a importar `SiteHeader` en `router.tsx`, falla.
5. **QA** · Sonnet · `qa-seguridad`
   - **Contexto:** recorrer en `vite preview` la home, la búsqueda, el producto, el checkout simulado, la cuenta, el portal (inicio, productos, pedidos) y el admin. Revisar la consola y la red.
   - **Aceptación:** sin errores en consola, todas las URL iguales y `RequireSession` y `RequirePermission` intactos.

Orden: 1 → 2 → 3 → 4 → 5. Las tareas tocan `router.tsx` en secuencia, así que no se pueden hacer en paralelo.

## Riesgos y puntos a verificar

- **Pantalla en blanco al cambiar de app:** el primer paso del marketplace al portal descarga un chunk nuevo. Hay que mostrar `PageFallback` mientras tanto y comprobar que `stale-build` recupera un chunk viejo tras un despliegue.
- **Errores y 404:** el `errorElement` y el 404 de cada app deben seguir mostrándose dentro de su carcasa.
- **Avisos:** `sonner` sale de la entrada. Las pantallas de cuenta y checkout que lanzan avisos deben estar dentro de la carcasa del marketplace (hoy lo están).
- **Vercel:** las reescrituras no cambian, pero hay que verificar con `vite build && vite preview` y en un despliegue de preview antes del merge (§6 del plan de saneamiento).
- **Sesión:** el arranque de sesión, el perfil y `invalidateAsync('')` no deben depender de la carcasa del marketplace.
