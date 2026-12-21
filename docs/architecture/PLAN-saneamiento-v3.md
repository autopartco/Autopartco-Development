# PLAN — Saneamiento v3.0.0 (código, BD, seguridad y repositorio)

Versión: **v3.0.0**, antes de cualquier funcionalidad nueva (regla 1 del plan maestro). ADR: `docs/adr/0012-seguridad-y-saneamiento.md`. Índice: `PLAN-MAESTRO-v3-v7.md`. Lo que ya cubre `PLAN-fundacion-v3.md` (Testcontainers, outbox, `SecretBox`, ShedLock, RUM) no se repite aquí; se cita.

Fuentes: auditorías de backend, frontend y seguridad (2026-12-07) y advisors de Supabase `autopartco-dev`.

## 1. Veredicto

- **Backend:** bien organizado (Modulith sin violaciones, `PageResponse`, `StoreAccess`). Problemas: no hay CI de pruebas, el SQL a mano no se prueba contra el esquema real, y cada petición autenticada hace de 4 a 7 consultas de «plomería» (~70 ms por viaje).
- **Frontend:** pantallas sólidas (tipado estricto, a11y, sin secretos). Problemas: `portal` hace de librería compartida, un solo router y una sola carcasa para las tres apps, dos clientes autenticados, caché sin caducidad y 0 pruebas.
- **BD:** 18 funciones con `search_path` mutable, `pg_trgm`/`unaccent` en `public`, 31 FK sin índice, 186 índices sin uso y tablas heredadas sin uso.
- **Seguridad:** sin críticos; 3 altos (endpoints públicos sin límite, reactivación de cuentas suspendidas, llave root del VPS en secretos de repositorio).

## 2. Hallazgos y tareas

Prioridad: **C** crítica, **A** alta (bloquea el roadmap), **M** media, **B** baja. «Aut.» = requiere autorización del usuario.

### 2.1 Backend

| # | Prio | Hallazgo | Tarea | Modelo · agente | Aceptación |
|---|---|---|---|---|---|
| B1 | A · **hecho** (`.github/workflows/ci.yml`: `./mvnw test` y frontend lint + test + build en PR y push a `develop`) | Sin CI: `deploy-backend.yml` y `Dockerfile` usan `-DskipTests`; no hay workflow de PR | `.github/workflows/backend-ci.yml`: `mvn -B test` (unitarios + `ModularityTests`) en PR a `develop`. Aut. | Haiku · usuario aprueba | PR con test roto queda en rojo |
| B2 | A · **hecho** (Testcontainers sobre `src/test/resources/db/core-schema.sql`, copia del esquema de producción con CHECK, índices únicos y triggers de reglas: 25 pruebas en `StockServiceSqlTest`, `OrderSqlTest`, `ListingQueriesSqlTest` y `StoreAccessSqlTest`, incluido el aislamiento entre almacenes y SKIP LOCKED; las otras ~65 clases siguen sin cubrir) | SQL de 70 clases sin prueba contra esquema real | Ver fundación T2; cubrir primero `OrderPlacement`, `OrderPayments`, `StockService`, `StoreAccess`, `ListingQueries` | Sonnet · `backend` | Renombrar una columna en el fixture rompe esas pruebas |
| B3 | A · **hecho** (cuenta con `@EntityGraph` en 1 SELECT; permiso + estado de la solicitud en 1 consulta: `requirePermission` = 2 consultas; sin caché para no servir estados viejos) | `AccountLookup.findByEmail` dispara ~4 consultas (LAZY `person`, `state`, `accountType`); `StoreAccess.requirePermission` ~3 más; 43 llamadas | `@EntityGraph` en `findByEmailIgnoreCase`; `requirePermission` en una consulta con join; Caffeine corto para `AccountRef` | Sonnet · `backend` | Contador de sentencias: 1 en `findByEmail`, ≤ 2 en `requirePermission` |
| B4 | A · **hecho** (subidas antes de la transacción con descarte si falla, vía `ProductImageUploads`; borrados tras el commit; Hikari explícito) | `ProductImages` llama a Storage dentro de `@Transactional`; Hikari por defecto | Subir antes de la transacción, borrar `afterCommit`, compensar en rollback; configurar Hikari | Sonnet · `backend` | Ninguna llamada a `storageService` con transacción activa (test) |
| B5 | A · **hecho** (registro JDBC de Spring Modulith en `event_publication`: los 4 avisos de negocio son `@ApplicationModuleListener` y se reenvían al arrancar y cada 5 min, máx. 5 intentos y 3 días; los correos con secretos siguen en memoria en su propio pool; un solo `AsyncConfig`) | Eventos en 15 listeners y 5 executors en memoria: se pierden en cada despliegue | Unificar los 5 `AsyncConfig`; correo por outbox (fundación T3) | Opus · `backend` | Matar el proceso tras el commit y el correo sale al reiniciar |
| B6 | A | Sin modelo fiscal por línea | Lo resuelve `PLAN-registro-productos.md` (foto fiscal en `order_details`) | — | — |
| B7 | M · **hecho** (`core.payments.WompiReconciler`: consulta, filtro y aplicación comunes; cada fuente elige candidatos y lo que hace después) | Tres reconciliadores casi iguales (`payments`, `ad_payments`, `seller_payments`) | `PaymentReconciler` genérico por fuente (antes del ledger v4.1) | Sonnet · `backend` | Los 3 jobs usan una clase; tests de conciliación en verde |
| B8 | M · **hecho** (5 escrituras fijas: 1 descuento de stock con bloqueo en orden + pedido, ventas, líneas y pago; prueba `OrderSqlTest` cuenta 4 sentencias del pedido) | Checkout: un INSERT/UPDATE por línea (~15 viajes en un carrito de 5) | `batchUpdate`, stock con `UPDATE … FROM unnest(…)` en orden de bloqueo, `reWriteBatchedInserts=true` | Sonnet · `backend` | Carrito de 5 líneas en 2 sucursales ≤ 8 sentencias |
| B9 | M · **hecho** (`TtlCache` retirado; `catalog:listings`/`catalog:detail` en el `ResilientCacheManager`, detalle por producto vía `ListingsChanged`; inicio y anuncios caducan solos; `ListingCacheTest`) | `TtlCache.invalidateAll()` en 23 sitios; dos sistemas de caché | Invalidación por tienda/clave; retirar `TtlCache` en favor de `ResilientCacheManager` | Sonnet · `backend` | Editar producto de A no vacía home ni la tienda B |
| B10 | M · **hecho** (`/marketplace/products` y `/stores/{id}/products` siempre paginan: sin `page` devuelven ≤ `Paging.MAX_SIZE` con `X-Total-*`; `legacyListings` retirado; el portal pide todas las páginas. Los GET `@Deprecated` de S11 quedan hasta 2027-01, como dice su código) | Listados sin límite (`StoreProductController` sin `page`, `legacyListings`) | Paginación obligatoria; quitar `legacyListings` y endpoints `@Deprecated` (acordar con frontend en `docs/api`) | Sonnet · `backend` | Sin `page` devuelve ≤ `Paging.MAX` |
| B11 | M · **hecho** (Jackson 3 `tools.jackson` en main y test; sin `JacksonConfig` de Jackson 2; `resource-server`; sin versiones fijas) | `jackson-databind` 2.14.1 fijado junto a Jackson 3; `configuration-processor` 3.1.5; `oauth2-authorization-server` sin uso | Migrar a `tools.jackson`, quitar versiones fijas, cambiar a `resource-server`. Aut. | Sonnet · `backend` | `dependency:tree` sin `jackson-databind` directo; tests de auth en verde |
| B12 | M · **hecho** | 404, 405, parámetro faltante y `DataIntegrityViolation` terminan en 500 | Handlers en `GlobalExceptionHandler` (404/405/400/409) | Haiku · `backend` | MockMvc devuelve el código correcto con `ErrorResponse` y sin log `error` |
| B13 | M · **hecho** (`EmailService.send(to, Mail)`; `Mail` sellado con un record por plantilla —la clave es el tipo y el modelo sus campos—; redacción en `AccountMails` y `MarketplaceMails`; `MailTest` cubre las 16) | `EmailService` con 16 métodos `sendX` | `send(templateKey, model)` | Sonnet · `backend` | Sin métodos por funcionalidad; plantillas por clave |
| B14 | B · **hecho** (`QueryParser` 816→451 con `QueryIndex`, `QueryTokens` y `QueryYears`; franja de búsqueda en el bean `searchStripExecutor`; `PaymentSyncRateLimiter` sobre `RateLimiters`; `StaticExecutorRuleTest` prohíbe pools estáticos. `ListingQueries` y demás se dividen al tocarlas) | Clases grandes (`QueryParser` 816, `ListingQueries` 628…); pool estático en `SearchController`; `PaymentSyncRateLimiter` sin límite | Dividir al tocarlas; executor gestionado; reutilizar `RateLimiters` | Sonnet · `backend` | Sin `Executors.new*` estáticos |
| B15 | B · **hecho** (`ddl-auto: none` en `application.yaml` y prod; `update` solo en el perfil `dev`; `validate` en prod espera al volcado completo de T1 para probarlo antes; los «No implementado» son correctos: paquetes sin código) | `ddl-auto: update` duplicado en `application.yaml` y `-dev`; `package-info` «No implementado» desactualizados | Dejar `update` solo en dev local; `ddl-auto: validate` en prod tras B2 | Haiku · `backend` | `application.yaml` sin `update` |

### 2.2 Frontend

| # | Prio | Hallazgo | Tarea | Modelo · agente | Aceptación |
|---|---|---|---|---|---|
| F1 | A · **hecho** (Vitest + jsdom, `npm test`: 5 suites, 40 pruebas) | 0 pruebas | `vitest` y suites de `lib/api`, `lib/http`, `use-async`, `return-path`, `order-payment`. Aut. (dependencia) | Sonnet · `frontend` | `npm run test` en verde, ≥ 5 suites |
| F2 | A · **hecho** (UI y utilidades genéricas en `src/components/common` y `src/lib`; el admin solo reutiliza api/lib de dominio del portal) | `portal` es librería compartida (140 imports desde admin; ciclo portal↔admin) | Mover UI genérica a `src/shared/` | Sonnet · `frontend` | Fuera de portal, `@/features/portal` solo para dominio del portal |
| F3 | A · **hecho** (`src/lib/auth-request.ts`: `authRequest`/`authBlob`) | Dos clientes autenticados; `requireAccessToken` mete checkout en el chunk inicial | `src/lib/auth-request.ts` con una política de 401 | Sonnet · `frontend` | Checkout fuera del modulepreload; `requireAccessToken` = 0 |
| F4 | A · **hecho** (`overrides` en `.oxlintrc.json`) | Fronteras sin control | `no-restricted-imports` en `.oxlintrc.json` | Haiku · `frontend` | El lint falla ante un import prohibido |
| F5 | A · **hecho** (`use-async` propio, sin dependencia nueva: caducidad 5 min con recarga en segundo plano, máx. 150 claves por uso reciente, `AbortSignal` al fetcher que se cancela al desmontar la última pantalla o al invalidar; las API lo adoptan al tocarlas) | Caché de `use-async` sin TTL ni límite; sin `AbortSignal` | TTL, límite y cancelación (o TanStack Query, Aut.) | Opus decide · Sonnet implementa | Pruebas de caducidad y cancelación |
| F6 | A · **hecho** (`src/apps/{marketplace,portal,admin}` con `patchRoutesOnNavigation`; descarga inicial ~230 → 155 kB gzip; lint entre apps y `npm run check:bundle` con topes por app en CI; ver `PLAN-f6-apps-frontend.md`) | Un router y una carcasa para tres apps (~230 kB gzip iniciales) | `src/apps/{marketplace,portal,admin}` (base de v4.3) | Opus diseña · Sonnet | El entry del portal no incluye `SearchBox` ni `LocationPicker` |
| F7 | M · **hecho** (fuera `motion`, `next-themes`, `geist` y `tom-select`: el selector de fabricante usa el Combobox de Base UI; `shadcn` a dev; `cn` sí se usa) | Dependencias muertas (`motion`, `cn`, `geist`, `next-themes`), `tom-select` duplica Base UI, `shadcn` en dependencies | Quitar y sustituir. Aut. | Haiku · `frontend` | 0 imports; baja el chunk inicial |
| F8 | M · **hecho** (45 archivos divididos en secciones, hooks y modelos; `types.ts` como barriles; ningún archivo de `frontend/src` supera 300 líneas) | `product-form-page.tsx` 1078 líneas, `seller-register-page.tsx` 755 | Dividir por secciones con hook | Sonnet · `frontend` | Ningún archivo > 300 líneas |
| F9 | M · **hecho** (ADR 0013, tareas 1–4: springdoc 3.3.0 desactivado en ejecución; `OpenApiContractTest` + `OpenApiNormalizer` generan `docs/api/openapi.json` (249 rutas, 381 esquemas, `@Nullable` en ~120 records); `openapi-typescript` genera `src/lib/api-schema.d.ts` y CI lo comprueba; tipos de la API del frontend como alias del esquema; retirados los 57 mocks (~6.800 líneas), `DATA_SOURCE` y `VITE_MARKETPLACE_DATA_SOURCE`; QA hecha: springdoc solo en pruebas, LF fijo en los archivos generados, build de CI con URL local) | ~6.500 líneas de mocks y ~4.000 de tipos a mano | ADR: OpenAPI con springdoc + `openapi-typescript`; retirar mocks con http | Opus · `arquitecto` | ADR aprobado |
| F10 | M · **hecho** (`npm run lint` sin avisos: variantes `cva` en `*-variants.ts`, almacén de `route-progress` y foco del selector de pago en módulos propios; dependencias del mapa completas) | `live-activity.tsx:55` sin `branchId` en dependencias (bug) | Corregir y limpiar avisos de fast-refresh | Haiku · `frontend` | `npm run lint` sin avisos |
| F11 | M | Refresh por cookie HttpOnly no sirve en WebView de Capacitor | ADR de sesión en apps (antes de v7.0) | Opus · `arquitecto` | **hecho** (2026-12-21): `docs/adr/0010-apps-moviles.md`, aceptado; refresh en el cuerpo solo para origen de app + cabecera, guardado en Keystore |

### 2.3 Base de datos (Supabase `autopartco-dev`; SQL solo allí, Aut. por ser comandos contra la BD)

| # | Prio | Hallazgo | Tarea | Aceptación |
|---|---|---|---|---|
| D1 | A · **hecho** (funciones de `public`, `analytics` y `autopartco_quality` con `search_path` fijo) | 18 funciones con `search_path` mutable | `ALTER FUNCTION … SET search_path = public, pg_temp` | Advisor sin `function_search_path_mutable` |
| D2 | M · **hecho** (`pg_trgm` y `unaccent` en `extensions`; `immutable_unaccent` calificada) | `pg_trgm` y `unaccent` en `public` | Mover a esquema `extensions` y ajustar índices/funciones | Advisor sin `extension_in_public`; búsqueda en verde |
| D3 | M · **hecho** (12 índices en FK de tablas activas) | 31 FK sin índice | Índices en las FK de tablas con escritura o join frecuente | Advisor sin `unindexed_foreign_keys` en tablas activas |
| D4 | M · **hecho** (15 índices sin consulta que los use; definiciones en `backup_saneamiento_v3.dropped_indexes`; se conservan los de FK, los de tablas pequeñas que el código sí filtra y los de pagos) | 186 índices sin uso | Revisar tras 2 semanas de estadísticas en prod; borrar los que no respalden unicidad | Lista aprobada y aplicada |
| D5 | M · **hecho** (respaldo en `backup_saneamiento_v3`; DROP de specifications/migration_*, `compatibilities` y `product_compatibilities`; `refresh_fact_vehicle_demand_daily` pasa a `product_vehicle_rules`) | Tablas heredadas: `specifications`, `units_specifications`, `products_specifications` (20.084 filas), `migration_a3_converted_columns`, `migration_backfill_order_details`; `compatibilities` (80) frente a `product_compatibilities`/`product_vehicle_rules` | Respaldo y `DROP` tras confirmar 0 usos en código. Aut. explícita | Tablas eliminadas; backend y pruebas en verde |
| D6 | B · **hecho** (ADR 0012 §2.1) | 159 tablas con RLS sin políticas | Aceptado: solo accede el backend con rol propio. Documentar en ADR 0012 | ADR lo registra |
| D7 | B | `database/migrations` (118) e `init.sql` ya no son fuente de verdad (el esquema vive en Supabase) | Sustituir por un volcado de esquema generado (fundación T1) y dejar `migrations/` como histórico o borrarlo. Decisión del usuario | **hecho** (2026-12-21): se borraron `init.sql`, `migrations/`, `seeds/` y `scripts/` (tag `historico/database-sql-v2`); `database/schema.sql` lo genera `tools/local/dump-schema.sh`; `database/` sale de `main` |

## 3. Seguridad

Veredicto: **apto con cambios**. Sin críticos. Verificado sin hallazgos: firma y deduplicación de webhooks Wompi, sesión (refresh HttpOnly, access en memoria), `@PreAuthorize` en `/admin`, `StoreAccess` y filtro por `store_id`, SQL parametrizado, subidas por magic bytes, CORS explícito, actuator solo `health`, contenedor sin root, historial de git sin llaves.

| # | Prio | Hallazgo | Tarea | Modelo · agente | Aceptación |
|---|---|---|---|---|---|
| S1 | A · **hecho** (límites por IP: 10/min y 5/h en altas; como mucho 2 solicitudes procesándose a la vez, el resto 429 `UPLOADS_BUSY` antes de leer el cuerpo) | `POST /store-applications` público sin límite: crea cuenta, sube hasta 4×10 MB y envía correo (OOM o cuota agotada) | Limitador por IP en `/store-applications`, `/auth/register`, `/auth/password-recovery/reset`, `/auth/unlock`, `/staff-invitations/accept`; tope de concurrencia en subidas | Sonnet · `backend` | Prueba del interceptor: 429 en la petición N+1 de cada ruta |
| S2 | A · **hecho** (409 `SELLER_COLLABORATOR_ACCOUNT_INACTIVE`) | `AcceptStaffInvitation` reactiva cuentas `INACTIVE` (suspendidas por la plataforma) | Activar solo `PENDING`; `INACTIVE` → 409 | Sonnet · `backend` | Prueba: cuenta `INACTIVE` no cambia de estado ni entra al equipo |
| S3 | A · **hecho** (Environment `production` con revisores; despliegue con usuario `deploy` y sudo limitado; root solo con llave) | `VPS_SSH_KEY` como secreto de repositorio sin Environment protegido; despliegue como `root` | Environment `production` con revisores y solo tags `v*`/`main`; usuario `deploy` sin root con sudo limitado. Aut. | usuario + `arquitecto` | Un workflow en `feature/*` no puede leer la llave |
| S4 | M · **hecho** (2026-12-21: revisado en producción inicio, búsqueda, directorio, tienda con mapa, portal y SDK de Google/Facebook; única violación: `connect-src` de `connect.facebook.net/app_config`, añadido; la CSP completa pasa a `Content-Security-Policy` e incluye `frame-ancestors 'none'`; checkout redirige a Wompi con navegación completa, fuera de la CSP) | `vercel.json` sin CSP, `frame-ancestors`, nosniff, Referrer-Policy, Permissions-Policy | Bloque `headers` con CSP que permita API, Wompi, Google/Facebook y maplibre | Sonnet · `frontend` | `curl -I` muestra las cabeceras; login, checkout, mapa y login social funcionan |
| S5 | M · **hecho** (enfriamiento de 15 min tras 5 fallos por cuenta+IP; ya no pasa a `LOCKED`) | Bloqueo `LOCKED` permanente tras N fallos sin importar IP (bloqueo de terceros) | Backoff temporal por cuenta+IP | Sonnet · `backend` | 6 fallos desde IP A no impiden el login desde IP B |
| S6 | M · **hecho** (`VPS_KNOWN_HOSTS` y `StrictHostKeyChecking=yes`) | `ssh-keyscan` en cada despliegue y `StrictHostKeyChecking=accept-new` (TOFU) | Secreto `VPS_KNOWN_HOSTS` fijo y `StrictHostKeyChecking=yes`. Aut. | Haiku · usuario aprueba | El despliegue falla si cambia la llave del host |
| S7 | M | ✅ Hecho (`PLAN-alcance-por-sucursal.md`): obligatorio; Dueño y Administrador ven todo. Antes: `assignedBranches` solo se aplica en preguntas; analítica, inventario y pedidos aceptan cualquier sucursal | Decidir si el alcance por sucursal es obligatorio; si lo es, filtrar en los casos de uso | Opus · `arquitecto` → `backend` | Colaborador de A recibe 403 al pedir B |
| S8 | M · **hecho** (cubierto por B11; `WompiWebhookControllerTest` 10/10 el 2026-12-21) | `jackson-databind` 2.14.1 lee el cuerpo del webhook | = B11 | — | `WompiWebhookControllerTest` en verde |
| S9 | B · **hecho en parte** (tope de 90 días, `iss` validado, reutilización detectada en memoria con 30 s de gracia; tras un reinicio el token rotado solo se rechaza; la suspensión sigue tardando hasta 5 min) | Refresh deslizante sin tope absoluto ni detección de reutilización; JWT sin validar `iss`; suspensión tarda hasta 5 min | Tope de 90 días, revocar al reutilizar un refresh rotado, validar `iss` | Sonnet · `backend` | Pruebas de `SessionRefreshService` |
| S10 | B · **hecho** (Actions por SHA con la versión en comentario, `temurin` y Openinary por digest, Openinary en `127.0.0.1`, `.github/dependabot.yml` para actualizarlos) | Actions sin SHA, `temurin:26` sin digest, Openinary `:latest` en `0.0.0.0` | Fijar SHA y digest; Openinary en `127.0.0.1` | Haiku · `backend` | Workflows con `@<sha>` |
| S11 | B · **hecho** (`VPS_HOST` obligatoria en `deploy-vps.sh`; llave JWT montada como archivo en `slot.sh`; tokens de correo en `#token=` y `POST`, GET heredados hasta 2027-01; ADR 0012) | IP del VPS en `deploy-vps.sh`; llave RSA por `-e` en `slot.sh`; tokens de un solo uso en query string | Mover IP a secreto; llave por archivo montado; tokens por POST o fragmento | Sonnet · `backend` | — |

Verificaciones manuales (usuario, en el VPS y en los paneles; no se hacen desde el repo):
1. Firewall: solo 22, 80 y 443; 8081/8082 cerrados. Revisar `-p` en `/opt/autopartco/run.sh`.
2. `sshd -T`: sin contraseña, `permitrootlogin` en `no` o `prohibit-password`.
3. fail2ban (sshd y nginx) y actualizaciones automáticas.
4. nginx: `server_tokens off`, HSTS, `client_max_body_size` 12–15 MB, `limit_req` en `/api/v1/auth/` y `/store-applications`, 80→443, `X-Forwarded-For` y `X-Forwarded-Proto`.
5. TLS 1.2/1.3 con renovación automática (SSL Labs A).
6. `/opt/autopartco/backend.env` con permisos 600; grupo docker solo root y deploy.
7. Supabase: PITR o respaldo diario con restauración probada; bucket privado; usuario del backend sin superusuario.
8. GitHub: protección de `develop`, `main` y tags `v*`; 2FA, secret scanning y Dependabot.
9. Vercel: `curl -I` de las cabeceras reales.
10. Cloudflare (si aplica): el origen solo acepta sus rangos.
11. Repetir `git log --all -G 'postgres(ql)?://[^:@/ ]+:[^@ ]{6,}@'` y `npm audit --omit=dev` (Aut.: servicio externo).

## 4. Repositorio (hecho en esta rama)

Borrado lo obsoleto: planes MVP y v2 ya ejecutados, documentos previos al desarrollo, backlog JSON y su workflow, `backend/bin/` (salida de Eclipse versionada), `PLAN.md` raíz, instantáneas fechadas de `graphify-out` y su caché versionada pese a estar en `.gitignore`, la skill `firebase-security-rules-auditor` (no hay Firebase) y los paquetes vacíos `marketplace/{cart,vehiclesearch,comparison,customercare}` que ningún plan usa. `ENVIRONMENTS.md` actualizado (hosting, simulador prohibido en prod). La fase 3 de inteligencia pasó a `docs/backlog/`. Lo que siguió vigente: ADR, `docs/api`, `docs/backend`, sistema de diseño, contexto de agentes, planes v3+ y backlog con versión pendiente.

## 5. Orden de ejecución

1. Seguridad críticas y altas (§3).
2. B1 (CI) → B2/F1 (pruebas) — red de seguridad antes de refactorizar.
3. B3, B4, D1 y F3, F4, F10 (rápidos y de alto impacto).
4. B5, F2, F5 → F6.
5. Medias restantes al tocar cada zona; B7 antes de v4.1; F9 antes de v6.3; F11 antes de v7.0.

## 6. Riesgos

- Refactorizar sin pruebas: por eso B1/B2/F1 van primero.
- `DROP` de tablas: siempre con respaldo y autorización.
- F6 cambia rutas de despliegue en Vercel: verificar en local con build de producción antes.
