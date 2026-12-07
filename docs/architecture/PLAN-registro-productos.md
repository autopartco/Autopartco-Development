# PLAN — Registro de productos 2.0: ficha técnica, precios e impuestos

Versión: **v3.1.0**. Índice general: `PLAN-MAESTRO-v3-v7.md`. Depende de v3.0 (entorno local, `FeatureFlags`). Secuencia: `database` → `backend` → `frontend` → `qa-seguridad`.
SQL nuevo: se aplica en Supabase `autopartco-dev` (no se escribe en el repo).

## 1. Objetivo y alcance

Hoy un producto tiene nombre, descripción, SKU, referencia, fabricante, categoría, `attributes` libre y precio y existencias por sede (`inventory.price`, `inventory.unit_cost`). No tiene impuestos, unidad, código de barras, garantía, condición ni datos logísticos. Sin eso no hay factura electrónica (v6.0), ni cotización de envío (v5.0), ni importación completa (v3.2).

Objetivo: una ficha de producto completa, con la que se pueda **vender en el marketplace, facturar ante la DIAN, despachar y comprar a proveedores**, sin pedir el mismo dato dos veces.

Entra:
1. **Identificación**: nombre, nombre corto (≤ 40, para POS y factura), SKU interno, referencia del fabricante, varios códigos de barras (GTIN validado), referencias cruzadas OEM / alternativas / reemplazadas.
2. **Clasificación**: categoría, marca, condición (`NEW`, `USED`, `REMANUFACTURED`), tipo de pieza (`OEM`, `OES`, `AFTERMARKET`, `GENERIC`), origen (nacional o importado, país).
3. **Ficha técnica**: atributos definidos por categoría (y por segmento cuando exista v3.3), unidades, documentos adjuntos (ficha técnica PDF, hoja de seguridad).
4. **Unidad de medida** (códigos UN/ECE que usa la DIAN: `94` unidad, `KGM`, `LTR`, `GLL`, `MTR`, `PR`, `SET`, `BX`), contenido neto y **factor de compra** (se compra por caja de 12, se vende por unidad).
5. **Impuestos**: perfil fiscal mínimo del almacén (responsable o no de IVA, régimen SIMPLE) y del producto (IVA 19 %, 5 %, exento 0 %, excluido); el precio al público **incluye IVA** (Ley 1480, art. 26); cálculo de base e impuesto en un solo módulo `core/tax`.
6. **Precios**: precio de lista del producto, precio por sede (ya existe), costo (ya existe), margen calculado, precio mínimo (piso para descuentos y POS), **listas de precios** (taller, mayorista, cliente frecuente) con regla porcentual o precio fijo, redondeo y vigencia.
7. **Garantía** (meses y/o km, condiciones), con valor por defecto legal si el almacén no la define.
8. **Logística**: peso, dimensiones, mercancía peligrosa (baterías, aceites), frágil. (Las modalidades de entrega por producto se agregan en v5.0.)
9. **Canales**: publicado en el marketplace y/o disponible en el POS del almacén (no todo lo del mostrador va al marketplace).
10. **Calidad de ficha** (0–100) con lo que falta, visible en el portal; requisitos para publicar.
11. **Formulario del portal por secciones** y edición masiva de impuestos, categoría, garantía y canal.

No entra: kits y combos (v6.1), costo promedio ponderado automático por compras (v6.1), facturación electrónica (v6.0), ficha maestra compartida entre almacenes (fase B, §6), modalidades de entrega por producto (v5.0).

## 2. Componentes

| Capa | Componente | Responsabilidad |
|---|---|---|
| BD | `products` (+columnas §3.1), `product_barcodes`, `product_cross_references`, `product_documents` | Ficha |
| BD | `attribute_definitions` | Atributos por categoría (y segmento desde v3.3) |
| BD | `store_fiscal_profiles` | Perfil fiscal mínimo del almacén |
| BD | `price_lists`, `price_list_items`, `price_list_customers` | Listas de precios |
| BD | `order_details` (+`tax_code`, `tax_base`, `tax_amount`, `unit_code`) | Foto fiscal de cada línea vendida (`vat_rate` ya existe y no se usa) |
| backend | `core/tax` (nuevo): `TaxCalculator`, `TaxProfile` | Base, impuesto y redondeo; único lugar con esa lógica |
| backend | `core/catalog`: `ProductCatalog`, `AttributeDefinitions`, `ProductCrossReferences`, `Barcodes`, `ProductQualityScore` | Ficha, validaciones y calidad |
| backend | `core/pricing`: `PriceLists`, `PriceCalculator` (amplía) | Precio aplicable por cliente y sede |
| backend | `storesuite/products`, `storesuite/pricelists`, `storesuite/store` (perfil fiscal) | API del portal |
| backend | `core/search` | Filtros y facetas: condición, tipo de pieza, marca, atributos `facet=true`, código de barras y referencia cruzada exactos |
| frontend | `features/portal/products/**` | Formulario por secciones, edición masiva, indicador de calidad |
| frontend | ficha del marketplace | Ficha técnica, garantía, condición, «IVA incluido», referencias equivalentes |

## 3. Contratos

### 3.1 BD (expand/contract, nada destructivo)

```sql
alter table products
  add column short_name varchar(40),
  add column condition varchar(15) not null default 'NEW' check (condition in ('NEW','USED','REMANUFACTURED')),
  add column part_type varchar(12) check (part_type in ('OEM','OES','AFTERMARKET','GENERIC')),
  add column origin varchar(10) check (origin in ('NATIONAL','IMPORTED')), add column origin_country char(2),
  add column unit_code varchar(5) not null default '94',
  add column net_content numeric(12,3), add column net_content_unit varchar(5),
  add column purchase_unit_code varchar(5), add column purchase_factor numeric(10,3) check (purchase_factor > 0),
  add column vat_type varchar(10) not null default 'STANDARD' check (vat_type in ('STANDARD','REDUCED','EXEMPT','EXCLUDED')),
  add column vat_rate numeric(5,2) not null default 19 check (vat_rate in (0,5,19)),
  add column item_code_scheme varchar(10) check (item_code_scheme in ('OWN','GTIN','UNSPSC')), add column item_code varchar(30),
  add column list_price numeric(14,2) check (list_price > 0),           -- con IVA; precio por defecto de las sedes
  add column min_price numeric(14,2) check (min_price > 0),
  add column warranty_months smallint check (warranty_months between 0 and 120),
  add column warranty_km int check (warranty_km >= 0), add column warranty_terms varchar(500),
  add column weight_kg numeric(8,3) check (weight_kg > 0),
  add column length_cm numeric(6,1), add column width_cm numeric(6,1), add column height_cm numeric(6,1),
  add column hazardous boolean not null default false, add column fragile boolean not null default false,
  add column channels text[] not null default '{MARKETPLACE,POS}',
  add column quality_score smallint not null default 0;
-- vat_type/vat_rate coherentes: STANDARD=19, REDUCED=5, EXEMPT=0, EXCLUDED=0 (check compuesto).

create table product_barcodes (product_id uuid references products(id), store_id uuid not null references store(id),
  code varchar(20) not null, kind varchar(8) check (kind in ('GTIN8','GTIN12','GTIN13','GTIN14','INTERNAL')),
  is_primary boolean default false, primary key (product_id, code));
create unique index on product_barcodes(store_id, code);   -- único por almacén; store_id desnormalizado del producto

create table product_cross_references (           -- se trae aquí desde PLAN-multisegmento-repuestos (T1.3)
  id uuid pk, product_id uuid fk, kind varchar(12) check (kind in ('OEM','AFTERMARKET','SUPERSEDED')),
  brand varchar(80), number varchar(60) not null,
  number_norm text generated always as (upper(regexp_replace(number,'[^A-Za-z0-9]','','g'))) stored, deleted_at timestamptz);
create index on product_cross_references(number_norm) where deleted_at is null;

create table attribute_definitions (              -- se trae aquí desde PLAN-multisegmento-repuestos (T1.2)
  id uuid pk, category_id uuid fk null, segment_code text null,     -- FK a vehicle_segments al llegar v3.3
  key varchar(40) not null, label varchar(80) not null,
  type varchar(8) check (type in ('TEXT','NUMBER','ENUM','BOOLEAN')), unit varchar(10), options jsonb,
  required boolean default false, facet boolean default false, sort_order smallint,
  unique (category_id, segment_code, key));

create table product_documents (id uuid pk, product_id uuid fk, kind varchar(15) check (kind in ('DATASHEET','SAFETY_SHEET','MANUAL','CERTIFICATE')),
  file_path varchar(300) not null, size_bytes int, created_at timestamptz);

create table store_fiscal_profiles (store_id uuid pk references store(id),
  vat_responsible boolean not null,                -- RUT 48 / 49
  simple_regime boolean not null default false,    -- RUT 47
  prices_include_vat boolean not null default true,
  updated_at timestamptz);

create table price_lists (id uuid pk, store_id uuid fk, name varchar(60), rule varchar(10) check (rule in ('PERCENT','FIXED')),
  percent numeric(6,2), rounding int check (rounding in (1,50,100,500,1000)), valid_from date, valid_to date, active boolean);
create table price_list_items (price_list_id uuid fk, product_id uuid fk, price numeric(14,2) not null, primary key (price_list_id, product_id));
create table price_list_customers (price_list_id uuid fk, customer_id uuid fk, primary key (price_list_id, customer_id));
  -- customer_id apunta a la tabla de terceros del almacén; hasta v6.0 se usa la persona compradora del marketplace

alter table order_details add column tax_code varchar(10), add column tax_base numeric(14,2),
  add column tax_amount numeric(14,2), add column unit_code varchar(5);
```

Retiro: las tablas heredadas `specifications`, `units_specifications` y `products_specifications` no las usa el código; se migran a `attributes` + `attribute_definitions` y se eliminan en una tarea de contracción con autorización.

### 3.2 Backend

```java
// core/tax
public enum VatType { STANDARD, REDUCED, EXEMPT, EXCLUDED }
public record TaxLine(BigDecimal grossUnitPrice, int units, VatType vatType, BigDecimal vatRate) {}
public record TaxBreakdown(BigDecimal base, BigDecimal tax, BigDecimal total, String taxCode) {}  // taxCode DIAN: "01" IVA, "ZZ" no aplica
public interface TaxCalculator {
    /** Precio con IVA → base e impuesto. Almacén no responsable o EXCLUDED → tax = 0, base = total. Redondeo HALF_UP a 2 decimales por línea. */
    TaxBreakdown breakdown(TaxLine line, TaxProfile storeProfile);
}
// core/pricing
public interface PriceListResolver {
    /** Precio aplicable: lista del cliente vigente → precio de la sede → list_price. Nunca por debajo de min_price salvo rol con permiso. */
    BigDecimal unitPrice(UUID productId, UUID branchId, UUID customerId);
}
```

Reglas:
- **Publicar** exige: nombre, categoría, marca, precio > 0, IVA coherente con el perfil fiscal, unidad, ≥ 1 foto, compatibilidad o universal, condición. Los atributos `required` de la categoría solo se validan si existen definiciones (no rompe lo ya publicado; se valida al editar).
- **Garantía por defecto** si el almacén no la define: la legal de la Ley 1480 (art. 8). El texto que se muestra al comprador lo aprueba el abogado (tarea T9).
- **GTIN** con dígito de control validado; un código de barras es único por almacén.
- **Calidad de ficha**: suma ponderada (fotos 20, compatibilidad 20, ficha técnica 15, código de barras 10, garantía 10, peso y dimensiones 10, descripción ≥ 200 caracteres 10, referencia cruzada 5). Se recalcula al guardar; entra como señal menor en el ranking de búsqueda.
- **Foto fiscal**: al crear el pedido, cada `order_details` guarda `vat_rate`, `tax_code`, `tax_base`, `tax_amount` y `unit_code` calculados con `TaxCalculator`. La factura de v6.0 sale de esa foto.

### 3.3 API

| Método y ruta | Cambio |
|---|---|
| `POST/PUT /api/v1/store/products[/{id}]` | Acepta los campos de §3.1, `barcodes[]`, `crossReferences[]`, `attributes` validados, `documents` (multipart). Respuesta incluye `qualityScore` y `missing[]` |
| `PATCH /api/v1/store/products/bulk` (amplía `BulkProductAction`) | `{productIds[], vatType?, categoryId?, warrantyMonths?, channels?}` |
| `GET /api/v1/store/products/lookup?barcode=` | Búsqueda exacta por código de barras (lector en POS y recepción de compras) |
| `GET /api/v1/attributes?categoryId=&segment=` | Definiciones para formulario y facetas |
| `GET/PUT /api/v1/store/fiscal-profile` | Perfil fiscal; cambiar `vatResponsible` recalcula la vista de precios, no los precios guardados |
| `GET/POST/PUT/DELETE /api/v1/store/price-lists[/{id}]` · `PUT …/{id}/items` · `PUT …/{id}/customers` | Listas de precios |
| `GET /api/v1/marketplace/products/{id}` (amplía) | `condition`, `partType`, `warranty`, `technicalSheet[]` (etiqueta, valor, unidad), `crossReferences[]`, `priceIncludesVat: true` |
| `GET /api/v1/marketplace/search` | Filtros `condition`, `partType`, `brand`, atributos faceta; coincidencia exacta por `barcode` y `number_norm` con prioridad |

Errores nuevos: `ATTRIBUTE_INVALID` (400, con `key`), `BARCODE_INVALID` (400), `BARCODE_DUPLICATE` (409), `VAT_INCONSISTENT` (400), `PRICE_BELOW_MIN` (409).

## 4. Decisiones

| Decisión | Motivo | Descartado |
|---|---|---|
| Precio guardado con IVA incluido | Ley 1480 exige mostrar el precio total; es lo que el almacén conoce del mostrador | Guardar base sin IVA (obliga a calcular en cada vista) |
| `core/tax` como único cálculo | Marketplace, POS, factura y contabilidad dan el mismo número | Cálculo repartido en cada módulo |
| Atributos por definición, validación opcional | No rompe los productos actuales | Esquema rígido por categoría |
| Unidades UN/ECE desde el inicio | Son las que pide el anexo técnico de factura electrónica | Unidades en texto libre |
| Canales en el producto | El ERP vende en mostrador cosas que no van al marketplace | Todo publicado o nada |
| Listas de precios propias en v3.1 | Talleres y mayoristas son la mayoría de clientes del almacén | Esperar al ERP |

## 5. Tareas

**T1 — Esquema** · Sonnet · `database`
Aplicar §3.1 en Supabase con backfill: `vat_rate=19` y `vat_type='STANDARD'` para todos; `store_fiscal_profiles` con `vat_responsible=true` para almacenes con NIT y `false` para el resto (el almacén lo corrige); `unit_code='94'`, `condition='NEW'`, `channels='{MARKETPLACE,POS}'`.
Aceptación: `list_tables` con columnas y checks; insertar `vat_type='REDUCED'` con `vat_rate=19` falla; productos existentes siguen visibles en el marketplace (consulta de referencia antes y después).

**T2 — `core/tax`** · Opus · `backend`
Archivos: `core/tax/**` + `package-info.java`, pruebas.
Aceptación: `-Dtest=TaxCalculatorTest`: 119.000 al 19 % → base 100.000, IVA 19.000; 105.000 al 5 %; exento; excluido; almacén no responsable → IVA 0; 3 unidades con redondeo por línea; suma de líneas = total.

**T3 — Ficha, códigos y referencias** · Sonnet · `backend`
Archivos: `core/catalog/ProductCatalog.java`, `ProductCreateRequest`, `ProductUpdateRequest`, `ProductResponse`, `StoreProductDetail`, `internal/Product.java`, nuevos `Barcodes`, `ProductCrossReferences`, `AttributeDefinitions`, `ProductQualityScore`, `PublicationIssue` (requisitos de §3.2); `storesuite/products/**`.
Aceptación: `-Dtest=ProductCatalogTest,BarcodesTest,AttributeDefinitionsTest,ProductQualityScoreTest`: GTIN con dígito errado → 400; duplicado en el mismo almacén → 409 y en otro almacén permitido; producto sin definiciones se guarda como hoy; requisito de publicación faltante aparece en `missing[]`.

**T4 — Perfil fiscal, listas de precios y foto fiscal** · Sonnet · `backend`
Archivos: `storesuite/store/FiscalProfileController.java`, `core/pricing/PriceLists*.java`, `PriceCalculator`, `storesuite/pricelists/**`, `core/order/OrderPlacement.java` (foto fiscal en `order_details`).
Aceptación: `-Dtest=PriceListResolverTest,OrderPlacementTaxTest`: lista vencida no aplica; redondeo a 100; precio bajo el mínimo → 409; cada línea de un pedido nuevo guarda base, impuesto, código y unidad, y su suma coincide con el total cobrado.

**T5 — Búsqueda** · Sonnet · `backend`
Archivos: `core/search/SearchIndexer.java`, `SearchSql.java`, `SearchCriteria`, `SearchController`.
Aceptación: `-Dtest=SearchSqlTest` con filtros nuevos, código de barras exacto y número OEM normalizado; EXPLAIN usa los índices; la consulta sin filtros nuevos da los mismos resultados que antes.

**T6 — Contrato para el frontend** · Haiku · `arquitecto`
Archivo: `docs/api/productos-v2.md` con §3.3, ejemplos y errores (el frontend se trabaja desde otra cuenta).
Aceptación: cada endpoint con request, response y errores, igual a los DTO.

**T7 — Portal: formulario por secciones y edición masiva** · Sonnet · `frontend`
Archivos: `features/portal/products/**`, `features/portal/settings/fiscal-profile`, `features/portal/pricelists/**`. Secciones: Identificación · Compatibilidad · Ficha técnica · Precios e impuestos (base e IVA calculados en vivo, margen) · Inventario por sede · Logística · Garantía · Canales y publicación. Indicador de calidad con la lista de faltantes. Lector de código de barras con la cámara cuando el navegador lo permita.
Aceptación: §17 y §20.15 del sistema de diseño; flujo completo en local; `npm run build` y lint limpios; recorrido medido con `tools/perf`.

**T8 — Marketplace: ficha técnica** · Haiku · `frontend`
Archivos: ficha de producto y filtros de búsqueda.
Aceptación: muestra ficha técnica, garantía, condición, tipo de pieza, «IVA incluido» y referencias equivalentes; filtros nuevos operativos; LCP de la ficha dentro del presupuesto.

**T9 — Textos legales** · usuario + abogado
Texto de garantía legal por defecto y condición de productos usados/remanufacturados.
Aceptación: texto aprobado y cargado en la configuración.

**T10 — QA** · Opus · `qa-seguridad`
Solo el diff: IDOR en productos, listas y perfil fiscal; precio mínimo no evitable desde el cliente; documentos adjuntos (tipo y tamaño, sin ejecución); cálculo fiscal idéntico en pedido y ficha.

## 6. Fase B (v3.1.x, tras medir duplicados)

**Ficha maestra compartida**: `catalog_masters` (marca normalizada + referencia normalizada, o GTIN). Al crear un producto se sugiere la ficha existente (fotos, ficha técnica, compatibilidad) y el almacén solo pone precio y existencias. El marketplace agrupa ofertas («5 almacenes lo tienen desde $X»). Se planifica cuando el importador (v3.2) muestre la tasa real de duplicados.

## 7. Riesgos

- Almacenes que no saben su régimen de IVA: el asistente pregunta en lenguaje simple y enlaza el RUT; por defecto, responsable si tiene NIT.
- Backfill de IVA 19 % en productos que son exentos o excluidos: aviso en el portal para revisarlos en bloque.
- Tamaño de `products`: muchas columnas nuevas, pero todas fijas y pequeñas; las listas y documentos van en tablas aparte.
- La foto fiscal se escribe en la transacción del pedido: sin consultas extra (el perfil fiscal se carga con la sede).
