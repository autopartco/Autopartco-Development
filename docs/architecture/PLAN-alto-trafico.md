# PLAN — Autopartco preparado para alto tráfico

Decisiones de fondo: ADR 0015. Fecha: 2026-12-26.

## 1. Objetivo y alcance

Que el marketplace aguante picos de visitas anónimas con la infraestructura actual (VPS KVM 1, Supabase us-east-1, Vercel Hobby) sin pagar servicios nuevos, y saber con números dónde está el techo.

- **Entra:** caché compartida de lecturas públicas, escrituras por visita en lotes, protección de la instancia (límites, pool, hilos), preparación barata para varias instancias, pruebas de carga con umbrales.
- **No entra:** segundo VPS, Redis, CDN de pago, subir el plan de Supabase o del VPS (opcionales, §6), RUM nuevo (descartado por el usuario; RUM sigue ≤ 10 %), checkout y portal (tráfico autenticado bajo).

## 2. Diagnóstico (ordenado por riesgo)

| # | Cuello de botella | Dónde | Efecto con mucho tráfico |
|---|---|---|---|
| 1 | Sin caché compartida: cada visitante anónimo llega a Tomcat | sin CDN delante de `api.autopartco.co`; `MarketplaceHttpCacheFilter` solo sirve al navegador de cada uno | 1 vCPU serializa JSON y GC; Caffeine evita la BD pero no la CPU |
| 2 | Escrituras síncronas por visita | `TrafficRecorder` (INSERT por pageview), `VisibilityRecorder` (INSERT…SELECT), `AdEvents` (hasta 24 INSERT por llamada) desde `TrafficController` | ocupan conexiones del pool de 10 que necesitan búsqueda y detalle |
| 3 | Pool y conexiones | Hikari 10 por slot, `connection-timeout` 10 s; blue/green = 20 conexiones; tope del pooler de Supabase sin verificar | con cola en Hikari, Tomcat (200 hilos por defecto) acumula esperas de 10 s → cascada |
| 4 | Sin límites en nginx | solo límites en memoria de la app (`TrafficController`, `RateLimiters`) | un bot agota CPU antes de llegar al 429 |
| 5 | `/home` sin caché HTTP | `HomeController` responde `no-store` por los tokens de anuncio | la portada, la ruta más visitada, no se puede compartir en caché |
| 6 | Cuenta por pageview autenticado | `accountLookup.findByEmail` en `/pageview` y `/ads` | una lectura de BD extra por visita con sesión |
| 7 | Estado en memoria para N instancias | límites de `TrafficController` (mapas propios, no `RateLimiters`), `RotatedRefreshTokens`, invalidación de `ResilientCache` solo local | correcto con 1 instancia; bloquea escalado horizontal |
| 8 | Crecimiento de tablas de eventos | `traffic_events` sin dedupe ni retención | disco del plan de Supabase |

Ya resuelto: ShedLock JDBC en todo `@Scheduled` (`SchedulerLockCoverageTest`), JWT sin estado, `WebVitalsRecorder` agrega en memoria y vuelca cada minuto con UPSERT conmutativo, RUM al 10 % (`frontend/src/lib/rum.ts`), índices GIN/trigramas de `search_listings`, assets `immutable` en Vercel.

## 3. Componentes y responsabilidades

- **nginx del VPS:** microcaché de GET públicos, límites por IP, gzip. Configuración versionada en `tools/release/vps/nginx/`.
- **`MarketplaceHttpCacheFilter`:** única fuente de la política HTTP (qué es `public`, cuánto dura).
- **`EventBatcher` (nuevo, `shared/events` o `operations/metrics`):** cola acotada + volcado por lotes para los tres registradores.
- **Registradores** (`TrafficRecorder`, `VisibilityRecorder`, `AdEvents`): validan en la petición y entregan filas al batcher.
- **`tools/load/`:** escenarios k6 con umbrales.

## 4. Contratos

### 4.1 Caché HTTP
- `PUBLIC_CACHE = "public, max-age=30, s-maxage=30, stale-while-revalidate=120, stale-if-error=600"`.
- Rutas `PUBLIC` añadidas tras inventario (T6): categorías de servicios, `/services/{id}`, ciudades de cobertura, preguntas y reseñas públicas, `/branches/map`, marcas de vehículos. Cada una solo si no depende del visitante.
- `GET /marketplace/home` pasa a `PUBLIC` sin tokens de anuncio; los anuncios de portada se piden aparte a `GET /marketplace/ads?placement=HOME` (`no-store`; hoy solo existen `CATEGORY_TOP` y `PRODUCT_RELATED`, se añade `HOME`). Forma exacta del cuerpo: la decide T7 con `docs` OpenAPI (ADR 0013).

### 4.2 nginx
- Clave: `$scheme$host$request_uri`. Solo `GET|HEAD`. `proxy_cache_bypass`/`no_cache` si hay `Authorization` o cookie `autopartco_refresh`.
- Respeta `Cache-Control` de origen (sin `proxy_ignore_headers`); no cachea `private`, `no-store`, `Set-Cookie`.
- `proxy_cache_lock on; proxy_cache_use_stale updating error timeout http_502 http_503; proxy_cache_background_update on;` cabecera `X-Cache-Status`.
- `limit_req`: `/api/v1/events/` 5 r/s burst 20 por IP; resto del API 20 r/s burst 60 por IP; 429 con cuerpo JSON igual al de la app.
- Zona de caché ≤ 200 MB en disco, `keys_zone` 20 MB.

### 4.3 EventBatcher
```java
public final class EventBatcher<T> {
    EventBatcher(String name, int capacity, int maxBatch, Duration flushEvery, Consumer<List<T>> writer, MeterRegistry m);
    boolean offer(T event);          // nunca bloquea; false si la cola está llena (cuenta "dropped")
    void flush();                    // vuelca todo en lotes de maxBatch
    @PreDestroy void close();        // vuelca como mucho 10 s
}
```
- Configuración: `app.events.batch.capacity` (10 000), `max-batch` (500), `flush-every` (2 s).
- Métricas: `events.batch.queued|dropped|written|failed{name}`.
- Escritura: `JdbcTemplate.batchUpdate` del SQL actual de cada registrador, una transacción por lote; un fallo se registra y el lote se descarta (sin reintento infinito).
- `TrafficRecorder.record(...)` y `VisibilityRecorder.record(...)` conservan firma y `boolean` (validación síncrona). `AdEvents.record(...)` devuelve los tokens válidos encolados.

### 4.4 Límites de la instancia
- `server.tomcat.threads.max=64`, `server.tomcat.accept-count=100`, `server.tomcat.connection-timeout=5s`.
- Hikari: `maximum-pool-size` 10 (o el tope de T1 dividido entre 2 slots), `connection-timeout` 3 s.
- `management.server.port=9081` en `127.0.0.1` exponiendo `health,metrics,prometheus` (nginx no lo publica).

### 4.5 k6
- `tools/load/scenarios/{browse,search,events,spike}.js`, `tools/load/README.md`.
- `BASE_URL` obligatorio; si contiene `autopartco.co` y falta `ALLOW_PROD=1`, aborta.
- Umbrales: `http_req_failed < 1 %`; p95 lecturas cacheadas < 300 ms; p95 `/search` < 800 ms; p95 `/events/*` < 150 ms; 0 respuestas 5xx en `browse`.
- Mezcla `browse`: 40 % detalle de producto, 25 % búsqueda, 15 % home, 10 % tienda, 10 % categorías; cada vista dispara `pageview` y, con probabilidad 0,1, un beacon RUM.

## 5. Tareas

Secuencia: T1 → T2–T6 (backend, de una en una) → T7–T8 (frontend) → T9 (ops) → T10–T11 (qa). T9 y T10 pueden empezar en paralelo a backend porque tocan `tools/`.

### T1 — Diagnóstico de BD y pool (solo lectura)
- **Modelo:** Sonnet · **Agente:** `database` · **Archivos:** ninguno del repo (script en el chat; SQL nunca al repo).
- **Instrucción:** «En Autopartco (Supabase Production `jtzysdjircncvodgqaht`), entrega un script de solo lectura para que la sesión principal lo ejecute con autorización: `max_connections`, conexiones por `application_name`/estado en `pg_stat_activity`, top 20 de `pg_stat_statements` por `total_exec_time` y por `calls`, tamaño de `traffic_events`, `store_visibility_events`, `ad_events`, `web_vitals_daily`, y `EXPLAIN (ANALYZE, BUFFERS)` de la búsqueda de `SearchSql.pageWithFacets` y del detalle de `ListingQueries` con parámetros reales. Indica el modo del pooler que usa `DB_HOST`/`DB_PORT` y su tope de clientes según el plan. Propón índices o una retención de `traffic_events` (con su impacto en informes) solo si el plan lo justifica.»
- **Aceptación:** informe en la carpeta de notas con: tope de conexiones vs. 20 de blue/green, 3 consultas más caras con su plan, índices propuestos (o «ninguno») y tamaño de tablas.

### T2 — EventBatcher y registradores por lotes
- **Modelo:** Sonnet · **Agente:** `backend` · **Archivos:** `operations/metrics/TrafficController.java`, `core/analytics/TrafficRecorder.java`, `core/analytics/VisibilityRecorder.java`, `core/advertising/AdEvents.java`, nueva clase `EventBatcher`, `application.yaml`, pruebas.
- **Instrucción:** «Implementa el contrato §4.3 de `docs/architecture/PLAN-alto-trafico.md`. Los tres registradores validan en la petición y encolan; la escritura usa el SQL actual con `batchUpdate`. Respuestas 204/429 sin cambios. Prueba unitaria del batcher (cola llena descarta y cuenta, volcado por tamaño y por tiempo con `Clock` falso, `close()` vuelca) y prueba con Testcontainers (`support/CoreSchema`) de que 1 000 pageviews quedan en `traffic_events` y la dedupe de `ad_events`/`store_visibility_events` se conserva. Pruebas solo con `-Dtest=<Clase>`.»
- **Aceptación:** pruebas nuevas en verde; `TrafficControllerTest` existente en verde; ninguna llamada a `jdbcClient` en el hilo de la petición de `/events/*`.

### T3 — Cuenta del visitante sin consulta por evento
- **Modelo:** Haiku · **Agente:** `backend` · **Archivos:** `operations/metrics/TrafficController.java`, prueba.
- **Instrucción:** «En `TrafficController`, resuelve `accountId` de `/pageview` y `/ads` con una caché Caffeine email→accountId (5 min, 10 000 entradas) o con el claim del JWT si ya lo trae. Sin cambio de contrato.»
- **Aceptación:** prueba que verifica una sola llamada a `AccountLookup` para dos eventos del mismo usuario.

### T4 — Límites de TrafficController sobre RateLimiters
- **Modelo:** Sonnet · **Agente:** `backend` · **Archivos:** `operations/metrics/TrafficController.java`, `shared/web/RateLimiters.java` (si hace falta), pruebas.
- **Instrucción:** «Sustituye los mapas propios de `TrafficController` (`calls`, `storeCalls`, `storeDailyCalls`) por `SlidingWindowRateLimiter` de `RateLimiters`, con los mismos topes (60/min IP, 20/min y 300/día por IP+almacén) y el mismo código `TRAFFIC_RATE_LIMITED`, para que usen Redis si `REDIS_URL` existe.»
- **Aceptación:** pruebas actuales de límites en verde; sin mapas `ConcurrentHashMap` de límites en la clase.

### T5 — Límites de Tomcat, Hikari y métricas internas
- **Modelo:** Sonnet · **Agente:** `backend` · **Archivos:** `application.yaml`, `application-prod.yaml`, `shared/security/WebSecurityConfig.java` (si el puerto de gestión lo exige).
- **Instrucción:** «Aplica §4.4 del plan. El tope del pool sale de T1. El puerto de gestión escucha solo en `127.0.0.1` y nunca se publica por nginx ni en `-p` de `tools/release/vps/slot.sh` (si hay que tocar `slot.sh`, dilo y lo hace la sesión principal). Cambio de seguridad: requiere autorización del usuario antes de fusionar.»
- **Aceptación:** `BackendApplicationTests` (`-Dtest=BackendApplicationTests`) en verde; `curl 127.0.0.1:9081/actuator/metrics/hikaricp.connections.active` responde en local; `/actuator/metrics` por el puerto público responde 404.

### T6 — Política HTTP: s-maxage, stale-if-error y rutas públicas
- **Modelo:** Haiku · **Agente:** `backend` · **Archivos:** `shared/web/MarketplaceHttpCacheFilter.java`, su prueba.
- **Instrucción:** «Cambia `PUBLIC_CACHE` al valor de §4.1 y añade a `ROUTES` como `PUBLIC` los GET anónimos de §4.1 tras confirmar en cada controlador que la respuesta no depende de cookie, área (`ap_area`) ni sesión. Lista en la PR las rutas revisadas y descartadas.»
- **Aceptación:** `EtagFilterTest` y prueba del filtro en verde con casos nuevos por ruta.

### T7 — Portada cacheable
- **Modelo:** Sonnet · **Agente:** `backend` y luego `frontend` · **Archivos:** `marketplace/home/HomeController.java`, `marketplace/ads/MarketplaceAdsController.java`, contrato OpenAPI, `MarketplaceHttpCacheFilter`; en frontend la página de inicio y `frontend/src/lib/api-schema.d.ts`.
- **Instrucción:** «Separa los anuncios patrocinados de `GET /marketplace/home`: el cuerpo deja de llevar tokens y pasa a `PUBLIC`; añade el placement `HOME` a `MarketplaceAdsController` (hoy solo `CATEGORY_TOP` y `PRODUCT_RELATED`) y la portada pide sus anuncios a `GET /marketplace/ads?placement=HOME` (`no-store`, tokens por llamada como hoy). El frontend pinta la portada sin esperar a los anuncios y sin CLS (reserva el hueco, sigue `docs/design/AUTOPARTCO_DESIGN_SYSTEM.md`). Respeta la carcasa del ADR 0014.»
- **Aceptación:** `GET /home` sin sesión trae `Cache-Control: public…` y ETag; impresiones de anuncios de portada se siguen registrando (prueba de integración); `check-bundle.mjs` y pruebas del frontend en verde.

### T8 — Guardas del frontend para eventos
- **Modelo:** Haiku · **Agente:** `frontend` · **Archivos:** `frontend/src/lib/rum.ts`, `pageview.ts`, `visibility.ts`, pruebas.
- **Instrucción:** «Añade una prueba que falle si `RUM_SAMPLE_RATE > 0.1`. Verifica que `pageview` y `visibility` usan `navigator.sendBeacon` (o `fetch` con `keepalive`) y que no reintentan ante 429; si reintentan, quítalo.»
- **Aceptación:** pruebas en verde; sin reintentos ante 429.

### T9 — nginx: microcaché y límites
- **Modelo:** Sonnet · **Agente:** sesión principal (`tools/` no tiene agente) · **Archivos:** `tools/release/vps/nginx/api.conf` (nuevo), `tools/release/vps/nginx/apply.sh` (nuevo), `docs/deploy/ENVIRONMENTS.md`.
- **Instrucción:** «Versiona el sitio nginx de `api.autopartco.co` (pide al usuario el actual `/etc/nginx/sites-enabled/…` para partir de él) y añade §4.2. `apply.sh` copia, ejecuta `nginx -t` y recarga; si falla, restaura (mismo patrón que `upstream.sh`). Aplicarlo en el VPS es un despliegue: requiere autorización.»
- **Aceptación:** en local (`nginx` de Docker delante del backend) dos GET anónimos seguidos a `/marketplace/products/{id}` dan `X-Cache-Status: MISS` y `HIT`; con `Authorization` siempre `BYPASS`; `/search` nunca `HIT`; 30 POST/s a `/events/pageview` desde una IP reciben 429.

### T10 — Pruebas de carga k6
- **Modelo:** Sonnet · **Agente:** sesión principal · **Archivos:** `tools/load/` (nuevo).
- **Instrucción:** «Crea los escenarios y umbrales de §4.5 con datos de semilla locales (`tools/seed`). Ejecución por la imagen `grafana/k6` de Docker (descargarla requiere autorización) o k6 instalado. `README.md` con cómo levantar el entorno local, nginx de T9 incluido, y cómo leer el resultado.»
- **Aceptación:** `k6 run` contra local termina y evalúa umbrales; con `BASE_URL=https://api.autopartco.co` sin `ALLOW_PROD=1` aborta antes de enviar nada.

### T11 — Línea base y techo
- **Modelo:** Opus · **Agente:** `qa-seguridad` · **Archivos:** ninguno (informe en notas).
- **Instrucción:** «Con T2–T10 fusionados, ejecuta `tools/load` en local con el contenedor limitado a `--cpus 1 --memory 1200m` (igual que un slot). Sube la carga en escalones hasta romper un umbral. Reporta RPS sostenidos en `browse` antes y después de la microcaché, el primer recurso que se agota (CPU, Hikari, hilos) según `/actuator/metrics` y descartes de `EventBatcher`. QA solo sobre lo cambiado.»
- **Aceptación:** tabla escalón → RPS, p95, errores, recurso saturado; recomendación de si hace falta alguna opción de §6.

## 6. Opcionales con coste o servicio externo (decide el usuario)

| Opción | Coste | Cuándo |
|---|---|---|
| Cloudflare Free delante de `api.autopartco.co` (proxy + caché que respeta `s-maxage`) | 0, pero cambio de DNS y servicio externo | si T11 muestra techo de CPU en nginx/red del VPS |
| VPS KVM 2 (2 vCPU) | pago mensual | si T11 satura CPU con la microcaché activa |
| Subir compute de Supabase | pago | si T1/T11 muestran tope de conexiones o CPU de BD |
| Segundo VPS + balanceo | pago | tras la fase 2 (abajo) |
| Redis gestionado | pago | solo con varias instancias estables |

**Fase 2 (solo si se elige escalar en horizontal):** invalidación de `ResilientCache` entre instancias con `LISTEN/NOTIFY` de Postgres, `RotatedRefreshTokens` persistido en la tabla de sesiones, `WebVitalsRecorder` ya es apto. Diseño con Opus (`arquitecto`) cuando se decida.

## 7. Riesgos y puntos a verificar

- **Pooler de Supabase:** si el tope de clientes es menor que 20, el blue/green ya puede fallar hoy (T1 primero).
- **Datos viejos en caché:** precio/stock hasta 30 s + `stale` para anónimos; el checkout no se cachea. Validar con negocio.
- **Cookie `ap_area`:** si una ruta `PUBLIC` cambiara según el área, nginx la compartiría mal. T6 revisa cada ruta.
- **Pérdida de eventos:** ≤ 2 s en una caída o con cola llena; vigilar `events.batch.dropped`.
- **Puerto de gestión (T5):** cambio de seguridad; no debe quedar expuesto.
- **k6 contra producción:** prohibido sin autorización explícita; el tráfico de prueba ensuciaría métricas de tiendas.
- **Vercel Hobby:** el frontend estático ya está en el CDN; no añadir funciones ni middleware (coste y términos de uso).
