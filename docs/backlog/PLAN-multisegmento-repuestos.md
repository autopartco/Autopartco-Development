# Plan: Autopartco multisegmento — autos, motos, camiones y maquinaria pesada

Versiones: **v3.3.0** (F0–F1 plataforma), **v3.4.0 / v3.5.0 / v3.6.0** (activación de motos, camiones y maquinaria: solo datos y textos, en cualquier orden y en paralelo con otras versiones), **F5** se reparte en v3.6.x. Índice general: `docs/architecture/PLAN-MAESTRO-v3-v7.md`.

**Revisión 2026-12-07**: `attribute_definitions` y `product_cross_references` (antes T1.2 y T1.3) los crea `docs/architecture/PLAN-registro-productos.md` (v3.1). Aquí solo se agrega `segment_code` con FK a `vehicle_segments`, se indexan en búsqueda por segmento y se cargan las definiciones de cada segmento. El parser de compatibilidad en texto del importador (v3.2) recibe el segmento. Los servicios de emergencia para motos (v7.1) usan el segmento del vehículo.

Fecha: 2026-12-04. Estado: propuesto. Secuencia por fase: `database` → `backend` → `frontend` → `qa-seguridad`.
SQL nuevo: se aplica en Supabase `autopartco-dev` (no se escribe en el repo). Mercado: Colombia.

## 1. Objetivo y reenfoque

Autopartco deja de ser «autopartes» y pasa a ser **el marketplace y SaaS de repuestos de Colombia para todo lo que tiene motor**: autos, motos, camiones y buses, y maquinaria pesada. Se conserva la marca Autopartco y el dominio; cambian el mensaje, la portada y la forma de elegir el vehículo.

Principio rector: **un segmento = datos + una bandera**. La plataforma se vuelve multisegmento una sola vez (fases 0 y 1). Después, abrir motos, camiones o maquinaria es cargar su catálogo maestro, sus categorías y activar su bandera, sin tocar el flujo de autos ni depender de otro segmento.

**Entra**
- Dimensión «segmento» en el catálogo de vehículos, productos, categorías, almacenes, búsqueda, «Mi vehículo», citas de servicio y analítica.
- Activación independiente por segmento (bandera en BD, sin despliegue).
- Rediseño de portada, selector de vehículo, navegación y textos hacia «repuestos».
- Atributos técnicos por segmento (cilindraje, ejes, horas de uso, número de serie).
- Referencias cruzadas OEM ↔ alternativas (críticas en camiones y maquinaria).
- Carga del catálogo maestro de cada segmento para el mercado colombiano.

**No entra**
- Cambiar el nombre comercial o el dominio.
- Segmentos náuticos, aeronáuticos o agrícolas (quedan como segmentos futuros: el modelo los admite sin cambios).
- Logística especial para piezas pesadas (se deja el campo de peso y volumen; la tarifa queda fuera).
- Lógica distinta de pagos, pedidos o planes por segmento.

## 2. Estado actual (lo que condiciona el diseño)

- Vehículos: tablas `make` → `model` → `versions` (con `year_from/year_to`), leídas por `core/vehicle/VehicleCatalogService`; endpoints `GET {MARKETPLACE}/vehicles/makes`, `/makes/{id}/models`, `/models/{id}/versions`. No existe noción de tipo de vehículo.
- Compatibilidad: `product_vehicle_rules (product_id, make_id, model_id?, version_id?)` + `products.is_universal`.
- Búsqueda: índice `search_listings` (`vehicle_make_ids`, `vehicle_model_ids`, `vehicle_version_ids`, `year_from/to`, `category_path`) mantenido por `SearchIndexer`; `SearchController` filtra por `makeId/modelId/versionId/year`.
- Producto: `products.attributes jsonb` libre; `categories` con `code`.
- Citas: `BookingVehicle (makeId, modelId, year, plate)` con placa 5–7 caracteres (vale para moto «ABC12D»; maquinaria no tiene placa).

Conclusión: el grafo make/model/version sirve para todos los segmentos. Basta con etiquetar **el modelo** con su segmento (una marca puede estar en varios: Honda autos y motos; Mercedes-Benz autos y camiones; Volvo camiones y maquinaria).

## 3. Componentes y responsabilidades

| Componente | Responsabilidad | Módulo |
|---|---|---|
| Segmentos | Lista maestra, bandera `enabled`, orden, textos (sustantivo: «vehículo», «moto», «camión», «equipo») | `core/vehicle` |
| Catálogo de vehículos | Cascada Marca → Modelo → Versión filtrada por segmento | `core/vehicle` |
| Compatibilidad | Sin cambio de estructura; el segmento se deriva del modelo de cada regla | `core/catalog` |
| Segmentos del producto | `products.segments` derivado de reglas; explícito para universales | `core/catalog` |
| Categorías por segmento | Qué categorías aplican a cada segmento | `core/catalog` |
| Atributos por categoría y segmento | Definición, validación y facetas de `attributes` | `core/catalog` |
| Referencias cruzadas | Números OEM y equivalentes de un producto | `core/catalog` + `core/search` |
| Almacenes por segmento | Qué segmentos atiende un almacén (filtro y perfil) | `core/organization` |
| Búsqueda | Filtro y faceta `segment`; detección del segmento en el texto | `core/search` |
| Mi vehículo / citas | Guardan segmento; identificador según segmento (placa, VIN, serie) | `marketplace`, `core/booking` |
| Analítica / ML | Corte por segmento en métricas y modelos de demanda | `core/analytics`, `core/ml` |
| Consola admin | Activar/desactivar segmentos, cargar catálogo maestro | `operations` |
| Frontend | Portada por segmentos, selector, rutas `/motos`, `/camiones`, `/maquinaria` | `frontend/` |

## 4. Contratos

### 4.1 BD (Supabase, expand/contract, nada destructivo)

```sql
vehicle_segments(
  code text pk,                -- 'AUTO','MOTO','HEAVY_TRUCK','HEAVY_MACHINERY' (futuros: 'AGRO', ...)
  name text not null,          -- 'Autos y camionetas','Motos','Camiones y buses','Maquinaria pesada'
  noun text not null,          -- 'vehículo','moto','camión','equipo'
  identifier_kind text not null check (identifier_kind in ('PLATE','SERIAL')),
  usage_unit text not null check (usage_unit in ('KM','HOURS')),
  enabled boolean not null default false,
  sort_order smallint not null,
  created_at timestamptz, updated_at timestamptz)
-- semilla: AUTO enabled=true; los demás enabled=false

model.segment_code text not null default 'AUTO' references vehicle_segments(code)   -- backfill implícito
create index on model(segment_code, make_id) where deleted_at is null;

versions: + engine_cc int null, + axle_config text null, + serial_from text null, + serial_to text null
          (todos opcionales; cada segmento usa los suyos)

products.segments text[] not null default '{AUTO}'   -- mantenido por el servicio (ver 5.3)
create index on products using gin(segments);

category_segments(category_id uuid fk, segment_code text fk, pk(category_id, segment_code))
-- backfill: todas las categorías actuales → AUTO

attribute_definitions(
  id uuid pk, category_id uuid fk null, segment_code text fk null,
  key text not null, label text not null,
  type text check (type in ('TEXT','NUMBER','ENUM','BOOLEAN')),
  unit text null, options jsonb null, required boolean default false,
  facet boolean default false, sort_order smallint,
  unique(category_id, segment_code, key))

product_cross_references(
  id uuid pk, product_id uuid fk, kind text check (kind in ('OEM','AFTERMARKET','SUPERSEDED')),
  brand text null, number text not null,
  number_norm text generated always as (upper(regexp_replace(number,'[^A-Za-z0-9]','','g'))) stored,
  deleted_at timestamptz)
create index on product_cross_references(number_norm) where deleted_at is null;

store_segments(store_id uuid fk, segment_code text fk, pk(store_id, segment_code))
-- backfill: todos los almacenes → AUTO

search_listings: + segments text[] not null default '{AUTO}', + cross_ref_norms text[] default '{}'
-- índices GIN en ambas
```

### 4.2 API (todo parámetro nuevo es opcional; sin él, el comportamiento actual)

| Endpoint | Cambio | Sin el parámetro |
|---|---|---|
| `GET {MARKETPLACE}/vehicles/segments` (nuevo) | `[{code,name,noun,identifierKind,usageUnit}]` solo `enabled` | — |
| `GET {MARKETPLACE}/vehicles/makes?segment=MOTO` | Marcas con al menos un modelo del segmento | `AUTO` (idéntico a hoy) |
| `GET .../makes/{id}/models?segment=` | Modelos de la marca en el segmento | `AUTO` |
| `GET .../models/{id}/versions` | Devuelve campos opcionales (`engineCc`, `axleConfig`, `serialFrom/To`) | Igual, campos nulos |
| `GET {MARKETPLACE}/search?segment=` | Filtra `search_listings.segments`; faceta `segments` en la respuesta | Todos los segmentos **habilitados** |
| `GET {MARKETPLACE}/categories?segment=` | Categorías del segmento | Todas las habilitadas |
| `GET {MARKETPLACE}/attributes?categoryId=&segment=` (nuevo) | Definiciones para formulario y facetas | — |
| Portal: `POST/PUT products` | Acepta `segments` (solo universales), `crossReferences[]`; valida `attributes` contra definiciones **solo si existen** | Igual que hoy |
| Portal: `PUT stores/{id}/segments` (nuevo) | Segmentos que atiende el almacén | — |
| Admin: `PUT operations/vehicle-segments/{code}` (nuevo) | `{enabled}`; audita; publica `CatalogOptionsChanged` | — |
| Citas: `BookingVehicle` | + `segment` (opcional, default `AUTO`), + `serial` (para `SERIAL`), + `usage` (km u horas) | Igual |

Errores nuevos: `SEGMENT_NOT_FOUND` (404), `SEGMENT_DISABLED` (404 en público, para no revelar segmentos en preparación), `ATTRIBUTE_INVALID` (400 con `key`).

### 4.3 Regla de aislamiento (obligatoria en todas las tareas)

1. Un segmento con `enabled=false` no aparece en ningún endpoint público, índice de búsqueda visible, sitemap ni facetas. Sus datos sí pueden cargarse y editarse en admin.
2. Ninguna consulta de autos puede fallar ni cambiar resultados porque falten datos de otro segmento.
3. Ninguna tarea de un segmento (fases 2–4) modifica código de otro segmento; si lo necesita, es un defecto de las fases 0–1 y se corrige allí.
4. Default de compatibilidad hacia atrás: sin `segment`, cascada de vehículos = `AUTO`; búsqueda = segmentos habilitados. Con solo `AUTO` habilitado, ambas cosas coinciden con hoy.

## 5. Decisiones clave

1. **Segmento en el modelo, no en la marca.** Las marcas cruzan segmentos. *Descartado*: segmento en `make` (duplicaría Honda, Volvo, Mercedes) y tablas separadas por segmento (duplica servicios, búsqueda y reglas).
2. **Reutilizar make/model/versions y `product_vehicle_rules`.** Una regla ya apunta a un modelo con segmento; no hace falta columna nueva en reglas. *Descartado*: un catálogo nuevo «equipos» para maquinaria; las diferencias (serie en lugar de año, horas en lugar de km) caben en columnas opcionales de `versions` y en `vehicle_segments`.
3. **`products.segments` derivado y desnormalizado.** Se recalcula al guardar reglas (unión de segmentos de sus modelos). Para universales lo elige el vendedor (aceite 2T → MOTO; batería → AUTO, HEAVY_TRUCK). Permite filtrar sin joins y alimenta el índice. *Descartado*: calcularlo en cada búsqueda (coste en el KVM 1 y latencia BD de ~70 ms por viaje).
4. **Bandera en BD, no en `.env`.** Se activa desde la consola admin sin despliegue y queda auditado. Invalida cachés vía `CatalogOptionsChanged` (Caffeine, una instancia).
5. **Atributos definidos por datos, validación opcional.** Si una categoría/segmento no tiene definiciones, `attributes` sigue libre como hoy. Así autos no se rompe y cada segmento agrega las suyas cuando las necesita.
6. **Referencias cruzadas como tabla propia.** En camiones y maquinaria se busca por número OEM (CAT 1R-0750, Fleetguard LF9009). Se indexa normalizado y la búsqueda exacta por número tiene prioridad.
7. **Marca y URL.** Se conserva «Autopartco»; lema nuevo «Repuestos para todo lo que tiene motor». Rutas de segmento en español (`/motos`, `/camiones`, `/maquinaria`); `/` sigue siendo la portada general y autos no necesita ruta nueva (alias `/autos`).
8. **Selector oculto con un solo segmento.** Mientras solo `AUTO` esté habilitado, la interfaz se ve igual que hoy (salvo textos). El selector aparece al habilitar el segundo segmento.

## 6. Rediseño de producto y UX

- **Portada:** bloque principal con buscador único + mosaicos por segmento habilitado (icono Lucide: `Car`, `Bike`, `Truck`, `Construction`). Cada mosaico lleva a la portada del segmento.
- **Portada de segmento (`/motos`, etc.):** buscador con el segmento fijado, selector Marca → Modelo → Versión del segmento, categorías del segmento, almacenes que lo atienden, destacados.
- **Selector de vehículo:** primer paso «¿Qué tienes?» (segmento) solo si hay más de uno; textos usan `noun` («Elige tu moto»). Versión muestra cilindraje (motos), configuración de ejes (camiones) o rango de serie (maquinaria).
- **Mi vehículo:** el usuario puede guardar varios de distintos segmentos; el activo fija el segmento de la búsqueda.
- **Ficha de producto:** atributos técnicos por definición; bloque «Referencias equivalentes»; compatibilidad agrupada por segmento.
- **Portal del almacén:** en perfil, «Segmentos que atiendes»; en el asistente de producto, el paso de compatibilidad filtra por los segmentos del almacén y el paso de atributos usa las definiciones.
- **Textos:** «autopartes» → «repuestos» en copy genérico; metadatos SEO y `og:` por segmento.
- Todo según `docs/design/AUTOPARTCO_DESIGN_SYSTEM.md` (§17 y §20.15).

## 7. Fases (cada una se despliega sola y deja autos intacto)

| Fase | Resultado | Visible al usuario | Depende de |
|---|---|---|---|
| F0 Fundación | Esquema, defaults y API con `segment` opcional | No | — |
| F1 Plataforma multisegmento | Índice, filtros, atributos, referencias, admin, frontend preparado | Solo textos «repuestos» | F0 |
| F2 Motos | Catálogo maestro + categorías + atributos + bandera | Sí, al activar | F1 |
| F3 Camiones y buses | Ídem | Sí, al activar | F1 (no F2) |
| F4 Maquinaria pesada | Ídem + serie y horas | Sí, al activar | F1 (no F2 ni F3) |
| F5 Transversal | Universales multisegmento, analítica y ML por segmento, SEO | Sí | F1 |

F2, F3 y F4 son intercambiables en orden y pueden hacerse en paralelo (solo datos y textos).

## 8. Tareas

Formato: **modelo** · **agente** · archivos · contexto mínimo · criterio de aceptación.

### F0 — Fundación

**T0.1 · Sonnet · database** — Esquema de segmentos.
Aplicar en Supabase `autopartco-dev` el bloque de §4.1 completo: `vehicle_segments` (semilla con los 4 segmentos, solo `AUTO` habilitado), `model.segment_code` default `'AUTO'`, columnas opcionales de `versions`, `products.segments`, `category_segments`, `attribute_definitions`, `product_cross_references`, `store_segments`, columnas nuevas de `search_listings`; backfills a `AUTO`. Sin `DROP` ni cambios de tipo.
Acepta: `select count(*) from model where segment_code <> 'AUTO'` = 0; todas las categorías y almacenes tienen fila `AUTO`; las pruebas existentes de `ListingQueriesTest` y `SearchSql*` pasan sin cambios.

**T0.2 · Sonnet · backend** — Segmentos en `core/vehicle`.
Archivos: `core/vehicle/` (`VehicleSegment` record, `VehicleSegmentService`, `VehicleCatalogRepository`, `VehicleCatalogService`), `marketplace/catalog/VehicleCatalogController.java`.
Contexto: §4.2 filas de vehículos y §4.3. `makes(segment)` y `models(makeId, segment)` con default `AUTO`; segmento deshabilitado o inexistente → 404 `SEGMENT_DISABLED`/`SEGMENT_NOT_FOUND`. Nuevo `GET /vehicles/segments`. `VersionOption` añade campos opcionales. Caché de segmentos habilitados invalidada por `CatalogOptionsChanged`.
Acepta: prueba con `-Dtest=VehicleCatalogServiceTest` (nueva) que cubre default `AUTO`, filtro `MOTO`, segmento deshabilitado y marca con modelos en dos segmentos; la respuesta sin parámetro es idéntica a la actual.

**T0.3 · Sonnet · backend** — `products.segments` derivado.
Archivos: `core/catalog/ProductCatalog.java`, `ProductVehicleRules.java`, `internal/Product.java`, DTO de creación/edición/respuesta.
Contexto: decisión 5.3. Con reglas → unión de `model.segment_code` de sus modelos (regla solo de marca → segmentos habilitados de los modelos de esa marca, que hoy es `AUTO`). Universal → `segments` del request, por defecto `{AUTO}`. Validar que los segmentos existan.
Acepta: `-Dtest=ProductVehicleRulesTest` cubre los tres casos; un producto creado como hoy (sin `segments`) queda `{AUTO}`.

**T0.4 · Haiku · arquitecto** — Contrato para el frontend.
Archivo: `docs/architecture/2026-12-04-multisegmento-contrato-frontend.md` con §4.2, §4.3 y §6 de este plan (el frontend se trabaja desde otra cuenta).
Acepta: el documento lista cada endpoint con ejemplo de request/response y los defaults.

### F1 — Plataforma multisegmento

**T1.1 · Opus · backend** — Búsqueda por segmento.
Archivos: `core/search/SearchIndexer.java`, `SearchSql.java`, `SearchCriteria`, `SearchService.java`, `marketplace/catalog/SearchController.java`, `Suggestions.java`, `HomeFacts.java`.
Contexto: indexar `products.segments` y `cross_ref_norms`; parámetro `segment` opcional; sin él, `segments && :enabledSegments`; faceta `segments`; coincidencia exacta de `cross_ref_norms` con el mismo peso que `ref_exact`; sugerencias y datos de portada filtrados por segmento. El segmento entra en la clave de `SearchResultCache`.
Acepta: `-Dtest=SearchSqlTest,SearchServiceTest` con casos: sin segmento (igual a hoy con solo AUTO), `segment=MOTO`, segmento deshabilitado oculto, búsqueda por número OEM normalizado; plan de consulta usa el índice GIN (EXPLAIN en la revisión).

**T1.2 · Sonnet · backend** — ~~Atributos por categoría y segmento~~ → v3.1. Queda solo: filtrar `attribute_definitions` por `segment_code` y exponer `?segment=`.
Archivos: nuevo `core/catalog/AttributeDefinitions.java` (+ repo interno), `ProductCatalog.java`, endpoint público `GET /attributes`.
Contexto: decisión 5.5; validar tipo, `options` y `required` solo si hay definiciones; atributos con `facet=true` se exponen como facetas en la búsqueda (vía T1.1 si ya está, si no en tarea posterior).
Acepta: `-Dtest=AttributeDefinitionsTest`; producto de categoría sin definiciones se guarda como hoy; con definición `required` ausente → 400 `ATTRIBUTE_INVALID`.

**T1.3 · Sonnet · backend** — ~~Referencias cruzadas~~ → creadas en v3.1. Queda solo: indexar `cross_ref_norms` por segmento en T1.1.
Archivos: `core/catalog/` (entidad interna, DTO `CrossReference`, alta/edición/lectura dentro del producto), `StoreProductDetail`, `ProductResponse`.
Acepta: `-Dtest=ProductCrossReferencesTest`: alta, edición, borrado lógico, número normalizado; el producto público lista sus equivalencias.

**T1.4 · Sonnet · backend** — Categorías y almacenes por segmento.
Archivos: `core/catalog/MasterDataService.java` (+ `category_segments`), `core/organization` (perfil del almacén, `store_segments`), endpoints de §4.2.
Contexto: un almacén solo puede crear reglas/universales en segmentos que atiende **y** que estén habilitados; categorías filtrables por segmento.
Acepta: `-Dtest=MasterDataServiceTest,StoreSegmentsTest`; un almacén sin cambios (solo AUTO) opera igual que hoy.

**T1.5 · Sonnet · backend** — Activación de segmentos en admin.
Archivos: `operations/` (controlador y servicio), auditoría existente, `CatalogOptionsChanged`, encolar reindexación de `search_listings` al activar/desactivar.
Contexto: solo rol admin (ADR 0003 si aplica identidad reforzada); idempotente.
Acepta: `-Dtest=VehicleSegmentAdminTest`: activar publica evento, registra auditoría y vuelve visible el segmento en `/vehicles/segments`; usuario no admin → 403.

**T1.6 · Sonnet · backend** — Citas y «Mi vehículo».
Archivos: `core/booking/BookingVehicle.java`, `BookingService.java`, y el almacenamiento de vehículos del usuario si existe (si no existe, solo citas).
Contexto: `segment` opcional default `AUTO`; `identifier_kind=SERIAL` exige `serial` y no placa; `usage` en km u horas según el segmento; lectura de citas antiguas sin `segment` = `AUTO`.
Acepta: `-Dtest=BookingVehicleTest` con JSON antiguo y nuevo.

**T1.7 · Sonnet · frontend** — Plataforma multisegmento en la interfaz.
Archivos: `frontend/src/features/marketplace/components/vehicle-picker.tsx`, `search-bar.tsx`, `product-meta.tsx`, portada, rutas, hooks de marketplace, portal (asistente de producto y perfil).
Contexto: contrato de T0.4 y §6; selector de segmento visible solo con más de un segmento habilitado; rutas `/:segmento` resueltas contra `/vehicles/segments` (segmento desconocido → 404); textos «repuestos»; atributos y referencias en ficha y asistente; cumplir el sistema de diseño.
Acepta: con solo AUTO habilitado la interfaz es igual a la actual salvo textos (captura antes/después); con un segmento de prueba habilitado en local aparecen selector, ruta y mosaico; `npm run build` y lint sin errores.

**T1.8 · Sonnet · qa-seguridad** — QA de F0–F1 (solo el diff).
Acepta: informe que verifica §4.3 (aislamiento), autorización en endpoints nuevos (admin y portal: IDOR en `store_segments`), segmentos deshabilitados no filtrados por ningún endpoint público ni sugerencia, y que las pruebas por clase pasan.

### F2 — Motos (solo datos + textos)

**T2.1 · Sonnet · database** — Catálogo maestro de motos.
Aplicar en Supabase: modelos `segment_code='MOTO'` de las marcas del mercado colombiano (AKT, Bajaj, Yamaha, Honda, Suzuki, TVS, Hero, Kawasaki, KTM, Royal Enfield, Victory, Auteco/Kymco) con versiones (año, `engine_cc`). Categorías de moto (kit de arrastre, pastillas, guayas, llantas de moto, CDI, carburación, lubricante 2T/4T) en `category_segments`; `attribute_definitions` (cilindraje, tipo de transmisión, rin). Fuente de datos indicada por el usuario o pública verificable; **sin inventar modelos**.
Acepta: conteo por marca revisado por el usuario; ningún modelo `AUTO` alterado (`select count(*) ... where segment_code='AUTO'` igual antes y después).

**T2.2 · Haiku · frontend** — Contenido del segmento motos: icono, textos, SEO de `/motos`.
Acepta: build OK; textos revisados.

**T2.3 · Usuario (operación)** — Activar `MOTO` desde la consola admin tras cargar almacenes de prueba.
Acepta: `/motos` visible; búsqueda de autos sin cambios en resultados de referencia.

### F3 — Camiones y buses

**T3.1 · Sonnet · database** — Catálogo maestro: Chevrolet (NHR, NPR, NQR, FRR), Hino, International, Kenworth, Freightliner, JAC, Foton, Hyundai (HD), Mercedes-Benz, Volvo, Scania, Agrale, buses (Marcopolo sobre chasis). Versiones con `axle_config` y año. Categorías: frenos de aire, suspensión neumática, filtración pesada, embrague pesado, sistema eléctrico 24 V. Atributos: voltaje, número de ejes, rosca, tipo de freno.
Acepta: igual que T2.1.

**T3.2 · Haiku · frontend** — Contenido de `/camiones`. **T3.3 · Usuario** — activar `HEAVY_TRUCK`.

### F4 — Maquinaria pesada

**T4.1 · Sonnet · database** — Catálogo maestro: Caterpillar, Komatsu, John Deere, Case, Volvo CE, JCB, Hyundai CE, Doosan/Develon, New Holland, Bobcat, SANY, XCMG. Modelos (320D, PC200-8, 310SL…), versiones con `serial_from/serial_to` y año opcional. Categorías: tren de rodaje, hidráulica, dientes y cuchillas (GET), filtración, sellos y kits. Atributos: horas recomendadas de cambio, presión, diámetro de vástago.
Acepta: igual que T2.1.

**T4.2 · Sonnet · backend** — Compatibilidad por número de serie (solo si F4 lo requiere): filtro `serial` en búsqueda que compara contra `serial_from/to` de versiones del segmento `SERIAL`. Archivos: `SearchSql.java`, `SearchController.java`.
Acepta: `-Dtest=SearchSqlTest` con caso de serie dentro/fuera de rango; búsquedas sin `serial` sin cambios.

**T4.3 · Haiku · frontend** — Contenido de `/maquinaria` y campo de serie en el selector. **T4.4 · Usuario** — activar `HEAVY_MACHINERY`.

### F5 — Transversal

**T5.1 · Sonnet · backend** — Analítica y ML por segmento: corte `segment` en métricas del portal e inteligencia comercial; `MlQueries`/demanda con `segment` como variable o modelo separado cuando haya datos suficientes.
Acepta: `-Dtest=` de las clases tocadas; tableros muestran el filtro solo si el almacén atiende más de un segmento.

**T5.2 · Haiku · frontend** — SEO: sitemap y metadatos por segmento habilitado; nada de segmentos deshabilitados.

**T5.3 · Sonnet · qa-seguridad** — QA de cada activación (F2–F4): ejecutar al activar cada segmento, sobre su diff.

## 9. Riesgos y puntos a verificar

- **Calidad del catálogo maestro:** es el mayor riesgo. Sin fuente fiable de modelos de moto/camión/maquinaria en Colombia, la compatibilidad pierde valor. Definir la fuente con el usuario antes de T2.1/T3.1/T4.1 (datos de RUNT, fabricantes o importadores).
- **Reglas solo de marca:** hoy significan «toda la marca»; con segmentos, una regla «Honda» abarcaría motos. T0.3 debe acotarla a los segmentos que el almacén atiende; revisar las reglas existentes de marcas con modelos en varios segmentos antes de activar F2.
- **Coste de la búsqueda:** `segments` en el índice debe filtrar dentro de la misma consulta; verificar con EXPLAIN en Supabase (latencia ~70 ms por viaje: ninguna consulta extra por segmento).
- **Caché:** la clave de `SearchResultCache` y de `ListingCache` debe incluir el segmento; activar/desactivar invalida.
- **Jerarquía de categorías:** existe `category_path`; confirmar si `categories` tiene padre antes de T1.4 para heredar segmentos por rama.
- **`attribute_definitions` y `products.attributes` existentes:** la validación nunca se aplica retroactivamente a productos ya guardados (solo al editar).
- **Piezas pesadas:** peso y volumen afectan envíos; se registra como atributo, la tarifa queda fuera de este plan.
- **Agentes:** F0–F1 tocan `core/vehicle`, `core/catalog`, `core/search`, `core/booking` y `operations`; ejecutar en secuencia, una rama `feature/*` por tarea desde `develop`.
