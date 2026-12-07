# PLAN — Importador flexible (CSV, TXT y Excel dinámicos)

Versión: **v3.2.0**. Índice general: `PLAN-MAESTRO-v3-v7.md`. Depende de v3.0 (ShedLock, entorno local) y v3.1 (campos de la ficha). Secuencia: `database` → `backend` → `frontend` → `qa-seguridad`.
Origen: sección «Importador flexible» de `docs/backlog/PLAN-integracion-erp.md`, ampliada y separada en este plan. Ese plan ahora reutiliza el motor de aquí.

## 1. Objetivo y alcance

El almacén sube **el archivo tal como lo saca su ERP, su POS o su Excel**, confirma el mapeo una vez y el sistema crea o actualiza su catálogo completo. Es la puerta de entrada de todo almacén nuevo: debe ser gratis, rápido y a prueba de errores.

Entra:
1. Formatos: CSV, TXT y XLSX/XLS (≤ 20 MB, ≤ 50.000 filas); detección de codificación, separador, hoja, fila de cabecera y formato numérico.
2. **Cuatro tipos de importación** sobre el mismo asistente:
   - `PRODUCTS`: ficha completa de v3.1 (nombre, SKU, referencia, marca, categoría, IVA, unidad, códigos de barras, referencias cruzadas, garantía, peso y dimensiones, atributos, URL de imágenes).
   - `STOCK`: existencias, precio y costo por sede (formato largo o ancho, una columna por bodega).
   - `PRICE_LIST`: precios de una lista (taller, mayorista).
   - `COMPATIBILITY`: columna de aplicación en texto («Chevrolet Spark 1.0 2010-2015; Aveo 2008») → reglas de compatibilidad.
3. Sugerencia de mapeo: perfil guardado del almacén → plantilla por ERP (Siigo, Alegra, World Office, Helisa, Visual TNS, SAG, ContaPyme, Loggro, export de Autopartco) → diccionario de sinónimos.
4. Vista previa (`dry-run`) con coincidencias, nuevos, sin cambios, errores por fila y **duplicados probables** (mismo código de barras, SKU o marca+referencia).
5. Aplicación en segundo plano con progreso; reporte de errores descargable.
6. **Deshacer** en 24 h: borra los borradores creados y restaura precios anteriores (las existencias no se revierten: se corrigen con un nuevo import o ajuste, porque pudo haber ventas).
7. **Exportar** el catálogo con el mismo perfil (ida y vuelta).
8. Reemplaza `ImportInventoryCsv` (cabecera fija y separador `;`); el endpoint actual queda como adaptador temporal.

No entra: conectores por API a ERP (v6.3), agente de escritorio (v6.3, fase 3), mapeo con LLM (se evalúa tras medir aciertos de las reglas).

## 2. Componentes (`storesuite/catalogsync`)

| Componente | Responsabilidad |
|---|---|
| `reader`: `FileSniffer`, `CsvTabularReader`, `XlsxTabularReader` (`TabularReader` → `Iterator<List<String>>`) | Lectura en streaming y detección |
| `mapping`: `MappingSuggester`, `SynonymDictionary`, `ImportTemplates`, `RowTransformer` | Mapeo y transformaciones |
| `compat`: `FitmentTextParser` | Texto de aplicación → reglas `make/model/version/años`, con confianza |
| `engine`: **`CatalogSyncEngine`** | Escritura común: `upsertProducts`, `applyStockSnapshot`, `applyPriceList`, `applyFitment`; idempotencia, lotes, autoridad por campo, registro de ejecución. Lo reutilizan la API pública y los conectores de v6.3 |
| `ImportJobService`, `ImportController` | Flujo del asistente, estado y progreso |
| `ImportUndoService` | Deshacer en 24 h |
| `CatalogExportService` | Exportar con perfil |

## 3. Contratos

### 3.1 BD (Supabase; no se escribe SQL en el repo)

```
import_jobs(id, store_id, kind, status, file_path, file_sha256, detected jsonb, mapping jsonb, options jsonb,
            stats jsonb, sync_run_id, created_by, created_at, applied_at, undo_until, expires_at)
import_profiles(id, store_id null, kind, name, source_system, header_fingerprint, mapping jsonb, options jsonb, verified boolean)
import_job_changes(job_id, entity, entity_id, field, old_value jsonb)        -- solo lo necesario para deshacer
sync_runs(id, store_id, source, kind, trigger, status, started_at, finished_at, stats jsonb)   -- compartida con v6.3
sync_errors(run_id, row_ref, code, message)
fitment_review_queue(id, store_id, product_id, raw_text, candidates jsonb, status, resolved_by, resolved_at)
```
Bucket privado `imports` (solo backend); archivos borrados a las 72 h (Ley 1581).

### 3.2 API (permisos `PRODUCT_UPDATE` + `INVENTORY_ADJUST`)

| Método y ruta | Descripción |
|---|---|
| `POST /api/v1/store/imports` (multipart, `kind`) | `{importId, detected:{format, encoding, delimiter, sheet, headerRow, columns[], sample[][]}, suggestedMapping, matchedProfileId?, matchedTemplate?}` |
| `PUT …/imports/{id}/mapping` | `{mapping:{campo: columna \| {fixed} \| {wide:[{columna, branchId}]}}, options, saveAsProfile?:{name}}` → muestra transformada (20 filas) |
| `POST …/imports/{id}/preview` | `{matched, created, unchanged, duplicates, errors, firstErrors[≤100], fitment:{auto, review}}` |
| `POST …/imports/{id}/apply` | `202`; estado en `GET …/imports/{id}` (`status`, `progress`, `stats`, `syncRunId`, `undoUntil`) |
| `POST …/imports/{id}/undo` | `202`; 409 `UNDO_EXPIRED` |
| `GET …/imports/{id}/errors.csv` | Reporte con celdas neutralizadas (anti fórmulas) |
| `GET/DELETE /api/v1/store/import-profiles` · `GET /api/v1/import-templates` | Perfiles y plantillas |
| `GET /api/v1/store/catalog/export?profileId=&format=csv\|xlsx` | Exportación (streaming) |
| `GET/POST /api/v1/store/fitment-review[/{id}/resolve]` | Cola de compatibilidades por revisar |

```java
public interface CatalogSyncEngine {
    SyncResult upsertProducts(UUID storeId, SyncSource source, List<ProductRow> rows, UpsertMode mode);   // UPDATE_ONLY | CREATE_DRAFTS
    SyncResult applyStockSnapshot(UUID storeId, SyncSource source, List<StockRow> rows);                // foto absoluta con observedAt
    SyncResult applyPriceList(UUID storeId, UUID priceListId, List<PriceRow> rows);
    SyncResult applyFitment(UUID storeId, List<FitmentRow> rows);                                       // solo confianza alta; el resto a la cola
}
```

Reglas:
- **Emparejamiento**: código de barras → SKU → marca+referencia normalizadas. Los nuevos se crean como **borrador**.
- **Autoridad por campo**: el archivo manda en SKU, precio, costo, existencias, IVA, unidad; Autopartco manda en fotos subidas, descripción comercial editada en el portal, compatibilidades confirmadas y estado de publicación (no se sobrescriben salvo opción explícita).
- **Lotes**: lectura en bloques de 1.000 filas; un SELECT en bloque por clave y un batch update por bloque (latencia a BD). Un lote de 1.000 ≤ 5 consultas.
- **Compatibilidad en texto**: el parser usa el catálogo de vehículos (y segmentos desde v3.3); confianza alta (marca y modelo únicos, años válidos) se aplica; el resto va a `fitment_review_queue` y el producto no se publica hasta resolverla o marcar universal.
- **Imágenes por URL**: solo `https`, sin IP privada (anti SSRF), ≤ 5 MB, tipo verificado por contenido, máximo 5 por producto; descarga en segundo plano.
- **Cupos del plan**: se respeta `max_products`; lo que exceda se reporta como error `PLAN_LIMIT`, no aborta el resto.
- Un import activo por almacén; mismo `file_sha256` en < 10 min pide confirmación.

## 4. Decisiones

| Decisión | Motivo | Descartado |
|---|---|---|
| Importador gratis en todos los planes (limitado por cupo de productos) | Es el paso que más frena a los almacenes pequeños; el valor viene después de vender | Capacidad `CSV_IMPORT` solo en planes pagos |
| `CatalogSyncEngine` nace aquí | Es la primera vía de entrada; API y conectores (v6.3) lo reutilizan | Motor en el plan de ERP, construido después |
| Reglas para el mapeo | Cubren los ERP conocidos sin costo por uso | LLM en v1 |
| Deshacer limitado (borradores y precios) | Las existencias pudieron cambiar por ventas | Reversión total |
| `fastexcel-reader` para XLSX | Streaming y liviano | Apache POI completo (peso y superficie de ataque) |

## 5. Tareas

**I1 — Esquema y bucket** · Sonnet · `database` — Tablas de §3.1, bucket `imports` privado. Aceptación: `list_tables`, bucket visible, `get_advisors` sin alertas nuevas. Requiere autorización.

**I2 — Lectura y detección** · Sonnet · `backend`
Archivos: `storesuite/catalogsync/reader/**`, fixtures **sintéticos** en `backend/src/test/resources/imports/` (Siigo, Alegra, World Office, Helisa, TNS, Loggro, export de Autopartco, Excel con títulos, CSV Windows‑1252 con `,`). Dependencia `fastexcel-reader` (requiere autorización).
Aceptación: cada fixture se detecta bien; `.xlsm` → 400; zip bomb rechazado; 50.000 filas con heap ≤ 256 MB.

**I3 — Mapeo, plantillas y perfiles** · Sonnet · `backend`
Archivos: `storesuite/catalogsync/mapping/**`, endpoints de perfiles y plantillas.
Aceptación: con los fixtures, la sugerencia acierta SKU, stock, precio y sede sin intervención en ≥ 6 de 9; perfil guardado se reaplica en la segunda subida; transformaciones (precio sin IVA → con IVA según v3.1, formato ancho, duplicados, stock negativo).

**I4 — `CatalogSyncEngine`** · Opus · `backend`
Archivos: `storesuite/catalogsync/engine/**`, uso del ledger de `core/inventory` (fuente `IMPORT`).
Aceptación: `-Dtest=CatalogSyncEngineTest`: foto vieja ignorada; borradores creados; autoridad por campo respetada; idempotencia ante reintento; ≤ 5 consultas por lote de 1.000 (medido); cupo del plan reportado por fila.

**I5 — Compatibilidad en texto** · Opus · `backend`
Archivos: `storesuite/catalogsync/compat/**`, cola de revisión.
Aceptación: `-Dtest=FitmentTextParserTest` con 40 textos reales anonimizados o sintéticos: precisión ≥ 95 % en los aplicados automáticamente; ambiguos a la cola.

**I6 — Flujo asíncrono, deshacer y exportación** · Sonnet · `backend`
Archivos: `ImportJobService`, `ImportController`, `ImportUndoService`, `CatalogExportService`, adaptador de `storesuite/inventory/ImportInventoryCsv.java`.
Aceptación: `preview` no escribe; progreso cada 500 filas; deshacer borra borradores y restaura precios; exportar y volver a importar el mismo archivo da 0 cambios; las pruebas actuales de `ImportInventoryCsv` siguen verdes.

**I7 — Contrato frontend** · Haiku · `arquitecto` — `docs/api/importador.md`. Aceptación: igual a los DTO.

**I8 — Asistente en el portal** · Sonnet · `frontend`
Archivos: `features/portal/catalog/import/**`. Pasos: tipo → subir → mapear (desplegable por campo, muestra transformada, plantilla detectada) → vista previa (errores, duplicados, compatibilidades por revisar) → aplicar con progreso → resultado con «Deshacer». Pantalla de cola de compatibilidades.
Aceptación: sistema de diseño §17 y §20.15; flujo completo en local con el fixture de World Office.

**I9 — Guía** · Haiku u OpenCode · `redactor` — `docs/integraciones/guia-importar-archivo.md`: cómo sacar el export en cada ERP y subirlo.

**I10 — QA** · Opus · `qa-seguridad` — Solo el diff: zip bomb, macros, fórmulas, SSRF en imágenes, acceso al bucket, IDOR entre almacenes, cupos.

## 6. Riesgos

- Formatos de World Office, Helisa y TNS supuestos (`verified=false`): se corrigen con los primeros 5 imports reales de cada uno.
- Texto de aplicación muy heterogéneo: la cola de revisión evita publicar compatibilidades falsas (riesgo de devoluciones por error de catálogo, que paga Autopartco según el plan de monetización).
- Imágenes externas pesadas: descarga asíncrona con límite por almacén para no saturar el VPS.
