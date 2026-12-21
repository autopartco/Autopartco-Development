# Plan: cobertura progresiva (aviso fuera de zona, "Avísame" y registro de almacenes/talleres)

Versión: **v2.19.0** (cierra la línea v2 antes de la fundación v3.0). Índice general: `PLAN-MAESTRO-v3-v7.md`.
Rama: `feature/cobertura-progresiva` desde `develop`. Secuencia: `database` → `backend` → `frontend` → `qa-seguridad`.

## 1. Objetivo y alcance

Autopartco crece ciudad por ciudad (primero Cartagena). Un comprador sin almacenes cerca debe saberlo, seguir explorando y comprando, dejar su correo para enterarse cuando lleguen almacenes, y, si tiene un almacén o taller, registrarse.

Entra:
- Regla dinámica: **fuera de cobertura** = ninguna sede publicada a ≤ 30 km del punto del comprador. Sin listas manuales de ciudades.
- Lista de ciudades con almacenes, para los textos ("Hoy hay almacenes en Cartagena").
- Aviso en tres sitios: selector de ubicación (cabecera), inicio (en lugar del mapa vacío) y resultados de búsqueda vacíos con "cerca de mí" o radio.
- Sin ubicación conocida: invitación suave a elegir ciudad; nunca aviso de "fuera de cobertura".
- "Avísame cuando lleguen": correo + lugar, sin cuenta, consentimiento Ley 1581, correo automático una sola vez al publicarse una sede a ≤ 30 km, baja con un clic.
- CTA a `/vender/registro` ("¿Tienes un almacén o taller? Regístralo"). El registro y la verificación actuales no cambian: la tienda se publica al aprobarse y configurar su sucursal con ubicación.

No entra:
- Aviso en ficha de producto y checkout: espera a `PLAN-envios-recogida-transportadoras.md` (necesita `CoverageMatcher`). Ver §7.
- Bloquear compras fuera de cobertura (se compra igual).
- Geolocalización por IP, panel de demanda en el admin (se consulta en Supabase), radio configurable desde la UI.

## 2. Componentes

| Capa | Componente | Responsabilidad |
|---|---|---|
| BD | `marketplace.coverage_waitlist` | Inscripciones a "Avísame" |
| backend | `core/organization/CoverageQueries` | Ciudades con sedes publicadas; sede publicada más cercana a un punto (mismos filtros que `BranchMapQueries`) |
| backend | `marketplace/coverage/CoverageController` | Endpoints públicos de cobertura y lista de espera |
| backend | `marketplace/coverage/CoverageWaitlist` | Alta idempotente, baja por token, anonimización tras avisar |
| backend | `marketplace/coverage/CoverageArrivalNotifier` | Escucha `ListingsChanged` tras commit y envía los avisos pendientes |
| backend | `EmailService.sendCoverageArrived` + `EmailTemplate` | Correo "Ya hay almacenes cerca de {lugar}" |
| frontend | `features/location/api/coverage-service.ts` (+ mock) | Cliente HTTP de los endpoints |
| frontend | `features/location/hooks.ts` → `useCoverage(area)` | Estado de cobertura del área actual |
| frontend | `features/location/components/coverage-notice.tsx` | Aviso en variantes `inline`, `panel`, `empty` |
| frontend | `features/location/components/waitlist-dialog.tsx` | Formulario "Avísame" |

## 3. Contratos

### 3.1 BD (aplicar en Supabase; no se escribe SQL en el repo)

> **Aplicado el 2026-12-21** en el proyecto `Production` (`jtzysdjircncvodgqaht`) como `public.coverage_waitlist`
> (no existe el esquema `marketplace`; sedes = `public.branches`, `on delete set null`). Además del SQL de abajo:
> `check` de rangos (email ≤ 254, DIVIPOLA de 5 dígitos, punto dentro de Colombia, email solo nulo tras avisar),
> índice por `notified_branch_id`, `revoke all` a `anon`/`authenticated` y `select, insert, update, delete` a
> `autopartco_app`. RLS activo sin políticas.

```sql
create table marketplace.coverage_waitlist (
  id uuid primary key default gen_random_uuid(),
  email text,                                  -- null tras avisar (anonimizado)
  place_label varchar(120) not null,           -- "Montería, Córdoba"
  municipality_code varchar(5),                -- DIVIPOLA si se conoce
  latitude numeric(7,4) not null,              -- redondeado a 0,01°
  longitude numeric(7,4) not null,
  consent_version varchar(20) not null,
  consented_at timestamptz not null,
  unsubscribe_token uuid not null default gen_random_uuid() unique,
  notified_at timestamptz,
  notified_branch_id uuid references <tabla de sedes>(id),
  created_at timestamptz not null default now()
);
create unique index coverage_waitlist_pending_uq
  on marketplace.coverage_waitlist (lower(email), latitude, longitude) where notified_at is null;
create index coverage_waitlist_pending_idx
  on marketplace.coverage_waitlist (latitude, longitude) where notified_at is null;
```

Ajustar esquema y nombre de la tabla de sedes al esquema real (mismo esquema que usan las entidades de `marketplace`). RLS activado sin políticas públicas: solo accede el backend.

### 3.2 Backend

Configuración: `autopartco.coverage.radius-km: 30`.

**`GET /api/v1/marketplace/coverage`** (público, límite por IP como `branches/map`)

| Query | Regla |
|---|---|
| `lat`,`lng` | Opcionales, ambos o ninguno; dentro de `COLOMBIA_BOUNDS`, si no, 400 |

```json
{
  "radiusKm": 30,
  "cities": [{ "city": "Cartagena", "department": "Bolívar", "branches": 12 }],
  "point": {                      // null si no se enviaron lat/lng
    "covered": false,
    "nearest": { "city": "Cartagena", "department": "Bolívar", "distanceKm": 214.3 }  // null si no hay sedes
  }
}
```

`cities` ordenado por `branches` desc. Haversine en SQL. Filtros: sede activa, tienda publicada (criterio de `StoreService.published()`), coordenadas no nulas, `deleted_at IS NULL`. Cacheable con Caffeine 5 min, invalidado por `ListingsChanged`.

**`POST /api/v1/marketplace/coverage/waitlist`** (público, límite por IP estricto: 5/h)

```json
{ "email": "a@b.co", "placeLabel": "Montería, Córdoba", "municipalityCode": "23001",
  "latitude": 8.75, "longitude": -75.88, "consent": true, "consentVersion": "2026-12" }
```

- `consent` debe ser `true`; email válido (≤ 254); punto en Colombia; el servidor redondea a 0,01°.
- Responde siempre `202` sin cuerpo (no revela si ya existía). Si ya hay una inscripción pendiente igual, no hace nada.
- Si el punto ya está cubierto, `202` igual; el frontend no ofrece el formulario en ese caso.

**`POST /api/v1/marketplace/coverage/waitlist/unsubscribe`** `{ "token": "uuid" }` → `204` (borra la fila; token inexistente también `204`). El enlace del correo apunta a la página del frontend `/avisos/baja#token=…` (fragmento: no llega a servidores ni al Referer), que hace este POST al pulsar «Borrar mi solicitud» (no se borran datos con un GET).

**Aviso automático** (`CoverageArrivalNotifier`)
- `@TransactionalEventListener(AFTER_COMMIT)` + `@Async` sobre `ListingsChanged` con `branchIds` o `storeIds` (ignorar `everything`).
- Resuelve las sedes afectadas que estén publicadas y con coordenadas. Por cada una, busca inscripciones pendientes a ≤ radio.
- Marca cada fila con `UPDATE … SET notified_at = now(), notified_branch_id = ? WHERE id = ? AND notified_at IS NULL`, envía el correo solo si actualizó 1 fila y luego pone `email = null`.
- Un fallo de envío no se reintenta (se registra en el log); no bloquea a los demás.

```java
void sendCoverageArrived(String to, String placeLabel, String storeName, String city,
                         double distanceKm, String storeLink, String unsubscribeLink);
```

### 3.3 Frontend

```ts
// features/location/api/types.ts
export interface CoverageCity { city: string; department: string; branches: number }
export interface CoverageInfo {
  radiusKm: number
  cities: CoverageCity[]
  point: { covered: boolean; nearest: { city: string; department: string; distanceKm: number } | null } | null
}
export interface WaitlistRequest {
  email: string; placeLabel: string; municipalityCode?: string
  latitude: number; longitude: number; consent: true; consentVersion: string
}
export interface CoverageService {
  getCoverage(point?: GeoPoint): Promise<CoverageInfo>
  joinWaitlist(req: WaitlistRequest): Promise<void>
  unsubscribe(token: string): Promise<void>
}

// features/location/hooks.ts
export type CoverageStatus = 'unknown' | 'covered' | 'uncovered'
export function useCoverage(area: MapArea): {
  status: CoverageStatus; info?: CoverageInfo; isLoading: boolean
}
```

Regla de `useCoverage`: se evalúa con `area.user` si `precision === 'exact'`; si no, con `area.center` solo cuando el área es local (alto y ancho de `bounds` ≤ 1,5°). Colombia completa o un departamento → `unknown`. Mientras carga → `unknown` (nunca un aviso intermitente).

```tsx
// features/location/components/coverage-notice.tsx
type Variant = 'inline' | 'panel' | 'empty'
export function CoverageNotice(props: { variant: Variant; area: MapArea; onClearRadius?: () => void }): JSX.Element | null
```

| Estado | `inline` (selector) | `panel` (inicio) | `empty` (búsqueda) |
|---|---|---|---|
| `covered` | nada | nada (mapa normal) | nada (vacío normal) |
| `uncovered` | 1 línea + "Avísame" | reemplaza `CoverageMap` | reemplaza el vacío; botón "Ver resultados en todo el país" (`onClearRadius`) |
| `unknown` | nada | invitación a elegir ciudad sobre el mapa | nada |

Textos base (ajustables, §21 economía de contenido):
- Fuera de cobertura: "Aún no hay almacenes Autopartco cerca de {lugar}. El más cercano está en {ciudad}, a {km} km."
- Apoyo: "Puedes explorar el catálogo y comprar con envío."
- Acciones: "Explorar el catálogo" (→ `/buscar` sin radio), "Avísame cuando lleguen", "¿Tienes un almacén o taller? Regístralo" (→ `/vender/registro`).
- Sin ubicación: "Hoy hay almacenes en {ciudades}. ¿Dónde estás?" + `LocationPicker`. `{ciudades}`: hasta 3 nombres y "y N más".

`WaitlistDialog`: email + lugar (prellenado con `area.label`, no editable) + casilla de consentimiento obligatoria con enlace a la política de datos. Éxito: "Listo. Te escribiremos cuando haya almacenes cerca." Página `/avisos/baja` con confirmación.

## 4. Decisiones

| Decisión | Motivo | Descartado |
|---|---|---|
| Cobertura por distancia a sedes publicadas | Se expande sola al aprobar almacenes | Lista de ciudades en el admin (mantenimiento manual) |
| 30 km fijos en configuración | Cubre el área metropolitana de Cartagena | UI de admin (no hace falta aún) |
| Área de departamento o país = `unknown` | Su centro no representa al comprador | Usar el centro (daría falsos "fuera de cobertura") |
| Lista de espera sin cuenta, `202` siempre | Fricción mínima, sin enumerar correos | Exigir cuenta |
| Anonimizar el email tras avisar | Ley 1581: finalidad cumplida; se conservan lugar y punto para medir demanda | Conservar el email |
| Punto redondeado a 0,01° (~1 km) | Basta para 30 km y no guarda la ubicación exacta | Coordenada exacta |
| Aviso disparado por `ListingsChanged` | El evento ya existe al publicar la tienda y al crear o editar sedes | Cron periódico |
| Ficha/checkout en fase 2 | Depende de las reglas de envío por almacén | Nota genérica ahora |

## 5. Tareas

### T1 — Tabla `coverage_waitlist` · hecho 2026-12-21
- Modelo: Haiku · Agente: `database`
- Toca: Supabase `autopartco-dev` (MCP `apply_migration`); nada en el repo.
- Contexto: el SQL de §3.1 de `docs/architecture/PLAN-cobertura-progresiva.md`. Revisar con `list_tables` el esquema real de `marketplace` y el nombre de la tabla de sedes antes de aplicar.
- Aceptación: la tabla, el índice único parcial y el índice parcial existen; RLS activo sin políticas; `get_advisors` (security) sin avisos nuevos.

### T2 — Endpoint `GET /marketplace/coverage` · hecho 2026-12-21
- Modelo: Sonnet · Agente: `backend`
- Toca: `core/organization/CoverageQueries.java` (nuevo), `marketplace/coverage/CoverageController.java` (nuevo), `application.yml` (`autopartco.coverage.radius-km`), configuración de seguridad (ruta pública), límite por IP, caché Caffeine; prueba `CoverageControllerTest`.
- Contexto: reutilizar los filtros de publicación de `BranchMapQueries` y `StoreService.published()`. Contrato en §3.2.
- Aceptación: `mvn test -Dtest=CoverageControllerTest` verde cubriendo: sin punto (solo `cities`); punto a ≤ 30 km → `covered: true`; punto lejano → `covered: false` con `nearest`; sin sedes → `nearest: null`; punto fuera de Colombia → 400; sede de una tienda no publicada ignorada.

### T3 — Lista de espera, baja y aviso automático · hecho 2026-12-21
- Modelo: Sonnet · Agente: `backend`
- Toca: `marketplace/coverage/CoverageWaitlist.java`, entidad/repositorio, `CoverageArrivalNotifier.java`, `CoverageController` (POST waitlist y unsubscribe), `core/notification/EmailService.java` y `EmailTemplate` (`sendCoverageArrived`), límite por IP 5/h; pruebas `CoverageWaitlistTest`, `CoverageArrivalNotifierTest`.
- Contexto: §3.2 y la tabla de T1. `ListingsChanged` está en `shared/events`; se publica en `BranchService` y `StoreApplications` al activar la tienda. Enlace de baja: `{frontendUrl}/avisos/baja#token=`.
- Aceptación (pruebas con `-Dtest=` explícito):
  - Sin `consent` → 400. Inscripción duplicada → una sola fila. Siempre `202`.
  - Unsubscribe borra la fila; un token inexistente → `204`.
  - Al publicar una sede a ≤ 30 km se envía exactamente un correo por inscripción, se rellenan `notified_at`/`notified_branch_id` y el email queda en null.
  - Un segundo evento no reenvía. Una sede a > 30 km no avisa.

### T4 — Servicio, hook y componentes de cobertura · hecho 2026-12-21
- Modelo: Sonnet · Agente: `frontend`
- Toca: `features/location/api/types.ts`, `coverage-service.ts` (http + mock), `hooks.ts` (`useCoverage`), `components/coverage-notice.tsx`, `components/waitlist-dialog.tsx`, página `/avisos/baja` y ruta en `app/router.tsx`.
- Contexto: contratos de §3.3. Seguir `docs/design/AUTOPARTCO_DESIGN_SYSTEM.md` (§17, §20.15, §21). `MapArea` y `DEFAULT_MAP_AREA` están en `features/location`.
- Aceptación: `npm run build` y lint sin errores; con el mock, `useCoverage` devuelve `unknown` para `DEFAULT_MAP_AREA` y para un área de departamento, `uncovered` para Montería y `covered` para Cartagena; el diálogo no envía sin la casilla de consentimiento; la página de baja muestra la confirmación.

### T5 — Integración en selector, inicio y búsqueda · hecho 2026-12-21
- Modelo: Sonnet · Agente: `frontend`
- Requisito: hacer después de fusionar `feature/filtros-progresivos` (toca `radius-filter.tsx` y `filters-panel.tsx`).
- Toca: `features/location/components/location-picker.tsx` (variante `inline`), `features/marketplace/home/home-hero.tsx` (variante `panel` en lugar de `CoverageMap` si `uncovered`, invitación si `unknown`), `features/marketplace/pages/search-results-view.tsx` (variante `empty` cuando hay radio o "cerca de mí", 0 resultados y `uncovered`).
- Contexto: componentes de T4; tabla de estados de §3.3.
- Aceptación (verificado en el navegador con el backend local):
  - Elegir Montería muestra la línea en el selector y el panel en el inicio.
  - Elegir Cartagena muestra el mapa normal.
  - Sin ubicación aparece la invitación.
  - En la búsqueda con radio en Montería aparece el aviso, y "Ver resultados en todo el país" quita el radio.
  - Sin errores en la consola.

### T6 — QA y seguridad · hecho 2026-12-21
- Modelo: Opus · Agente: `qa-seguridad`
- Toca: solo lectura; diff de la rama.
- Contexto: endpoints públicos con datos personales (Ley 1581).
- Aceptación: informe que confirme o refute:
  - límites por IP efectivos;
  - ninguna respuesta revela si un correo existe;
  - el punto se redondea en el servidor;
  - no hay borrado por GET;
  - el email se anonimiza tras avisar;
  - no hay reenvíos en eventos repetidos o concurrentes;
  - no se exponen sedes de tiendas no publicadas;
  - las pruebas de T2/T3 pasan con `-Dtest=`.

Resultado (2026-12-21), sobre el diff de la rama:
- Límites por IP efectivos: confirmado. `ClientIp` solo acepta `CF-Connecting-IP` desde proxies de confianza. Límites: GET 60/min, alta 5/h y baja 30/min. Prueba del sexto alta → 429.
- Ningún correo se revela: confirmado. El alta responde siempre 202 con datos válidos (duplicado o punto ya cubierto incluidos); la baja responde siempre 204.
- Punto redondeado en el servidor: confirmado (`CoverageService.round`, 0,01°), con prueba.
- Sin borrado por GET: confirmado. La baja es un POST que se lanza al pulsar el botón; el token viaja en `#token=`.
- Email anonimizado: confirmado y endurecido. Marcar y borrar el correo es una sola sentencia (`UPDATE … RETURNING`), así que no queda ninguna fila avisada con el correo guardado.
- Sin reenvíos: confirmado con eventos repetidos y con 6 hilos concurrentes.
- Sedes no publicadas: no se exponen (`PUBLISHED_FROM_SQL`); hay prueba con un almacén INACTIVE.
- Pruebas `-Dtest=`: pasan (Coverage*, WebSecurityConfigTest, ModularityTests, BeanConstructorsTest, CacheConfigTest, BranchMapQueriesTest, EmailTemplateStyleTest, ScheduledLockRuleTest).
- Endurecido: el lugar rechaza enlaces, `@` y caracteres de control, porque va en el asunto de un correo dirigido a una dirección no verificada.
- Riesgo residual aceptado: sin doble opt-in, alguien puede inscribir un correo ajeno. Lo mitigan el envío único, el límite de 5/h y el enlace de baja.

## 6. Riesgos y verificación

- **`ListingsChanged` frecuente** (cada edición de inventario): el notifier filtra rápido si el evento no trae `branchIds`/`storeIds`, y la consulta de pendientes usa el índice parcial.
- **Avisos duplicados por concurrencia**: el `UPDATE … WHERE notified_at IS NULL` es la única puerta; verificarlo en T3 y T6.
- **Latencia a BD (~70 ms)**: el endpoint de cobertura se cachea; el frontend lo pide una vez por área.
- **Conflicto con `feature/filtros-progresivos`**: T5 espera su fusión.
- **Texto legal**: `consentVersion` debe coincidir con la política de datos publicada; si cambia el texto, sube la versión.

## 7. Fase 2 (planificada)

Ficha y checkout: tarea **T18** de `PLAN-envios-recogida-transportadoras.md` (v5.0), con `CoverageMatcher` y `ShippingQuoter`.

## 8. Ajustes de coherencia (2026-12-07)

- Cuando exista v3.3 (multisegmento), `GET /marketplace/coverage` acepta `segment` opcional y cuenta solo sedes que atienden ese segmento; sin parámetro, igual que hoy.
- Cuando existan servicios a domicilio (v5.2), la cobertura de un taller incluye su radio de servicio a domicilio, no solo la distancia a la sede.
- El correo de aviso pasa por `NotificationPort` cuando exista (v3.0.x); hasta entonces, `EmailService`.
