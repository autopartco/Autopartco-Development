# PLAN — Conectar Autopartco con los ERP de los almacenes

Versión: **v6.3.0**. Índice general: `docs/architecture/PLAN-MAESTRO-v3-v7.md`.

**Revisión 2026-12-07** (prevalece sobre el resto del texto):
- Desde v6.0 el portal **es** un ERP (`docs/architecture/PLAN-portal-erp.md`). Este plan sirve a dos casos: (1) almacenes que conservan su ERP (Siigo, Alegra, World Office…) y venden en el marketplace, y (2) **migrar** desde ese ERP a Autopartco.
- El importador de archivos y el motor `CatalogSyncEngine` están en v3.2; aquí se reutilizan. `sync_runs` y `sync_errors` se crean allí.
- Credenciales de ERP con `SecretBox` (propósito `erp`) de v3.0, no con `INTEGRATIONS_MASTER_KEY`; webhooks salientes sobre el outbox de v3.0; jobs con ShedLock.
- ADR: `docs/adr/0006-integraciones-erp.md` (la 0005 es transportadoras).
- Capacidades según el plan de monetización: `ERP_SYNC`, `API_ACCESS` y `WEBHOOKS` en Pro (resuelve P2); `CSV_IMPORT`, `ERP_IMPORT` e `INTEGRATIONS` se retiran.
- Nuevo hueco cubierto: **migración asistida** (T15): importar terceros, saldos de cartera y existencias iniciales con costo desde el ERP anterior al ERP de Autopartco.

## Objetivo y alcance
Que un almacén o vendedor publique y mantenga su inventario en Autopartco **sin volver a digitarlo**, use el ERP que use. Sus pedidos deben volver a su ERP.

**Estrategia recomendada: hub de integración con tres vías de entrada sobre un mismo motor de sincronización.**

| Vía | Para quién | Cómo |
|---|---|---|
| A. Conectores nativos (Autopartco consulta el ERP) | ERP en la nube con API: **Siigo Nube**, **Alegra**; después, según demanda: Loggro, Odoo, SAP Business One (Service Layer) | El almacén pega sus credenciales en un asistente y Autopartco sincroniza solo. Es lo más fácil para él: cero desarrollo. |
| B. API pública segura de Autopartco (el ERP envía) | ERP a medida, integradores, cadenas grandes, desarrolladores del ERP | API REST `/api/partner/v1` con API keys por almacén y webhooks firmados. |
| C. Archivos y agente local | ERP de escritorio sin API: World Office, Helisa, Visual TNS, SAG, ContaPyme, Siesa (on‑premise), o cualquier Excel | Fase 1: **importador flexible** (CSV, TXT o Excel con cualquier estructura, mapeo asistido y perfiles guardados; ver «Importador flexible»), que reemplaza el CSV de formato fijo. Fase 3: **Agente Autopartco** en Windows que sube el export programado del ERP con el perfil guardado. |

**Entra:** productos, existencias y precios por sede (ERP → Autopartco); pedidos y su estado (Autopartco → ERP); emparejamiento de productos; registro de cada sincronización; seguridad y límites de uso; asistente en el portal.
**No entra:** contabilidad, nómina ni cartera; factura electrónica directa ante la DIAN (se emite **a través** del ERP, ver T12); integraciones fuera de Colombia.

## Componentes y responsabilidades (backend, `storesuite.integrations`)
- `keys`: emitir, rotar y revocar API keys; filtro de autenticación `ApiKeyAuthFilter`; scopes; límite de uso por key.
- `partnerapi`: controladores `/api/partner/v1/**` (solo DTO; delegan en los casos de uso de inventario, catálogo y pedidos ya existentes).
- `sync`: motor común `SyncEngine`: ejecuciones, idempotencia, conciliación de stock, autoridad por campo y log.
- `connectors`: puerto `ErpConnector` y adaptadores `SiigoConnector` y `AlegraConnector`.
- `webhooks`: outbox de eventos y un despachador con reintentos y firma HMAC.
- `credentials`: cifrado AES‑256‑GCM de las credenciales de ERP; la clave maestra va en `.env` (`INTEGRATIONS_MASTER_KEY`).
- Reutiliza el ledger de inventario (fuente `ERP`/`API`, `IMPORT_JOB` = id de la ejecución), `StoreAccess`/permisos, `PlanService.requireCapability` y la auditoría.

## Contratos

### Datos (se aplican en Supabase `autopartco-dev`; en el repo no se escribe SQL)
- `integration_api_keys(id, store_id, name, prefix, key_hash, scopes text[], branch_ids uuid[] null, ip_allowlist cidr[] null, last_used_at, expires_at, revoked_at, created_by, created_at)`: el hash es SHA‑256 de la key completa; el `prefix` es visible (`apc_live_xxxx`).
- `integration_connections(id, store_id, provider, status, credentials_enc bytea, settings jsonb, last_sync_at, last_error, created_at)`: un único `(store_id, provider)`; `provider` ∈ `SIIGO|ALEGRA|API|AGENT|CSV`.
- `integration_branch_map(connection_id, branch_id, external_warehouse_id)`.
- `integration_external_refs(store_id, provider, entity, local_id, external_id, last_hash)`: únicos `(store_id, provider, entity, external_id)` y `(…, local_id)`; `entity` ∈ `PRODUCT|ORDER|CUSTOMER`.
- `integration_sync_runs(id, connection_id, kind, trigger, status, started_at, finished_at, stats jsonb)` + `integration_sync_errors(run_id, external_id, code, message)`.
- `webhook_endpoints(id, store_id, url, secret_enc, events text[], active)` + `webhook_deliveries(id, endpoint_id, event_id, event_type, payload jsonb, attempt, next_attempt_at, status, response_code)`.
- `idempotency_keys(store_id, key, request_hash, response jsonb, created_at)`: TTL de 24 h.

### API pública v1 (`Authorization: Bearer apc_live_…`)
| Método y ruta | Scope | Descripción |
|---|---|---|
| `PUT /api/partner/v1/inventory` | `inventory:write` | Lote de hasta 1.000 ítems `{sku, referencia?, sede_externa\|branch_id, stock, precio?, stock_minimo?, observado_en}`. Exige `Idempotency-Key`. Responde `207` con resultado por ítem. |
| `GET /api/partner/v1/inventory?branch_id&updated_since&cursor` | `inventory:read` | Existencias actuales. |
| `PUT /api/partner/v1/products` | `products:write` | Crea o actualiza productos por `sku` (nombre, referencia, marca, categoría, atributos). Los productos nuevos quedan en **borrador** hasta que el almacén los revise. |
| `GET /api/partner/v1/orders?status&updated_since&cursor` | `orders:read` | Pedidos del almacén, solo con los datos personales mínimos para despachar. |
| `POST /api/partner/v1/orders/{id}/ack` | `orders:write` | El ERP confirma que recibió el pedido; guarda `external_id`. |
| `POST /api/partner/v1/orders/{id}/status` | `orders:write` | Despachado, entregado o cancelado (con las reglas de transición existentes). |
| `GET /api/partner/v1/sync-runs/{id}` | cualquiera | Estado de un lote. |

Errores con el formato actual de `shared/error`. Paginación por cursor opaco. Versionado en la ruta. Se publica OpenAPI en `/api/partner/v1/openapi.json`.

### Webhooks salientes
Eventos: `order.created`, `order.paid`, `order.cancelled`, `inventory.low_stock`, `sync.failed`.
Cabeceras: `Autopartco-Event`, `Autopartco-Delivery`, `Autopartco-Signature: t=<epoch>,v1=<hex HMAC-SHA256(secret, t + "." + body)>`.
Reintentos con backoff exponencial durante 24 h; después el endpoint se desactiva y se avisa al almacén.

### Puerto de conectores
```java
public interface ErpConnector {
    ErpProvider provider();
    ConnectionCheck verify(ErpCredentials c);                       // prueba credenciales, lista bodegas
    List<ExternalWarehouse> warehouses(ErpCredentials c);
    Page<ExternalProduct> products(ErpCredentials c, Instant since, String cursor);
    List<ExternalStock> stock(ErpCredentials c, Collection<String> externalIds, String warehouseId);
    Optional<String> pushOrder(ErpCredentials c, OrderSnapshot o);   // pedido o remisión en el ERP; vacío si no aplica
}
```

### Capacidades (ya declaradas en `PlanService`)
`CSV_IMPORT` → vía C (archivo) · `ERP_IMPORT` → importación a demanda · `ERP_SYNC` → sincronización programada y envío de pedidos · `API_ACCESS` y `WEBHOOKS` → vía B. Se validan siempre en el servidor.

## Decisiones clave
1. **Las tres vías comparten un mismo motor.** La API pública, los conectores y el agente terminan en `SyncEngine`, así la conciliación y el log se escriben una sola vez. Se descartó un iPaaS de terceros (Make, Zapier, unified APIs) como base: cobra por operación, no cubre World Office ni Helisa y saca datos de pedidos hacia un tercero (Ley 1581).
2. **Autoridad por campo.** El ERP manda en stock, precio y SKU; Autopartco manda en fotos, compatibilidades vehiculares, descripción comercial y estado de publicación. Así una sincronización no borra el trabajo del almacén en el marketplace.
3. **Stock como foto absoluta con marca de tiempo.** Disponible = `stock_ERP − reservas de Autopartco aún no reflejadas en el ERP − colchón de seguridad configurable`. Se ignoran las fotos con `observado_en` más viejo que el último aplicado. Así se evitan sobreventas sin depender de deltas.
4. **Sincronización por consulta (cada 15 min con `ERP_SYNC`, o a demanda), no por webhooks del ERP.** Los webhooks de Siigo y Alegra no están confirmados para inventario. Si existen, se suman como disparador sin cambiar el motor.
5. **API keys propias, no OAuth, en la v1.** Es más simple para almacenes y para el ERP a medida típico. OAuth 2 `client_credentials` para integradores multi‑almacén queda para una v2. Las keys se guardan como hash, se muestran una sola vez, tienen scopes y sede opcional, y su uso se audita.
6. **Límite de uso en memoria (Caffeine + bucket por key).** Hay una sola instancia y Redis está apagado. Se usa un token bucket de 120 req/min y 10 lotes concurrentes por almacén.
7. **Escrituras en lote.** Por la latencia hacia la BD (~70 ms por viaje), cada lote se resuelve con un SELECT por SKU en bloque y un batch update. Nunca se hace una consulta por ítem.
8. **Primer conector: Siigo, segundo: Alegra (confirmado por el usuario).** Siigo tiene la mayor base de pymes en Colombia; Alegra tiene la API más simple (Basic con correo + token) y sirve como segundo caso para validar el puerto.
10. **El importador de archivos se rehace como importador flexible.** El CSV actual exige una cabecera fija (`sucursal;sku;stock…`) y un separador `;`, y cada ERP exporta distinto: otros nombres de columna, filas de título, una columna por bodega, precios con IVA, Excel en vez de CSV. Se descartó mantener una plantilla única que el almacén deba rellenar a mano, porque es justo la fricción que se quiere quitar.
9. **ERP de escritorio: primero CSV y API, el agente al final.** El agente exige firmar y distribuir un ejecutable para Windows y darle soporte. Solo se hace si la demanda de World Office, Helisa o TNS lo justifica.

## Importador flexible

Se separó a `docs/architecture/PLAN-importador-flexible.md` (v3.2), ampliado a productos completos, listas de precios y compatibilidades. El motor común es `CatalogSyncEngine` de ese plan: donde este texto dice `SyncEngine`, léase `CatalogSyncEngine`.

## Tareas (secuencia database → backend → frontend → qa-seguridad)

### T1: ADR de integraciones · Opus · `arquitecto`
Archivos: `docs/adr/0006-integraciones-erp.md`. Contexto: este plan (decisiones 1–9 y contratos). Aceptación: el ADR fija la autoridad por campo, la fórmula de stock, el formato de key y firma y el puerto `ErpConnector`, con las alternativas descartadas.

### T2: Esquema · Sonnet · `database`
Aplicar en Supabase `autopartco-dev` las tablas de «Contratos › Datos», con FK a `stores` y `branches`, índices por `(store_id, …)` y `updated_at`, y RLS cerrado (solo el backend accede). Aceptación: `list_tables` muestra las tablas, los únicos y las FK; `get_advisors` sin alertas nuevas de seguridad. Requiere autorización del usuario para ejecutar.

### T3: API keys, filtro y límite de uso · Sonnet (revisión Opus en T13) · `backend`
Archivos: `storesuite/integrations/keys/**`, la configuración de Spring Security para la cadena `/api/partner/**` (stateless, sin cookies ni CSRF) y sus tests. Contexto: el formato es `apc_live_` + 32 bytes aleatorios en base62; se guarda el SHA‑256 y se compara en tiempo constante; scopes y `branch_ids`; IP allowlist opcional; `last_used_at` asíncrono; auditoría de emisión, rotación y revocación; endpoints del portal `POST/GET/DELETE /api/stores/{id}/integrations/keys` (permiso de administrador del almacén + `API_ACCESS`). Aceptación: tests de key válida, revocada, vencida, con scope insuficiente, con sede ajena (403), por encima del límite (429 con `Retry-After`) y que la key no aparezca en logs ni en las respuestas `GET`.

### T4: Motor de sincronización y API de inventario/productos · Sonnet · `backend`
Archivos: `storesuite/integrations/sync/**`, `storesuite/integrations/partnerapi/**` y sus tests. Contexto: `SyncEngine.applyStockSnapshot(storeId, source, items)` y `upsertProducts(...)`; reutiliza el ledger de `core/inventory` con la fuente `API`/`ERP`; idempotencia por `Idempotency-Key`, con hash del cuerpo (misma key y otro cuerpo → 409); fórmula de stock de la decisión 3; lotes ≤ 1.000; respuesta 207 por ítem; `sync_runs` y `sync_errors`. Aceptación: tests de reintento idempotente, foto vieja ignorada, reserva pendiente descontada, SKU desconocido reportado sin abortar el lote y producto nuevo creado en borrador; un lote de 1.000 ítems hace ≤ 5 consultas a la BD (se mide en el test).

### T5: API de pedidos y webhooks · Sonnet · `backend`
Archivos: `storesuite/integrations/partnerapi/Orders*`, `storesuite/integrations/webhooks/**` y sus tests. Contexto: outbox escrita en la misma transacción que el evento de pedido; despachador `@Scheduled` con backoff; firma HMAC de «Webhooks salientes»; las URL deben ser HTTPS y se rechazan las que resuelven a IP privada, loopback o link‑local (anti‑SSRF, se valida de nuevo al enviar); timeout de 5 s; payload sin documento ni teléfono completo del comprador si el scope no lo requiere. Aceptación: tests de firma verificable, reintento y desactivación, URL privada rechazada y transición de estado inválida → 409.

### T6: Credenciales cifradas y puerto `ErpConnector` · Sonnet · `backend`
Archivos: `storesuite/integrations/credentials/**`, `storesuite/integrations/connectors/ErpConnector.java`, `ConnectorRegistry`, el job programado `ErpSyncJob` y el portal `POST /api/stores/{id}/integrations/connections` (verificar, guardar, mapear bodegas, `dry-run`, activar, pausar) y `GET …/runs`. Contexto: AES‑256‑GCM con IV aleatorio y AAD = `store_id`; las credenciales nunca se devuelven ni se registran en logs. Aceptación: tests de cifrado y descifrado, AAD de otro almacén → falla, `dry-run` sin escrituras y capacidad `ERP_IMPORT`/`ERP_SYNC` exigida.

### T7: `SiigoConnector` · Sonnet · `backend`
Archivos: `storesuite/integrations/connectors/siigo/**` y tests con WireMock. Contexto: `POST /auth` con usuario y access key → token de ~24 h, que se cachea por conexión; cabecera `Partner-Id: Autopartco`; productos y existencias por bodega; manejo de 401 (re‑auth una vez) y 429 (backoff). **Antes de codificar, confirmar los endpoints y límites en la documentación oficial de Siigo** (pendiente P1). Aceptación: tests contra stubs de autenticación, paginación, bodega inexistente, 429 y credencial inválida → conexión `ERROR` con mensaje legible.

### T8: `AlegraConnector` · Sonnet · `backend`
Archivos: `storesuite/integrations/connectors/alegra/**` y tests con WireMock. Contexto: Basic con correo + token; ítems con inventario por bodega; el mismo contrato que T7. Aceptación: los mismos casos que T7.

### T9: Envío de pedidos al ERP · Sonnet · `backend`
Archivos: `pushOrder` en T7 y T8, y un listener del evento de pedido pagado. Contexto: crea un pedido o remisión en el ERP y guarda la referencia externa; si falla, reintenta vía outbox y no bloquea el pedido. Aceptación: tests de pedido pagado → `external_ref` creada, ERP caído → reintento y sin duplicados al reintentar.

### T10: Contrato para frontend · Sonnet · `arquitecto`
Archivos: `docs/architecture/2026-12-xx-integraciones-contrato-frontend.md`. Contexto: endpoints del portal de T3, T5 y T6 con ejemplos JSON, estados de conexión y códigos de error (el frontend se trabaja desde otra cuenta). Aceptación: cada endpoint del portal aparece con su request, su response y sus errores, y coincide con los DTO.

### T11: Portal «Integraciones» · Sonnet · `frontend` (otra cuenta)
Archivos: `frontend/src/features/portal/integrations/**`. Contexto: T10 + `docs/design/AUTOPARTCO_DESIGN_SYSTEM.md`. El asistente tiene 4 pasos: elegir ERP → credenciales → mapear sedes con bodegas → vista previa (`dry-run`: cuántos productos coinciden, cuántos son nuevos, errores) → activar. También: pantalla de API keys (la key se muestra una vez, con botón de copiar), webhooks (URL, eventos, enviar prueba) e historial de sincronizaciones con errores descargables. Las opciones que el plan no incluye se muestran bloqueadas con su plan. Aceptación: criterios §17 y §20.15 del sistema de diseño; flujo completo contra el backend local.

### T12: Guía para integradores y OpenAPI · Haiku u OpenCode · `redactor`
Archivos: `docs/integraciones/api-publica-v1.md`, `docs/integraciones/guia-siigo.md`, `docs/integraciones/guia-alegra.md`, `docs/integraciones/guia-importar-archivo.md` (cómo sacar el export en cada ERP de escritorio y subirlo). Contexto: contratos de este plan y OpenAPI generado. Aceptación: cada guía lleva al almacén de cero a la primera sincronización, con capturas o pasos numerados y ejemplos de verificación de firma en Java, Node y PHP.

### T13: QA y seguridad · Opus · `qa-seguridad`
Solo sobre el diff de T3–T9 y T15. Revisar: IDOR entre almacenes (key del almacén A sobre una sede o pedido de B), scope y capacidad validados en el servidor, comparación en tiempo constante, SSRF en webhooks, credenciales y keys fuera de logs y respuestas, idempotencia ante carreras, límites de tamaño (cuerpo ≤ 2 MB) y datos personales mínimos en pedidos (Ley 1581). Aceptación: informe sin hallazgos altos; tests ejecutados con `-Dtest=<Clase>`.

### T14 (fase 3, tras validar demanda): Agente Autopartco para ERP de escritorio · Opus diseña, Sonnet implementa
Servicio de Windows que vigila una carpeta donde el ERP deja su export programado y lo sube al importador flexible con el perfil guardado del almacén, usando su API key (guardada con DPAPI). No necesita mapeo propio. Requiere decidir su repositorio, la firma de código y la distribución (pendiente P3).

## Fases
- **Fase 1 (base, ~4–5 semanas):** T1–T5, T10, T11 (keys, webhooks) y T12 (API pública); el importador ya existe desde v3.2. Cualquier ERP puede integrarse ya mediante API o con su export tal como sale.
- **Fase 2:** T6–T9 y T12 (guías Siigo y Alegra). Conexión en clics para los ERP en la nube.
- **Fase 3:** T14 y nuevos conectores (Loggro, Odoo, SAP B1) según la demanda real.
- T13 al cierre de cada fase.

## Riesgos y puntos a verificar
- La documentación oficial de Siigo y Alegra (endpoints de inventario por bodega, límites, webhooks) no está confirmada públicamente. Se valida antes de T7 y T8, y quizá haga falta registrarse como partner de Siigo.
- Sobreventa si el ERP tarda en reflejar ventas: el colchón de seguridad por almacén y las reservas descontadas la mitigan. Hay que medirlo en un piloto.
- SKU inconsistentes entre el ERP y Autopartco: la vista previa con emparejamiento por SKU y luego por referencia, y la resolución manual de pendientes, lo atienden.
- Carga en la BD por la latencia Boston↔Oregón: lotes y sincronización escalonada por almacén (sin todos a la vez).
- Datos personales en pedidos: el almacén actúa como encargado; hay que actualizar los términos y la política de datos antes de exponer `orders:read`.

## Decisiones abiertas para el usuario
- ~~P1~~: Siigo primero y Alegra segundo (confirmado).
- ~~P5~~: los fixtures de I2 se arman con **formatos supuestos** (confirmado). Las plantillas de World Office, Helisa y TNS se marcan como `verified=false` en `import_profiles.options`. La interfaz no lo muestra, pero el mapeo siempre pasa por la confirmación del usuario. Cada vez que un almacén guarde un perfil a partir de una de esas plantillas, la huella y los ajustes quedan registrados para corregirla. Se revisan tras los primeros 5 imports reales de cada ERP.
- **P2.** ¿En qué plan va la API pública: solo Empresarial (como dice el plan comercial) o también Pro con un límite menor?
- **P3.** ¿Se contempla el agente de escritorio (fase 3) o se cubren los ERP de escritorio solo con CSV y API?
- **P4.** ¿Se busca un almacén piloto con Siigo y otro con un ERP de escritorio para validar la fase 1?

### T15: Migración asistida desde otro ERP · Sonnet · `backend` → `frontend`
Plantillas del importador (v3.2) para terceros, saldos iniciales de cartera y cuentas por pagar, y existencias con costo; corte en una fecha; informe de cuadre (sumas del archivo = sumas cargadas). Aceptación: migración de un archivo sintético de World Office cuadra al peso.
