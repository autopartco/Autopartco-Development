# PLAN — Fundación técnica v3.0.0

Versión: **v3.0.0**. Índice general: `PLAN-MAESTRO-v3-v7.md`. Secuencia: `database` → `backend` → `frontend` → `qa-seguridad`.

## 1. Objetivo y alcance

Dejar listas las piezas que todos los planes v3–v7 reutilizan, para no construirlas cinco veces y poder probar todo en local antes de publicar.

Entra:
1. **Entorno local reproducible**: Postgres 17 en Docker con el esquema de `autopartco-dev`, datos semilla sintéticos y adaptadores sandbox de cada servicio externo.
2. **Aislamiento de pruebas**: las pruebas de integración usan Testcontainers y nunca la BD del `.env`; se retira el riesgo de `BackendApplicationTests`.
3. **Rendimiento medido como cliente**: presupuestos por ruta medidos en un navegador real y RUM (Web Vitals) en producción.
4. **Piezas compartidas**: `shared/crypto` (secretos cifrados), `shared/outbox` (eventos salientes con reintento), `shared/flags` (banderas en BD). Las tareas programadas ya usan ShedLock (tabla `shedlock`): toda tarea nueva lo usa; no se crea otro mecanismo.
5. **Migración de la BD a us-east-1** (`docs/backlog/PLAN-migracion-us-east-1.md`, sin cambios): es la causa raíz de la lentitud (~70 ms por viaje a BD).

No entra: cambios funcionales visibles, Redis, varios VPS, separación de frontends (v4.3).

## 2. Componentes

| Capa | Componente | Responsabilidad |
|---|---|---|
| repo | `tools/local/` (`compose.yaml`, `dump-schema.sh`, `seed/`) | Postgres local, volcado del esquema (archivo generado y en `.gitignore`, no se versiona SQL), semilla sintética |
| backend | perfil `local` | Apunta a la BD local; todos los adaptadores externos en modo sandbox o simulado |
| backend | `src/test/.../support/PostgresContainerSupport` | Testcontainers con el esquema volcado; base para las pruebas de integración |
| backend | `shared/crypto/SecretBox` | AES-256-GCM, clave por propósito derivada con HKDF de `APP_MASTER_KEY`, versión de clave para rotar |
| backend | `shared/outbox` | Tabla `outbox_events`, escritura en la misma transacción, despachador con backoff, idempotencia por `event_id` |
| backend | `shared/flags/FeatureFlags` | `feature_flags(key, enabled, audience jsonb)` con caché Caffeine e invalidación por evento |
| backend | ShedLock (existente) | Regla: todo `@Scheduled` nuevo lleva `@SchedulerLock` (lo exige el despliegue blue/green de `PLAN-despliegue-sin-corte.md`); prueba de arquitectura que lo verifica |
| backend | `operations/metrics/WebVitalsController` | Recibe métricas RUM muestreadas (10 %), las agrega por ruta y día |
| frontend | `lib/rum.ts` | Envía LCP, INP, CLS y TTFB con `navigator.sendBeacon` |
| repo | `tools/perf/` | Guion de recorrido de cliente (inicio → búsqueda → ficha → carrito → checkout; portal → productos → venta) en navegador real con 4G simulada |

## 3. Contratos

```java
public interface SecretBox {                         // shared/crypto
    byte[] seal(String purpose, byte[] plaintext, byte[] aad);   // purpose: "carrier", "erp", "payout", "dian-cert"
    byte[] open(String purpose, byte[] sealed, byte[] aad);      // lanza SecretBoxException; nunca registra el contenido
}
public interface Outbox {                            // shared/outbox
    void enqueue(String type, String aggregateId, Object payload);   // dentro de la transacción del llamador
}
public interface OutboxHandler { String type(); void handle(OutboxEvent e) throws Exception; }
public interface FeatureFlags { boolean enabled(String key, FlagContext ctx); }
```

BD (Supabase `autopartco-dev`; no se escribe SQL en el repo):
```
outbox_events(id uuid pk, type text, aggregate_id text, payload jsonb, attempts int, next_attempt_at timestamptz,
              status text check in ('PENDING','DONE','DEAD'), last_error text, created_at timestamptz)
  index (status, next_attempt_at) where status = 'PENDING'
feature_flags(key text pk, enabled boolean, audience jsonb, updated_by uuid, updated_at timestamptz)
web_vitals_daily(day date, route text, device text, metric text, p75 numeric, samples int, pk(day, route, device, metric))
```

`POST /api/v1/rum` (público, límite por IP 60/min, cuerpo ≤ 2 KB): `{route, device, metrics:{LCP,INP,CLS,TTFB}}` → `204`.

### Definición de terminado (aplica a todas las tareas de v3–v7)

| Regla | Comprobación |
|---|---|
| Funciona en local | Backend con perfil `local`, frontend con `npm run dev`, BD local y sandbox; el recorrido de la tarea se hace en el navegador |
| Rendimiento como cliente | `tools/perf` en navegador real: LCP p75 ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1 en 4G simulada; nunca se acepta una medida hecha con `curl` o desde la consola |
| Costo | Cada endpoint nuevo declara su número de consultas (sin N+1) y lo verifica en la prueba; listas paginadas; JS inicial del marketplace ≤ 170 KB gz por ruta |
| Seguridad | Autorización por `store_id` del token, secretos con `SecretBox`, sin datos personales en logs |
| Limpieza | `ModularityTests` verde, un caso de uso por clase, puertos para servicios externos, pruebas con `-Dtest=` |

## 4. Decisiones

| Decisión | Motivo | Descartado |
|---|---|---|
| Esquema local volcado bajo demanda, no versionado | Cumple «SQL solo en Supabase» y evita deriva | Migraciones Flyway en el repo |
| Testcontainers en pruebas de integración | Aísla la BD real; reproducible | H2 (no soporta jsonb, arrays ni GIN) |
| Una clave maestra con HKDF por propósito | Una sola variable y una sola rotación | `CARRIER_CREDENTIALS_KEY`, `INTEGRATIONS_MASTER_KEY`, etc. por separado |
| Outbox en BD | Sin Redis ni broker; consistencia con la transacción | Kafka o RabbitMQ (costo y operación) |
| RUM propio y muestreado | Mide lo que vive el cliente real, sin terceros | Medir solo en laboratorio |

## 5. Tareas

**T1 — Entorno local** · Sonnet · `arquitecto` + usuario · **hecho en el repo** (`tools/local/`, perfil `local`, `generate_seed.py --local`, guía `docs/deploy/entorno-local.md`; falta que el usuario ejecute el volcado con la URL del pooler)
Archivos: `tools/local/compose.yaml`, `tools/local/dump-schema.sh` (usa `pg_dump --schema-only` contra `autopartco-dev`, salida en `.gitignore`), `tools/local/seed/` (semilla sintética: 3 almacenes, 2 ciudades, 500 productos), `docs/deploy/entorno-local.md`. Instalar Docker y ejecutar el volcado requiere autorización.
Aceptación: desde cero, `docker compose up` + `dump-schema.sh` + semilla deja el portal y el marketplace navegables en local con pagos sandbox.

**T2 — Aislamiento de pruebas** · Sonnet · `backend` · **hecho** (`BackendApplicationTests` contra Postgres de Testcontainers; esquema de prueba en `support/CoreSchema`; CI ejecuta toda la suite; guardas de agentes actualizadas)
Archivos: `backend/src/test/.../support/PostgresContainerSupport.java`, `BackendApplicationTests` migrado al contenedor, `pom.xml` (Testcontainers; requiere autorización).
Aceptación: `mvn test -Dtest=BackendApplicationTests` no abre conexión a la BD del `.env` (verificado con la BD del `.env` apagada).

**T3 — `SecretBox`, `Outbox`, `FeatureFlags` y regla de ShedLock** · Opus · `backend` · **hecho** (`shared/crypto`, `shared/outbox`, `shared/flags`, `ScheduledLockRuleTest`; `outbox_events` y `feature_flags` creadas en Supabase con RLS cerrado; falta que el usuario ponga `APP_MASTER_KEY` en el `.env` y en el VPS antes del primer uso)
Archivos: `shared/crypto/**`, `shared/outbox/**`, `shared/flags/**`, prueba ArchUnit/Modulith «todo `@Scheduled` tiene `@SchedulerLock`». `APP_MASTER_KEY` en el `.env` raíz (requiere autorización).
Aceptación: `-Dtest=SecretBoxTest,OutboxDispatcherTest,FeatureFlagsTest,ScheduledLockRuleTest`: AAD distinta → falla; rotación lee la versión anterior; evento con fallo reintenta con backoff y pasa a `DEAD` tras N intentos; un `@Scheduled` sin `@SchedulerLock` rompe la prueba.

**T4 — Tablas de soporte** · Haiku · `database` · **hecho** (verificado el 2026-12-21 en Supabase Production: `outbox_events`, `feature_flags` y `web_vitals_daily` con RLS activo y sin políticas; el asesor solo da el aviso informativo `rls_enabled_no_policy`, igual que el resto de tablas)
Aplicar en Supabase las tablas de §3 con RLS cerrado.
Aceptación: `list_tables` las muestra; `get_advisors` sin alertas nuevas.

**T5 — RUM y guion de recorrido** · Sonnet · `backend` (endpoint) → `frontend` (`lib/rum.ts`) → `arquitecto` (`tools/perf/`) · **RUM hecho** (`web_vitals_daily` en Supabase con columna `buckets`: histograma fijo para que el p75 sea exacto al sumar lotes de varias instancias; `POST /api/v1/rum`; `lib/rum.ts` sin dependencias). **`tools/perf/` hecho** (2026-12-21): Playwright 1.66.1, `npm run perf` mide el build local con perfil móvil y escribe el informe por ruta; con `--rum` el recorrido local sumó 39 muestras en `web_vitals_daily`. Primera medición local: CLS de 0,22 a 0,43 en casi todas las rutas y LCP de 3,4 a 6,9 s en inicio, producto y servicios
Aceptación: tras navegar el recorrido en local aparecen filas en `web_vitals_daily`; `tools/perf` produce un informe por ruta con LCP/INP/CLS.

**T6 — Migración us-east-1** · hecho el 2026-12-21 (corte y medición); ver `docs/backlog/PLAN-migracion-us-east-1.md` (requiere autorización: servicio de pago y despliegue).
Aceptación: la del plan; además, el informe de `tools/perf` antes y después.

**T7 — QA** · Opus · `qa-seguridad` · **hecho** (2026-12-21: `SecretBoxTest`, `OutboxDispatcherTest`, `FeatureFlagsTest`, `ScheduledLockRuleTest`, `WebVitalsControllerTest`, `WebVitalsBucketsTest` en verde; outbox y flags solo registran id, tipo y clase de excepción; RUM limita por IP antes de leer el cuerpo y lo corta en 2 KB; el perfil `test` apunta a un puerto inalcanzable. Hallazgo corregido: `CryptoProperties.toString` oculta las claves maestras (prueba en `SecretBoxTest`))
Solo el diff: secretos fuera de logs, límite del endpoint RUM, ausencia de acceso a la BD real en pruebas.

## 6. Riesgos

- Docker en Windows con WSL2: documentar requisitos en T1.
- Deriva entre el volcado local y Supabase: volver a volcar antes de cada versión mayor.
- RUM y privacidad: no se envía URL completa ni identificadores; solo la plantilla de ruta (`/producto/:id`).
