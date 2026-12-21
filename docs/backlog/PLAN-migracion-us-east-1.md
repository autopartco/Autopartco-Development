# PLAN — Migrar Supabase de us-west-2 a us-east-1

> **Estado (2026-12-21): corte hecho.** Destino: proyecto `Production` (`jtzysdjircncvodgqaht`, us-east-1, en otra
> organización), pooler `aws-2-us-east-1.pooler.supabase.com`. Scripts: `tools/migration/copy-database.sh` (T2, T4 y
> paso 2 de T5) y `tools/migration/copy-storage.py` (T3). Verificado: 190 tablas, índices, políticas, funciones,
> triggers, RLS, secuencias y permisos iguales; Storage 10 506 objetos iguales; el backend usa el destino (10 conexiones
> JDBC). Tiempo de servidor: `/vehicles/makes` 0,23 → 0,13 s; búsqueda 0,57 → 0,23 s; `home` en caché 0,12 s (igual).
> Pendiente: recorrido autenticado de T6 (login, subidas, checkout y webhook de Wompi), `.env` local, pausar el
> origen y, a los 7 días, decidir si se borra.

## Objetivo y alcance
Colocar la BD junto al backend (VPS Hostinger, Boston) para pasar de ~70 ms a ~10 ms por viaje a BD.

- Entra: proyecto Supabase nuevo en **us-east-1**, copia de los esquemas de la app, copia de Storage, reescritura de URLs absolutas, cambio de variables (VPS y `.env` raíz), verificación y vuelta atrás.
- No entra: cambios de código, de esquema ni de frontend (el frontend no usa Supabase directamente), Redis, ni mover el VPS.

## Inventario actual (2026-11-15)
| Elemento | Valor |
|---|---|
| Proyecto origen | `autopartco-dev` (`hwojkaguqmegvdxlcysd`), PG 17, us-west-2 |
| BD | 379 MB. Esquemas de app: `public`, `tracking`, `analytics`, `ml`, `privacy`, `autopartco_quality`, `supabase_migrations` |
| Extensiones | `uuid-ossp`, `pgcrypto`, `pg_trgm`, `unaccent`, `pg_stat_statements` (sin pg_cron) |
| Storage | `products-images` (público, 10 027 obj, 470 MB) y `bussniess` (privado, 456 obj, 11 MB) |
| Supabase Auth | sin uso (0 usuarios); el JWT lo firma el backend |
| URLs absolutas en datos | `store_services.image_url`: 236 filas con el host `hwojkaguqmegvdxlcysd.supabase.co` |
| Variables | `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USERNAME`, `DB_PASSWORD`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_JWKS_URL`, `SUPABASE_BUCKET_*`, en `/opt/autopartco/backend.env` (VPS) y `.env` raíz |

## Decisiones
- **Volcado y restauración con una ventana sin servicio de ~30 min**, no replicación lógica: con 379 MB y una demo, la ventana es aceptable y el proceso es más simple y verificable.
- **Mismo pooler en modo sesión (`:5432`)**: Hikari mantiene sus conexiones; el modo transacción (`:6543`) obligaría a desactivar los prepared statements.
- **El origen se conserva en pausa 7 días** como respaldo; no se borra.
- **Storage se copia por API** (descargar y subir) conservando las rutas; las rutas relativas guardadas en BD siguen siendo válidas.

## Tareas

### T1 — Crear el proyecto destino (usuario)
- Modelo: — · Agente: usuario (servicio de pago).
- Crear en la misma organización un proyecto **us-east-1**, PG 17, con el mismo plan que el actual y una contraseña de BD nueva. Compartir solo el *ref* del proyecto.
- Aceptación: `list_projects` muestra el proyecto en `us-east-1` con estado `ACTIVE_HEALTHY`.

### T2 — Ensayo de volcado y restauración (sin cortar el servicio)
- Modelo: Sonnet · Agente: `database` (comandos contra BD: requiere autorización).
- Contexto: con `pg_dump` 17 contra la **conexión directa** del origen:
  1. En el destino, crear las extensiones del inventario.
  2. `pg_dump -Fc --no-owner --no-privileges -n public -n tracking -n analytics -n ml -n privacy -n autopartco_quality -n supabase_migrations` y luego `pg_restore --no-owner -j 4` en el destino.
  3. Volver a aplicar los GRANT/RLS que tengan esos esquemas (comparar `pg_policies` y `information_schema.role_table_grants`).
- Archivos: ninguno del repositorio (los volcados van en una carpeta temporal fuera del repo).
- Aceptación: por cada tabla de esos esquemas, `count(*)` igual en origen y destino; mismas filas en `pg_indexes`, `pg_policies`, `pg_proc` y `pg_trigger` (por esquema); `ANALYZE` ejecutado.

### T3 — Script de copia de Storage
- Modelo: Haiku (u OpenCode) · Agente: sesión principal (`tools/` no tiene agente).
- Archivo: `tools/migration/copy-storage.py` (sin secretos; lee `SRC_URL`, `SRC_KEY`, `DST_URL`, `DST_KEY` del entorno).
- Contrato: crea los buckets con la misma configuración (`public`, `file_size_limit`, `allowed_mime_types`); lista los objetos de forma recursiva; copia los que falten o tengan otro tamaño (se puede repetir: segunda pasada = solo el delta); conserva el `content-type`; usa 8 hilos y reintentos.
- Aceptación: al terminar, número de objetos y suma de tamaños iguales por bucket en origen y destino; una segunda ejecución no copia nada.

### T4 — Reescribir las URLs absolutas
- Modelo: Haiku · Agente: `database`.
- SQL en el destino: `update store_services set image_url = replace(image_url, 'hwojkaguqmegvdxlcysd.supabase.co', '<NUEVO_REF>.supabase.co') where image_url like '%hwojkaguqmegvdxlcysd%';`. Antes, buscar el ref viejo en las demás columnas de texto o jsonb de los esquemas de la app.
- Aceptación: 0 filas con `hwojkaguqmegvdxlcysd` en el destino.

### T5 — Corte (ventana sin servicio)
- Modelo: Sonnet · Agente: sesión principal (es un despliegue: requiere autorización).
- Pasos:
  1. Detener `autopartco-backend` en el VPS.
  2. Repetir T2 sobre el destino vaciado (`pg_restore --clean`), T3 (solo el delta) y T4.
  3. Editar `/opt/autopartco/backend.env`: `DB_HOST=aws-0-us-east-1.pooler.supabase.com` (o el host que muestre el panel), `DB_USERNAME=postgres.<NUEVO_REF>`, `DB_PASSWORD`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `SUPABASE_PUBLISHABLE_KEY` y `SUPABASE_JWKS_URL`.
  4. Arrancar con `/opt/autopartco/run.sh`.
  5. Actualizar las mismas variables en el `.env` raíz local.
  6. Pausar el proyecto origen.
- Aceptación: `/actuator/health` responde UP; los logs no muestran errores de conexión; `pg_stat_activity` del destino muestra 10 conexiones de `PostgreSQL JDBC Driver`.

### T6 — Verificación
- Modelo: Sonnet · Agente: `qa-seguridad`.
- Recorrido: inicio, búsqueda, ficha con imágenes, login y refresh de comprador y de almacén, subida de imagen de producto, documento de vendedor (bucket privado), checkout con Wompi sandbox y su webhook, y panel de almacén.
- Latencia: medir con `curl` 3 veces cada endpoint (descontando el TLS).
- Aceptación: todo el recorrido funciona; `/marketplace/vehicles/makes` < 150 ms; `/marketplace/home` en caché < 500 ms; `/marketplace/search?q=pastillas` < 800 ms (antes: 0,4 s / 1,2 s / 1,6 s).

### T7 — Referencias y limpieza
- Modelo: Haiku · Agente: `redactor`/OpenCode (docs) y sesión principal (memoria).
- Reemplazar el ref viejo en `docs/architecture/{2026-11-08-perfil-almacen-plan,HANDOVER-inventario,Inteligencia-comercial-fases-2-3,Inventario-feature}.md` y actualizar la memoria (`supabase-schema-source-of-truth`, `infra-latency-boston-oregon`).
- A los 7 días, si no hubo incidentes: el usuario decide si borra el proyecto origen.
- Aceptación: `grep -r hwojkaguqmegvdxlcysd` (sin contar `graphify-out/`) no encuentra nada.

## Vuelta atrás
Restaurar las variables anteriores en `backend.env`, reactivar el origen y reiniciar el contenedor. Las escrituras hechas en el destino después del corte se perderían: mantener el corte y la verificación en la misma ventana.

## Riesgos y puntos a verificar
- El VPS debe resolver y alcanzar el pooler de us-east-1 (probar con `psql` desde el VPS antes de T5).
- Las llaves nuevas de Supabase (secret/publishable) y el JWKS cambian: revisar todo uso de `SUPABASE_JWKS_URL`.
- Objetos y metadatos de Storage: confirmar que las URLs firmadas del bucket privado se generan con el host nuevo.
- Las secuencias se restauran con su valor (`pg_dump` las incluye); verificar `last_value` en 2–3 tablas.
- Costo: dos proyectos activos hasta pausar el origen.
