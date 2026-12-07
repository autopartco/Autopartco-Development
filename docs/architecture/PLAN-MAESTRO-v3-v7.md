# PLAN MAESTRO — Autopartco v3 a v7

Fecha: 2026-12-07. Versión actual: **v2.18.0**. Este documento ordena todos los planes en versiones que se pueden desarrollar a lo largo del tiempo. Cada plan enlazado tiene sus contratos, decisiones y tareas copiables (modelo recomendado, agente, archivos, criterio de aceptación).

Cómo ejecutar una tarea: abrir un chat nuevo, pedir «ejecuta la tarea X de `<plan>`», con `AGENTS.md` y el plan como contexto. Una rama `feature/*`, `fix/*` o `chore/*` por tarea desde `develop`; secuencia `database` → `backend` → `frontend` → `qa-seguridad`.

## 1. Reglas que aplican a todas las versiones

1. **Primero sanear, después construir.** Ninguna funcionalidad nueva empieza antes de cerrar los hallazgos críticos y altos de `PLAN-saneamiento-v3.md`.
2. **Local antes de publicar.** Todo se prueba con backend, frontend, BD local y sandbox (`PLAN-fundacion-v3.md` §3, «Definición de terminado»).
3. **Rendimiento medido como cliente.** Se mide navegando la página en un navegador real con red móvil simulada y con RUM en producción (LCP ≤ 2,5 s, INP ≤ 200 ms, CLS ≤ 0,1). Una petición desde la consola o con `curl` no es una medida aceptada.
4. **Menor costo de cómputo.** Sin N+1, lotes, paginación, caché con invalidación por evento, una instancia sin Redis mientras alcance; cada endpoint declara y prueba su número de consultas.
5. **Código limpio y escalable.** Monolito modular con `ModularityTests`, puertos y adaptadores para todo servicio externo, banderas en BD para activar, BD expand/contract, pruebas por clase con `-Dtest=`.
6. **Legal Colombia.** Ley 1581 (datos), Ley 1480 (consumidor), DIAN (facturación); validaciones de contador y abogado marcadas como decisiones del usuario.
7. **Documentación con cada entrega.** Toda función visible publica su artículo en el centro de ayuda y su línea en Novedades (`PLAN-documentacion-usuarios.md`).
8. **Publicar es un despliegue**: tag `vX.Y.Z` sobre `develop` con autorización del usuario.

## 2. Mapa de versiones

Tamaño: S = 1–2 semanas, M = 3–4, L = 5–8 (una persona con agentes).

| Versión | Nombre | Planes | Contenido | Depende de | Tamaño |
|---|---|---|---|---|---|
| **v2.19.0** | Cobertura progresiva | `PLAN-cobertura-progresiva.md` | Aviso fuera de zona, «Avísame», CTA de registro | — | S |
| **v3.0.0** | Saneamiento y fundación | `PLAN-saneamiento-v3.md`, `PLAN-fundacion-v3.md`, `../backlog/PLAN-migracion-us-east-1.md`, `PLAN-despliegue-sin-corte.md` | Correcciones de seguridad y refactors bloqueantes; entorno local; pruebas aisladas; `SecretBox`, outbox, banderas; RUM; BD en us-east-1; despliegue sin corte | v2.19 | L |
| **v3.0.x** | PWA y ayuda | `PLAN-app-android.md` (fase A), `PLAN-documentacion-usuarios.md` (D1–D7) | Instalable, push web, centro de ayuda con contenido inicial y legal | v3.0.0 | M |
| **v3.1.0** | Registro de productos 2.0 | `PLAN-registro-productos.md` | Ficha técnica, códigos de barras, referencias cruzadas, unidades, IVA, listas de precios, garantía, logística, calidad de ficha | v3.0 | L |
| **v3.2.0** | Importador flexible | `PLAN-importador-flexible.md` | CSV/TXT/Excel dinámico de productos, existencias, precios y compatibilidades; deshacer; exportar; `CatalogSyncEngine` | v3.1 | M |
| **v3.3.0** | Multisegmento: plataforma | `../backlog/PLAN-multisegmento-repuestos.md` (F0–F1) | Segmentos en vehículos, búsqueda, categorías, almacenes, citas | v3.1 | M |
| v3.4 / 3.5 / 3.6 | Motos / Camiones / Maquinaria | mismo (F2–F4) | Solo datos, textos y bandera; en cualquier orden y en paralelo con v4–v5 | v3.3 | S c/u |
| **v4.0.0** | Modelo comercial nuevo | `PLAN-monetizacion-pagos-infraestructura.md` (M1–M6) | Plan Gratis, comisión decreciente, costo de pago al costo, 0 % con clientes propios, cobro real de la suscripción, Fundadores | v3.0 | M |
| **v4.1.0** | Dinero del marketplace | mismo (M7–M9) | Comisión y neto por venta, ledger de doble partida | v4.0 | M |
| **v4.2.0** | Pagos y devoluciones | mismo (M10–M16) | Lotes semanales, devoluciones, conciliación, factura mensual de Autopartco | v4.1 | L |
| **v4.3.0** | Frontends separados | monetización §7 | `autopartco.co`, `portal.`, `admin.` (Cloudflare Access) | v3.0 | M |
| **v5.0.0** | Envíos y recogida | `PLAN-envios-recogida-transportadoras.md` (v5.0) | Zonas, cotización, recogida con código, cobertura en ficha y checkout | v3.1, v4.1 | L |
| **v5.1.0** | Transportadoras | mismo (v5.1) | Envío replanteado, mensajeros, API de transportadora | v5.0 | L |
| **v5.2.0** | Servicios a domicilio | `PLAN-servicios-domicilio-emergencia.md` (S1–S8) | Domicilio programado, técnicos verificados, órdenes de trabajo, pago | v5.0, v4.1 | L |
| **v6.0.0** | ERP: POS y facturación | `PLAN-portal-erp.md` (E1–E10) | Terceros, configuración fiscal, factura electrónica, notas, POS electrónico con modo sin conexión, cotizaciones | v3.1, v5.2 | L |
| **v6.1.0** | ERP: compras y cartera | mismo (E11–E17) | Compras, documento soporte, RADIAN, costo promedio, cartera, caja y bancos, sugerido de compra, kits | v6.0 | L |
| **v6.2.0** | ERP: contabilidad | mismo (E18–E23) | Plan de cuentas, asientos automáticos, cierres, 300/350/ICA, exógena, estados financieros | v6.1 | L |
| **v6.3.0** | Integraciones ERP | `../backlog/PLAN-integracion-erp.md` | API pública, webhooks, Siigo, Alegra, migración asistida | v3.2, v6.0 | L |
| **v7.0.0** | Apps Android | `PLAN-app-android.md` (fase B) | «Autopartco» y «Autopartco Negocios» en Google Play | v4.3, v3.0.x | M |
| **v7.1.0** | Emergencias en vivo | `PLAN-servicios-domicilio-emergencia.md` (S9–S14) | Despacho en oleadas, seguimiento, PIN, pago | v7.0, v5.2 | L |

Backlog sin versión (se planifican cuando haya datos): `../backlog/PLAN-identificacion-por-foto.md`, `PLAN-modelos-predictivos.md`, `PLAN-busqueda-inteligente.md`, `PLAN-inteligencia-comercial-fase-3.md` (demanda no atendida y ML de recompra), ficha maestra compartida (fase B de v3.1), nómina electrónica por integración, iOS.

### 2.1 Por qué este orden

- **v3.0 antes que todo**: la seguridad y la latencia (BD a 70 ms) afectan cada función nueva; sin pruebas aisladas no se puede tocar dinero.
- **Productos (v3.1) antes de importador, envíos y ERP**: impuestos, unidades, peso y códigos de barras son la base de los tres.
- **Dinero (v4) antes de servicios pagados y ERP**: el ledger y la comisión los usan v5.2, v6 y v7.1.
- **Servicios a domicilio (v5.2) antes del ERP**: la orden de trabajo es un documento que el ERP factura.
- **Apps (v7.0) antes de emergencias (v7.1)**: el despacho necesita push confiable y ubicación del técnico con la pantalla apagada.
- **Multisegmento** se activa por datos en paralelo cuando haya catálogo maestro confiable.

### 2.2 Qué puede ir en paralelo (archivos distintos)

| Mientras se hace… | …se puede avanzar |
|---|---|
| v3.1 backend | Centro de ayuda (v3.0.x), activación de segmentos (datos) |
| v4.x backend | v4.3 frontends separados (otra cuenta) |
| v5.0–5.1 | E2 (ADR de facturación) y E1 (contador) de v6.0 |
| v6.x | B1–B2 de v7.0 (proyectos Capacitor) |

## 3. Registro de coherencia

### 3.1 Piezas compartidas: quién las crea y quién las usa

| Pieza | Se crea en | La usan |
|---|---|---|
| `SecretBox` (secretos cifrados por propósito) | v3.0 | transportadoras, ERP, cuentas bancarias, certificado DIAN, FCM, tokens de pago |
| Outbox (`outbox_events`) | v3.0 | webhooks ERP, rastreo de transportadoras, contingencia DIAN, notificaciones |
| ShedLock (existente) | ya existe | todo `@Scheduled` |
| `FeatureFlags` | v3.0 | activaciones de cada versión |
| `NotificationPort` (correo, push web, FCM) | v3.0.x / v7.0 | pedidos, citas, envíos, emergencias |
| `core/tax` | v3.1 | marketplace, POS, OT, factura, comisión |
| Peso, dimensiones, `attribute_definitions`, `product_cross_references` | v3.1 | envíos, multisegmento, importador, búsqueda |
| `CatalogSyncEngine`, `sync_runs` | v3.2 | API pública y conectores (v6.3) |
| `vehicle_segments` | v3.3 | atributos, importador, cobertura, emergencias de motos |
| Ledger `core/finance`, comisión por plan | v4.1 | servicios pagados (v5.2, v7.1), contabilidad del almacén (v6.2) |
| `CoverageMatcher` | v5.0 | servicios a domicilio, cobertura en ficha |
| Órdenes de trabajo `core/workorder` | v5.2 | factura (v6.0), emergencias (v7.1) |
| `core/invoicing` | v6.0 | factura mensual de Autopartco a los almacenes (reemplaza el proveedor externo) |

### 3.2 Datos existentes que se reutilizan (no duplicar)

| Existe | Decisión |
|---|---|
| `sales` (una por sucursal) con `fulfillment_type` `SHIPPING`/`STORE_PICKUP` | Es el sub-pedido del ledger y la modalidad de entrega |
| `return_requests`, `return_request_items` | Base de devoluciones y reembolsos |
| `order_details.vat_rate` (sin uso) | Se llena con la foto fiscal de v3.1 |
| `inventory.price`, `inventory.unit_cost` | Precio y costo por sede; `list_price` del producto es el valor por defecto |
| `suppliers`, `supplier_products`, `purchase_orders`, `purchase_receipts` | Se completan en v6.1; `suppliers` migra a `parties` |
| `receipts` (otro uso) | El ERP usa `customer_receipts` |
| `specifications`, `units_specifications`, `products_specifications` (sin uso en código) | Se migran a `attribute_definitions` y se retiran (v3.1, con autorización) |

### 3.3 Numeración de ADR (única)

| ADR | Tema | Plan |
|---|---|---|
| 0005 | Integración con transportadoras | envíos (T13) |
| 0006 | Integraciones ERP | integración ERP (T1) |
| 0007 | Modelo comercial y flujo de dinero | monetización (M1) |
| 0008 | Facturación electrónica | portal ERP (E2) |
| 0009 | Contabilidad del almacén | portal ERP (E18) |
| 0010 | Apps móviles | app Android (B1) |
| 0011 | Centro de ayuda | documentación (D1) |
| 0012 | Seguridad y endurecimiento | saneamiento |

### 3.4 Capacidades por plan

Catálogo único en `PLAN-monetizacion-pagos-infraestructura.md` §3.4. Ningún plan crea claves nuevas sin agregarlas ahí.

## 4. Decisiones del usuario (consolidadas)

| # | Decisión | Bloquea |
|---|---|---|
| U1 | Aprobar planes, comisiones y programa Fundadores (monetización D1) | v4.0 |
| U2 | Contador: mandato, quién factura antes de v6.0, retenciones, GMF (monetización D2) y obligaciones del ERP (E1) | v4.1, v6.0 |
| U3 | Tarifas reales de Wompi y Pagos a Terceros (monetización D3) | v4.1, v4.2 |
| U4 | Abogado: términos, privacidad, devoluciones, garantías, mandato, términos de técnicos | v3.0.x, v4.0, v5.2 |
| U5 | Proveedor tecnológico de factura electrónica (tras ADR 0008) | v6.0 |
| U6 | Cuenta de organización en Google Play (requiere D-U-N-S) | v7.0 |
| U7 | Autorizaciones técnicas: Docker local, Testcontainers, `fastexcel-reader`, Capacitor/Android SDK, `APP_MASTER_KEY`, proyecto Supabase us-east-1 | v3.0, v3.2, v7.0 |
| U8 | Agente de escritorio para ERP sin API (integración ERP P3) y almacenes piloto (P4) | v6.3 |
| U9 | Fuente del catálogo maestro de motos, camiones y maquinaria | v3.4–3.6 |

## 5. Índice de planes

| Plan | Ubicación |
|---|---|
| Saneamiento (código y seguridad) | `docs/architecture/PLAN-saneamiento-v3.md` |
| Fundación técnica | `docs/architecture/PLAN-fundacion-v3.md` |
| Cobertura progresiva | `docs/architecture/PLAN-cobertura-progresiva.md` |
| Registro de productos 2.0 | `docs/architecture/PLAN-registro-productos.md` |
| Importador flexible | `docs/architecture/PLAN-importador-flexible.md` |
| Multisegmento | `docs/backlog/PLAN-multisegmento-repuestos.md` |
| Monetización, dinero e infraestructura | `docs/architecture/PLAN-monetizacion-pagos-infraestructura.md` |
| Envíos, recogida y transportadoras | `docs/architecture/PLAN-envios-recogida-transportadoras.md` |
| Servicios a domicilio y emergencias | `docs/architecture/PLAN-servicios-domicilio-emergencia.md` |
| Portal ERP | `docs/architecture/PLAN-portal-erp.md` |
| Integración con ERP externos | `docs/backlog/PLAN-integracion-erp.md` |
| PWA y apps Android | `docs/architecture/PLAN-app-android.md` |
| Centro de ayuda | `docs/architecture/PLAN-documentacion-usuarios.md` |
| Migración us-east-1 | `docs/backlog/PLAN-migracion-us-east-1.md` |
| Despliegue sin corte | `docs/architecture/PLAN-despliegue-sin-corte.md` |
