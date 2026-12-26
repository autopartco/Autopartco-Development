# ADR 0015 — Alto tráfico: una instancia bien protegida, caché de borde en el VPS y eventos por lotes

- Estado: **Propuesto** (2026-12-26).
- Autor: sesión `arquitecto`
- Relacionado: `docs/architecture/PLAN-alto-trafico.md` (tareas), ADR 0014 (LCP), `PLAN-despliegue-sin-corte.md` (blue/green), memoria «Redis desactivado en prod».

## 1. Contexto

- Backend: un contenedor por slot en un VPS Hostinger KVM 1 (1 vCPU) detrás de nginx (`tools/release/vps/upstream.sh`); en blue/green conviven dos slots unos minutos.
- BD: Supabase us-east-1, Hikari de 10 conexiones por slot (`application.yaml`, `DB_POOL_SIZE`). Durante el cambio de slot son 20.
- Redis vacío en prod: cachés (`shared/cache/AppCaches.java`, TTL 30 s–1 h) y limitadores solo en memoria.
- No hay CDN delante de `api.autopartco.co`: el navegador llama directo al VPS (CSP `connect-src` de `frontend/vercel.json`). `MarketplaceHttpCacheFilter` ya emite `public, max-age=30` + ETag en GET públicos, pero nadie comparte esa caché entre visitantes.
- Cada visita escribe en la BD en el hilo de la petición: `TrafficRecorder` (1 INSERT por pageview), `VisibilityRecorder` (INSERT…SELECT), `AdEvents` (hasta 24 INSERT por lote de impresiones). `WebVitalsRecorder` ya agrega en memoria y vuelca cada minuto.
- El usuario no puede pagar servicios nuevos.

## 2. Decisiones

### 2.1 Escalar primero en vertical sobre una instancia; horizontal solo con datos
Se mantiene una instancia (más el slot transitorio). Se elimina trabajo por petición (caché, lotes) y se protege la instancia (límites en nginx, pool y hilos acotados) antes de añadir máquinas. La app queda «lista para N instancias» en lo que es barato: ShedLock JDBC (ya), JWT sin estado (ya), límites por `RateLimiters` (Redis opcional) e invalidación de caché entre instancias por `LISTEN/NOTIFY` de Postgres (fase 2). Un segundo VPS o Redis gestionado son opcionales con coste.

### 2.2 Caché compartida en nginx del VPS (microcaché)
nginx cachea los GET públicos sin sesión respetando el `Cache-Control` del backend, con `proxy_cache_lock` (colapsa peticiones iguales en una), `use_stale updating|error|timeout` y `background_update`. Nunca cachea con `Authorization` o cookie `autopartco_refresh`, ni rutas `private`/`no-store`. Cloudflare Free delante del API queda como opción gratuita pero externa (cambio de DNS, requiere autorización).

### 2.3 Eventos analíticos asíncronos y por lotes, con pérdida acotada
`/events/pageview`, `/visibility` y `/ads` validan en la petición (forma, firma del token, límites) y encolan; un hilo vuelca cada 2 s o 500 eventos en un `batchUpdate` por tabla en una transacción. Cola acotada: si se llena se descarta y se cuenta. Al apagar se vuelca como mucho 10 s. Se acepta perder ≤ 2 s de eventos si el proceso muere: son métricas, no cobros (los anuncios no se cobran por clic).

### 2.4 Pruebas de carga reproducibles fuera de producción
k6 en `tools/load/` con umbrales en el propio script. Objetivo por defecto: entorno local (`tools/local/compose.yaml`). El script se niega a apuntar a `autopartco.co` sin `ALLOW_PROD=1`, y usar esa variable exige autorización del usuario.

## 3. Opciones descartadas

- **Proxy del API por rewrites de Vercel** (caché del CDN de Vercel): Hobby es de uso no comercial y tiene cuotas de transferencia; añade un salto Vercel→Boston a cada fallo de caché.
- **Middleware/Edge de Vercel**: descartado por coste (ADR 0014).
- **Reactivar Redis / Upstash**: coste o cuota gratuita insuficiente con mucho tráfico; con una instancia, Caffeine basta.
- **Hilos virtuales**: el límite real es el pool de 10 conexiones; más hilos solo alargan la cola hacia Hikari. Se acota Tomcat.
- **Cola externa (Kafka, SQS, Supabase Queues)** para eventos: servicio nuevo y otra pieza que operar; el lote en memoria cubre el volumen previsto.
- **Agregar eventos a contadores diarios en memoria** (como RUM): `store_visibility_events` y `ad_events` deduplican por visitante con índices únicos y los informes leen filas; cambiaría consultas e informes. Se deja el lote de filas.

## 4. Consecuencias y riesgos

- Datos públicos hasta 30 s (más `stale`) desactualizados para anónimos; un cambio de precio o stock se ve tarde en listados. El checkout sigue leyendo la BD.
- El conteo de visitas se retrasa ≤ 2 s y puede perder eventos en una caída o con la cola llena (visible en la métrica de descartes).
- La configuración de nginx pasa a versionarse en `tools/release/vps/`; aplicarla en el VPS es un despliegue (requiere autorización).
- Con dos slots, `RotatedRefreshTokens` (memoria) no detecta la reutilización de un token rotado en el otro slot; aceptado mientras la convivencia dure minutos. Bloquea el escalado horizontal real (fase 2).
