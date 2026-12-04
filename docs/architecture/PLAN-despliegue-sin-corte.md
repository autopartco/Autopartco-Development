# PLAN — Despliegue del backend sin corte (blue/green en el VPS)

## Objetivo y alcance

Publicar versiones del backend sin que la API deje de responder. Hoy `tools/release/deploy-vps.sh` compila la imagen en el VPS y reinicia el único contenedor (`run.sh`): mientras arranca la JVM, nginx devuelve 502. Se vio en `v2.14.0` y `v2.14.1`.

- **Entra:** dos ranuras de contenedor (blue/green), cambio gradual de tráfico en nginx, apagado ordenado, imagen construida en GitHub Actions, bloqueo de tareas programadas entre instancias, reversión automática.
- **No entra:** varios VPS, orquestadores (Kubernetes, Swarm), Redis (sigue desactivado), migración de región, cambios en el frontend.

## Diseño

```
             nginx (api.autopartco.co)
                   │  upstream autopartco_api  ← include /etc/nginx/autopartco/upstream.conf
        ┌──────────┴──────────┐
  blue 127.0.0.1:8081   green 127.0.0.1:8082
  (activa)              (nueva versión)
```

Secuencia de `deploy-vps.sh` (nueva versión):

1. **Imagen:** GitHub Actions construye `autopartco-backend:<sha>` y la envía con `docker save | gzip | ssh docker load`. El VPS ya no compila.
2. **Arranque:** levanta la ranura inactiva con la imagen nueva, con `--memory` limitado y el mismo `backend.env`.
3. **Lista:** espera a que `GET /actuator/health/readiness` dé `UP` en el puerto nuevo (máx. 180 s) y hace pruebas de humo (`/actuator/health` y `GET /api/v1/marketplace/vehicles/makes` con 200).
4. **Gradual:** escribe un upstream con las dos ranuras (`nueva weight=3`, `vieja weight=1`), `nginx -t && nginx -s reload`, y observa 60 s. Si la nueva acumula errores (`max_fails=3 fail_timeout=10s`) o la prueba de humo falla, vuelve atrás.
5. **Cambio total:** upstream solo con la nueva y `nginx -s reload`. El reload de nginx no corta conexiones abiertas.
6. **Drenaje:** `docker stop -t 40` a la vieja. Spring termina las peticiones en curso (apagado ordenado) y se detiene.
7. **Registro:** guarda la ranura activa en `/opt/autopartco/active-slot` y conserva la imagen anterior como `:prev` para revertir.

**Reversión:** si falla cualquier paso del 3 al 5, se restaura el upstream anterior, se detiene la ranura nueva y la vieja nunca dejó de servir. `deploy-vps.sh rollback` levanta `:prev` en la ranura inactiva y repite la secuencia.

## Contratos

**Backend (`application-prod.yaml`):**
```yaml
server:
  shutdown: graceful
spring:
  lifecycle:
    timeout-per-shutdown-phase: 30s
management:
  endpoint:
    health:
      probes:
        enabled: true      # /actuator/health/liveness y /readiness
  endpoints:
    web:
      exposure:
        include: health
```

**nginx:** `/etc/nginx/autopartco/upstream.conf`, el único archivo que reescribe el script:
```nginx
upstream autopartco_api {
    server 127.0.0.1:8081 max_fails=3 fail_timeout=10s;   # ranura activa
    keepalive 32;
}
```
El `server {}` de `api.autopartco.co` usa `proxy_pass http://autopartco_api;` y `proxy_next_upstream error timeout http_502 http_503;`, para que una petición que cae en una instancia que se apaga se reintente en la otra (solo métodos idempotentes; nginx no reintenta POST por defecto).

**VPS:**
- `/opt/autopartco/slot.sh <blue|green> <imagen>` levanta `autopartco-backend-<ranura>` en el puerto `8081|8082` con `--restart unless-stopped`, las variables de `backend.env` cargadas como en `run.sh` (`set -a` + `-e NOMBRE`, por los valores multilínea) y `--memory ${SLOT_MEMORY:-1200m}`. Pasa `-e JAVA_OPTS="-XX:MaxRAMPercentage=70 -XX:+ExitOnOutOfMemoryError"` para que la JVM respete el límite.
- `/opt/autopartco/active-slot` guarda `blue` o `green`.

**Tareas programadas (ShedLock):** cada `@Scheduled` lleva `@SchedulerLock(name = "<Clase>.<método>", lockAtMostFor = "...", lockAtLeastFor = "PT30S")`. El proveedor JDBC usa la tabla `shedlock`:
```sql
create table shedlock (
  name varchar(64) primary key,
  lock_until timestamptz not null,
  locked_at timestamptz not null,
  locked_by varchar(255) not null
);
```

**Workflow `deploy-backend.yml`:** compila la imagen en el runner con `docker build backend` y la pasa al script, que deja de compilar en el VPS.

## Decisiones

- **Blue/green con pesos en nginx** en vez de reiniciar en el sitio: la instancia vieja sirve hasta que la nueva está lista. Descartados Docker Swarm y Kubernetes, porque añaden un orquestador para un solo nodo, y `docker compose --scale`, porque no controla el cambio de tráfico.
- **Imagen construida en CI:** compilar Maven en un KVM 1 mientras sirve tráfico satura la CPU y alarga el despliegue. Se usa `docker save | ssh` y no un registro (GHCR), para no añadir credenciales ni un servicio externo.
- **ShedLock:** durante el solapamiento corren dos instancias. Sin bloqueo, un cron que coincida con el despliegue se ejecuta dos veces: recordatorios de reserva y de reseña duplicados, o conciliaciones de pago dobles. Descartado apagar el planificador en la instancia nueva hasta el cambio, porque es frágil y deja una ventana sin crons.
- **Límite de memoria por contenedor:** sin `--memory`, cada JVM toma el 75 % de la RAM del host. Con dos a la vez en un KVM 1 el sistema puede matar procesos por falta de memoria.
- **Migraciones compatibles hacia atrás (expandir y luego contraer):** la versión vieja y la nueva comparten base de datos durante el cambio. Ningún release puede borrar ni renombrar columnas que use la versión anterior. Se documenta como regla.

## Tareas

Secuencia: 0 → 1 → 2 → 3 → 4 → 5 → 6 → 7. Las tareas 1 y 4 pueden ir en paralelo.

### 0. Inventario del VPS
- **Modelo:** Haiku. **Agente:** sesión principal, con autorización del usuario para entrar por SSH en solo lectura.
- **Instrucción:** en el VPS (`root@$VPS_HOST`), anotar sin modificar nada: `nproc`, `free -m`, `docker ps`, `cat /opt/autopartco/run.sh`, la versión de nginx y el bloque `server` de `api.autopartco.co` (`nginx -T`, ocultando rutas de certificados y secretos). Guardar el resumen en este plan, en la sección «Inventario».
- **Aceptación:** se conocen la RAM total, cómo se lanza hoy el contenedor y la directiva `proxy_pass` actual. Si la RAM es menor de 3 GB, ajustar `SLOT_MEMORY` antes de la tarea 5.

### 1. Apagado ordenado y probes en el backend
- **Modelo:** Haiku. **Agente:** `backend`.
- **Archivos:** `backend/src/main/resources/application-prod.yaml`.
- **Instrucción:** añadir la configuración de «Contratos / Backend». No cambiar otros perfiles.
- **Aceptación:** con el perfil prod en local, `GET /actuator/health/readiness` y `/liveness` responden `{"status":"UP"}`. Tras un `SIGTERM`, una petición lenta en curso termina antes de que el proceso salga.

### 2. Tabla `shedlock` en Supabase
- **Modelo:** Haiku. **Agente:** `database`, con autorización del usuario (comando contra BD).
- **Instrucción:** crear la tabla de «Contratos / ShedLock» en el proyecto Supabase `autopartco-dev` (no se escribe en el repo, según la regla del proyecto).
- **Aceptación:** `select * from shedlock` funciona y la tabla aparece en `list_tables`.

### 3. ShedLock en las tareas programadas
- **Modelo:** Sonnet. **Agente:** `backend`. **Requiere autorización:** dependencias nuevas `net.javacrumbs.shedlock:shedlock-spring` y `shedlock-provider-jdbc-template`.
- **Archivos:** `backend/pom.xml`, `core/payments/internal/PaymentsConfig.java` (`@EnableSchedulerLock(defaultLockAtMostFor = "PT10M")` y el bean `LockProvider` con `JdbcTemplateLockProvider` y `usingDbTime()`), y las 15 clases con `@Scheduled`: AdCampaignJobs, AdPaymentReconciliation, ProductAssociations, SearchRetention, SubscriptionPaymentReconciler, BookingExpiryJob, BookingReminderJob, MlScoringJobs (2), NotificationService, QueryLearningJob, SearchIndexJobs (2), MarketplacePaymentJobs, ReviewReminderJob y StoreAlertJob.
- **Instrucción:** poner `@SchedulerLock` en cada método con un nombre único. `lockAtMostFor` debe ser mayor que la duración esperada del trabajo y menor que su intervalo (≤ `PT14M` en los de cada 15 min).
- **Aceptación:** `./mvnw -q compile` pasa; prueba unitaria `-Dtest=SchedulerLockConfigTest` que verifica que todos los métodos `@Scheduled` tienen `@SchedulerLock` con nombre único (por reflexión sobre el paquete `com.autopartco.backend`).

### 4. Script de despliegue blue/green
- **Modelo:** Opus (lógica crítica de despliegue). **Agente:** sesión principal.
- **Archivos:** `tools/release/deploy-vps.sh` (reescribir), `tools/release/vps/slot.sh` y `tools/release/vps/upstream.conf.tpl` (nuevos).
- **Instrucción:** implementar la secuencia de «Diseño», pasos 1 a 7, y el subcomando `rollback`. El script recibe la imagen como `IMAGE_TAR` (ruta a `.tar.gz`) o la construye en local si no la recibe. Debe ser idempotente: si una ranura quedó a medias, la limpia antes de empezar. Debe registrar cada paso, filtrar secretos en los logs y salir con código ≠ 0 tras revertir.
- **Aceptación:** `bash -n` y `shellcheck` sin errores; `DRY_RUN=1` imprime los comandos remotos sin ejecutarlos; revisión de la reversión en cada paso.

### 5. Preparar el VPS (una vez)
- **Modelo:** Sonnet. **Agente:** sesión principal, con autorización del usuario (cambia nginx y contenedores de producción).
- **Instrucción:**
  - Copiar `slot.sh` a `/opt/autopartco/`.
  - Crear `/etc/nginx/autopartco/upstream.conf` apuntando a `8081`.
  - Cambiar el `proxy_pass` de `api.autopartco.co` a `http://autopartco_api` y añadir `proxy_next_upstream`.
  - Renombrar el contenedor actual a `autopartco-backend-blue` sin reiniciarlo (`docker rename`) y escribir `blue` en `active-slot`.
  - Aplicar con `nginx -t && nginx -s reload`, con copia de seguridad del bloque `server` anterior.
- **Aceptación:** la API responde 200 durante y después del reload; `cat /opt/autopartco/active-slot` da `blue`.

### 6. Workflow con imagen construida en CI
- **Modelo:** Sonnet. **Agente:** sesión principal. **Requiere autorización:** cambio en `.github/`.
- **Archivos:** `.github/workflows/deploy-backend.yml`.
- **Instrucción:** hacer checkout de `main` para el código y de `develop` para `tools/`, ejecutar `docker build -t autopartco-backend:<sha> backend` y `docker save | gzip > image.tar.gz`, y llamar a `IMAGE_TAR=image.tar.gz bash tools/release/deploy-vps.sh`. Se mantiene `concurrency: deploy-backend`.
- **Aceptación:** `workflow_dispatch` despliega `main` actual sin errores y la ranura activa cambia de `blue` a `green`.

### 7. Prueba de despliegue sin corte
- **Modelo:** Haiku. **Agente:** `qa-seguridad`, o la sesión principal si hace falta navegador.
- **Instrucción:** durante un `workflow_dispatch` de despliegue, sondear desde fuera cada 0,5 s `GET https://api.autopartco.co/actuator/health` y `GET /api/v1/marketplace/vehicles/makes`, y registrar código y latencia. Repetir forzando un fallo (imagen con `SERVER_PORT` inválido) para comprobar la reversión.
- **Aceptación:** 0 respuestas distintas de 200 en todo el despliegue; en el fallo forzado, la ranura activa no cambia y la API sigue en 200. El informe incluye la duración total y la ventana de solapamiento.

## Inventario (tarea 0, 2026-12-04)

| Dato | Valor |
|---|---|
| CPU | 1 vCPU |
| RAM / swap | 3.910 MB / 2.047 MB; ~2,8 GB disponibles |
| Disco | 48 GB, 13 % usado |
| Docker / nginx | 29.1.3 / 1.28.3 (Ubuntu), certificados de Certbot |
| Contenedor actual | `autopartco-backend`, `127.0.0.1:8081`, sin límite de memoria (`HostConfig.Memory=0`), ~390 MB en uso |
| Arranque | `/opt/autopartco/run.sh`: carga `backend.env` con `set -a` (admite valores multilínea) y pasa cada variable con `-e NOMBRE`, no con `--env-file` |
| nginx | `/etc/nginx/sites-enabled/autopartco-api`: `proxy_pass http://127.0.0.1:8081;`, `proxy_read_timeout 60s` |

**Ajustes al plan:**
- `slot.sh` debe cargar `backend.env` igual que `run.sh` (`set -a; . backend.env` + `-e NOMBRE`), no con `--env-file`, porque `--env-file` no admite valores multilínea.
- `SLOT_MEMORY=1200m`: dos instancias ocupan ~2,4 GB como máximo y caben en los ~2,8 GB disponibles. El uso real hoy es ~390 MB.
- Con 1 vCPU, el arranque de la instancia nueva compite por CPU con la que sirve: habrá algo más de latencia durante 30–60 s, pero no errores. El paso 3 debe esperar hasta 180 s.
- La tarea 5 edita `/etc/nginx/sites-enabled/autopartco-api`. Se conserva lo que gestiona Certbot y solo se cambia el `proxy_pass`.

## Riesgos y puntos a verificar

- **RAM del KVM 1:** dos JVM a la vez. Se verifica en la tarea 0 y se ajusta `SLOT_MEMORY`; si no alcanza, el solapamiento debe ser lo más corto posible (sin la fase de pesos).
- **Migraciones:** una que no sea compatible hacia atrás rompe la instancia vieja durante el cambio. Añadir la regla «expandir y luego contraer» a `docs/architecture/` y revisarla antes de cada release con cambios de esquema.
- **Webhooks de Wompi:** son POST, y nginx no los reintenta en la otra instancia. El apagado ordenado deja terminar los que están en curso, y Wompi reintenta los fallidos.
- **Sesiones y caché:** JWT sin estado y Caffeine local; tras el cambio la caché arranca fría. Es aceptable, pero las primeras peticiones van más lentas por la latencia Boston↔Oregón.
- **Cloudflare delante de nginx:** si hay caché o reintentos en Cloudflare, comprobar que no ocultan errores en la prueba de la tarea 7.

## Estado de la tarea 5 (2026-12-04)

Hecha en el VPS:
- Respaldo del sitio en `/root/nginx-backups/autopartco-api.20261204075136`.
- `/opt/autopartco/bin/{slot.sh,upstream.sh}` instalados; `/etc/nginx/conf.d/autopartco-upstream.conf` incluye `/etc/nginx/autopartco/upstream.conf` (→ 8081).
- `location /` de `api.autopartco.co`: `proxy_pass http://autopartco_api`, `proxy_http_version 1.1`, `Connection ""`, `proxy_next_upstream error timeout http_502 http_503`, `proxy_next_upstream_tries 2`.
- Contenedor renombrado a `autopartco-backend-blue` sin reiniciar; `/opt/autopartco/active-slot` = `blue`.
- La API respondió 200 durante y después de cada recarga.

Pendiente: `/opt/autopartco/run.sh` sigue siendo el script antiguo. Con `active-slot` presente, el `deploy-vps.sh` de `develop` debe ser ya el blue/green (fusionar `feature/despliegue-sin-corte` antes del próximo release): el antiguo llamaría a `run.sh`, que intentaría levantar otro contenedor en 8081.
