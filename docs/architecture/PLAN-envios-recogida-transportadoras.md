# Plan: envío, recogida en almacén y transportadoras

Versiones: **v5.0.0** (envío por zonas, recogida en almacén, cotización y cobertura en ficha/checkout: T1, T3–T6, T8–T10, T18) y **v5.1.0** (envío replanteado, mensajeros y transportadoras por API: T12–T16). Índice general: `PLAN-MAESTRO-v3-v7.md`.
Rama por tarea `feature/*` desde `develop`. Secuencia: `database` → `backend` → `frontend` → `qa-seguridad`.

**Revisión 2026-12-07** (prevalece sobre el resto del texto):
- Los **servicios a domicilio y urgencias** (antes §3.5, T2, T7, T11) pasan a `PLAN-servicios-domicilio-emergencia.md` (v5.2 y v7.1). Este plan entrega `CoverageMatcher`, que aquel reutiliza.
- **Peso, dimensiones y mercancía peligrosa** del producto los crea `PLAN-registro-productos.md` (v3.1); aquí solo se leen.
- `sales.fulfillment_type` **ya existe** con valores `SHIPPING` y `STORE_PICKUP` (5.600 ventas): se reutiliza en lugar de crear `fulfillment_method`. Donde este texto dice `PICKUP`, léase `STORE_PICKUP`.
- Credenciales de transportadoras con `SecretBox` (propósito `carrier`) de v3.0, no con `CARRIER_CREDENTIALS_KEY`. Webhooks y sondeo pasan por el outbox de v3.0; el sondeo usa ShedLock.
- El ADR de transportadoras es `docs/adr/0005-integracion-transportadoras.md` (numeración única en el plan maestro).
- Huecos cubiertos: **IVA del envío** (el flete cobrado es ingreso del almacén y lleva IVA 19 % en su factura: `TaxCalculator` de v3.1 lo calcula y se guarda en la venta); **logística inversa** (la guía de devolución usa el mismo registro de envío con `direction=RETURN`; quién paga sale de la tabla de devoluciones del plan de monetización); **cobertura en ficha y checkout** (fase 2 de `PLAN-cobertura-progresiva.md`) es la tarea T18.

Base existente: `sales.shipping_cost` (hoy siempre 0), `shipments` + `ShipmentService` (PREPARING → DISPATCHED → IN_TRANSIT → OUT_FOR_DELIVERY → DELIVERED), `store_services` + `core/booking` (citas en sede), `geo_municipalities` (DIVIPOLA), `branches.opening_hours/whatsapp/lat/lng`, `features/location` (área del comprador).

## 1. Objetivo y alcance

Entra:
1. **Modalidad de entrega por producto**: envío, recogida en almacén o ambas.
2. **Reglas de envío del vendedor** (perfiles con zonas): cobertura nacional, por departamentos, por municipios o por radio en km desde la sucursal; costo gratis, tarifa fija, gratis desde un monto o pago contraentrega al transportador; tiempos estimados.
3. **Cotización en ficha, carrito y checkout**, recalculada siempre en el servidor.
4. **Flujo de recogida**: lista para recoger, código de retiro, plazo, entrega verificada en el portal.
5. ~~Servicios a domicilio~~ → `PLAN-servicios-domicilio-emergencia.md`.
6. **Registro de envío replanteado** según quién transporta: transportadora del catálogo (Servientrega, Coordinadora, Envia, Interrapidísimo, TCC, Deprisa, 4-72), transportadora no listada, o **transportista independiente / mensajero propio** con datos de contacto para el comprador.
7. **Integración con transportadoras** en dos niveles: (a) catálogo con enlace de rastreo, sin API; (b) API con la cuenta propia del almacén para cotizar en el checkout, generar guía y rótulo, y recibir el rastreo automático.

No entra: cuenta de transporte de Autopartco que cobre fletes al almacén (fase posterior), recaudo de contraentrega del valor del producto, pago en tienda, pago en línea de servicios, rastreo GPS en vivo del técnico/grúa/mensajero, despacho automático a varios proveedores en paralelo, envíos fuera de Colombia.

## 2. Componentes

| Capa | Componente | Responsabilidad |
|---|---|---|
| BD | `shipping_profiles`, `shipping_zones`, `shipping_zone_areas` | Reglas de envío del almacén |
| BD | `products` (+`shipping_enabled`, `pickup_enabled`, `shipping_profile_id`) | Modalidad por producto |
| BD | `branches` (+`pickup_enabled`, `pickup_instructions`, `pickup_hold_days`) | Recogida por sucursal |
| BD | `sales` (+campos de entrega y retiro), estado `READY_FOR_PICKUP` | Modalidad elegida y retiro |
| backend | `core/fulfillment` (nuevo): `CoverageMatcher`, `ShippingQuoter`, `ShippingProfiles` | Coincidencia de zonas y cotización; sin HTTP |
| backend | `core/order`: `PickupService`, ajustes a `OrderPlacement`, `SaleStatusService` | Persistencia y estados de retiro |
| backend | `marketplace/checkout`: `CheckoutOptions`, `PlaceMarketplaceOrder` | Opciones por venta y validación |
| backend | `marketplace/catalog`: `ProductFulfillmentController` | Cotización en ficha |
| backend | `storesuite/store`: `ShippingProfilesController`; `storesuite/orders`: acciones de retiro | Portal |
| BD | `carriers` (catálogo), `store_carrier_accounts`, `store_couriers` | Transportadoras, credenciales del almacén y mensajeros frecuentes |
| BD | `shipments` (+modo, datos del paquete, contacto del mensajero, rótulo, estados `EXCEPTION`/`RETURNED`) | Envío replanteado |
| BD | `products` (peso y dimensiones, creados en v3.1) | Cotización y guía por API |
| backend | `core/fulfillment/carrier`: `CarrierGateway`, adaptadores, `CarrierCredentials` (cifrado), `CarrierTrackingSync` | Cotizar, generar guía, rastrear, anular |
| backend | `marketplace`/`webhooks`: `CarrierWebhookController` | Eventos de rastreo con firma verificada |
| frontend | `features/fulfillment` (nuevo): `DeliveryOptions`, `ZoneEditor`, `PickupCode` | Piezas compartidas |
| frontend | ficha, carrito, `features/checkout`, `mis-pedidos` | Comprador |
| frontend | portal: «Envíos y recogida», sección «Entrega» del producto, ventas, servicios, bandeja de urgencias | Vendedor |

## 3. Procesos

### 3.1 Vendedor: configurar entregas

1. Portal → **Envíos y recogida**. Al activar la función se crea el perfil «General» (por defecto) sin zonas: el almacén no envía hasta crear una zona.
2. **Zonas del perfil** (orden de prioridad automático: radio > municipio > departamento > nacional):
   - Alcance: `NATIONAL` | `DEPARTMENTS` (multiselección DIVIPOLA) | `MUNICIPALITIES` (multiselección) | `RADIUS` (km desde una sucursal, vista en mapa).
   - Costo: `FREE` | `FLAT` (precio) | `FREE_OVER` (precio y monto mínimo de venta para gratis) | `ON_DELIVERY` (el comprador paga al transportador; precio estimado opcional, solo informativo).
   - Tiempo estimado: días mín./máx. + días de alistamiento del perfil.
3. **Perfiles adicionales** para productos especiales (p. ej. «Pesados»: solo Bogotá, $45.000).
4. **Recogida por sucursal**: activar, instrucciones («preguntar en mostrador 2»), días que se guarda el pedido (1–15, defecto 5). Horario = `opening_hours` existente.
5. **Producto → sección Entrega**: casillas «Envío» y «Recogida en almacén» (al menos una) y perfil (por defecto el general). Edición masiva desde la lista de productos.
6. Publicar exige: si `shipping_enabled`, el perfil tiene ≥1 zona activa; si `pickup_enabled`, alguna sucursal con stock tiene recogida activa (nuevo `PublicationIssue`).

### 3.2 Comprador: producto con envío

1. **Ficha**: con el área de `features/location` muestra «Envío a Medellín: $12.000 · 2–4 días», «Envío gratis», «Gratis desde $200.000», «Flete contraentrega (aprox. $15.000)» o «No envía a tu zona». Sin área: «Ver costo de envío» abre el selector de ubicación.
2. **Carrito**: agrupado por venta (sucursal); cada grupo elige Envío o Recogida si ambas aplican; muestra el costo del grupo.
3. **Checkout**: dirección obligatoria solo si algún grupo es Envío. Al cambiar la dirección se recotiza; si un grupo deja de tener cobertura se marca y se ofrece Recogida o quitar los productos.
4. **Pago** (Wompi): total = subtotales + envíos `FLAT/FREE_OVER` cobrables. `ON_DELIVERY` se muestra aparte («pagas al recibir») y no se cobra.
5. **Seguimiento**: flujo actual de `shipments` (transportadora, guía, estados, notificaciones).

### 3.3 Comprador: recogida en almacén

1. En el carrito elige **Recoger en {sucursal}** (dirección, horario, mapa/«Cómo llegar»). Solo sucursales con stock y recogida activa.
2. Paga en línea igual que hoy. Opcional: nombre de otra persona autorizada a recoger.
3. Estados: Pagado → Confirmado → Preparando → **Listo para recoger** (notificación con código de 6 dígitos, QR, dirección, horario y fecha límite = listo + `pickup_hold_days`).
4. En la tienda presenta el código (o QR) y su documento; el vendedor lo valida en el portal → **Entregado**.
5. Recordatorio un día antes de la fecha límite. Vencido el plazo, el vendedor puede cancelar con motivo `NOT_PICKED_UP` y se sigue el flujo de cancelación/reembolso existente.

### 3.4 Vendedor: despachar o entregar

- Venta con envío: «Registrar envío» con el formulario de §3.6 (sustituye al actual de transportadora + guía en texto libre).
- Venta con recogida: «Marcar lista para recoger» (desde PREPARING) → «Entregar» pide el código; 5 intentos fallidos bloquean 15 min. Nunca se muestra el código al vendedor.

### 3.5 (retirado: servicios a domicilio, ver plan propio)

### 3.6 Registro del envío (replanteado)

Hoy se pide solo `carrier` y `trackingNumber` en texto libre: el comprador no sabe a quién llamar ni dónde rastrear, y no hay datos para estadísticas de fletes. El formulario pasa a depender de **quién transporta**:

| Dato | Transportadora del catálogo (manual) | Transportadora integrada (API) | Otra transportadora | Transportista independiente |
|---|---|---|---|---|
| Transportadora | Selector con logo | Selector (solo las conectadas) | Nombre (texto) | — |
| Servicio | Estándar / Express / Carga | Tarifa elegida de la cotización | Opcional | — |
| N.º de guía | Obligatorio, con formato validado si el catálogo lo define | Lo genera la API | Obligatorio | — |
| Enlace de rastreo | Automático (plantilla del catálogo) | Automático | Opcional (URL https) | — |
| Paquetes, peso (kg), dimensiones (cm) | Opcionales | Obligatorios (precargados del producto) | Opcionales | — |
| Valor declarado | Opcional (defecto: subtotal de la venta) | Obligatorio (defecto: subtotal) | Opcional | — |
| Fecha de despacho | Defecto hoy | Fecha de recolección | Defecto hoy | Defecto hoy |
| Foto/PDF de la guía | Opcional | Rótulo PDF generado para imprimir | Opcional | — |
| Costo pagado al transporte | Opcional, interno (no se muestra al comprador) | Automático | Opcional, interno | Opcional, interno |
| Flete contraentrega | Sí/No (según la zona `ON_DELIVERY`) | Sí/No | Sí/No | Sí/No + monto a pagar al mensajero |
| Nombre del mensajero | — | — | — | Obligatorio (o elegido de «mensajeros frecuentes») |
| Teléfono / WhatsApp | — | — | Teléfono de servicio al cliente opcional | Obligatorio (celular colombiano, +57) |
| Vehículo y placa | — | — | — | Tipo (moto, carro, furgón, camión) obligatorio; placa opcional |
| Ventana de entrega | ETA de la zona | ETA de la API | ETA de la zona | Fecha + franja horaria obligatoria |
| Confirmación de entrega | Estado de la transportadora | Webhook/rastreo | Manual | Código de entrega del comprador (como el de retiro) o foto de evidencia |

Reglas:
- El modo se preselecciona según la zona: zonas `RADIUS` urbanas sugieren mensajero; nacionales, transportadora.
- **Mensajeros frecuentes** (`store_couriers`): el almacén guarda nombre, celular, vehículo y placa y los reutiliza. Al registrarlo declara contar con autorización del mensajero para compartir sus datos con el comprador (casilla obligatoria, Ley 1581).
- Los datos de contacto del mensajero se muestran al comprador solo mientras el envío está activo y hasta 72 h después de entregado; luego se ocultan en la respuesta.
- Cambiar de mensajero o corregir la guía antes de `DELIVERED` genera evento y notificación.

### 3.7 Comprador: seguimiento del envío

- **Transportadora**: logo y nombre, n.º de guía con «Copiar», botón «Rastrear en {transportadora}», teléfono de servicio al cliente del catálogo, línea de tiempo de estados (automática si está integrada), alerta de **novedad** (`EXCEPTION`: dirección errada, destinatario ausente) con instrucción «contacta al almacén».
- **Transportista independiente**: nombre, vehículo y placa, ventana de entrega, botones **Llamar** y **WhatsApp** (mensaje prellenado con el n.º de pedido), código de entrega que debe dar al recibir.
- Siempre: contacto del almacén (WhatsApp de la sucursal) como respaldo.

### 3.8 Vendedor: conectar transportadoras (nivel API)

1. Portal → Envíos y recogida → **Transportadoras**: lista del catálogo; cada una «Usar manualmente» (siempre disponible) o «Conectar» (si tiene adaptador).
2. «Conectar» pide las credenciales de la cuenta comercial del almacén (o del agregador elegido en T13), prueba la conexión y guarda cifrado. Nunca se devuelven al cliente; solo «conectada · últimos 4».
3. Dirección de origen por sucursal (ya existe) + contacto de bodega para recolección.
4. En una zona puede elegirse costo `CARRIER_RATE`: el checkout cotiza en tiempo real con la API (peso y dimensiones de los productos) con margen opcional del almacén (%). Si la API falla o tarda > 3 s se usa el precio de respaldo de la zona; sin respaldo, el envío no se ofrece.
5. Al registrar el envío en modo API: cotiza → el vendedor elige tarifa → se genera guía y rótulo PDF → imprime y entrega en recolección o punto. Anular guía permitido mientras la transportadora lo acepte.
6. Rastreo: webhook del proveedor cuando exista; si no, sondeo cada 2 h de envíos no terminales. Estados externos se mapean a `DISPATCHED`, `IN_TRANSIT`, `OUT_FOR_DELIVERY`, `DELIVERED`, `EXCEPTION`, `RETURNED`.

## 4. Contratos

### 4.1 Datos (aplicar en Supabase `autopartco-dev`; no escribir en el repo)

```sql
create table shipping_profiles (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references store(id),
  name varchar(60) not null,
  is_default boolean not null default false,
  handling_days int not null default 1 check (handling_days between 0 and 15),
  active boolean not null default true,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index ux_shipping_profiles_default on shipping_profiles(store_id) where is_default;

create table shipping_zones (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references shipping_profiles(id) on delete cascade,
  name varchar(60) not null,
  scope varchar(15) not null check (scope in ('NATIONAL','DEPARTMENTS','MUNICIPALITIES','RADIUS')),
  origin_branch_id uuid null references branches(id),           -- obligatorio si RADIUS
  radius_km numeric(6,1) null check (radius_km > 0 and radius_km <= 500),
  cost_type varchar(12) not null check (cost_type in ('FREE','FLAT','FREE_OVER','ON_DELIVERY')),
  price numeric(14,2) null check (price >= 0),
  free_over numeric(14,2) null check (free_over > 0),
  eta_min_days int not null, eta_max_days int not null check (eta_max_days >= eta_min_days),
  active boolean not null default true
);
create table shipping_zone_areas (
  zone_id uuid not null references shipping_zones(id) on delete cascade,
  department_code varchar(2) null, municipality_code varchar(5) null,
  check (num_nonnulls(department_code, municipality_code) = 1)
);

alter table products
  add column shipping_enabled boolean not null default true,
  add column pickup_enabled boolean not null default true,
  add column shipping_profile_id uuid null references shipping_profiles(id),
  add constraint ck_products_fulfillment check (shipping_enabled or pickup_enabled);

alter table branches
  add column pickup_enabled boolean not null default true,
  add column pickup_instructions varchar(300) null,
  add column pickup_hold_days int not null default 5 check (pickup_hold_days between 1 and 15);

alter table sales   -- fulfillment_type (SHIPPING | STORE_PICKUP) ya existe y se reutiliza
  add column shipping_vat numeric(14,2) null,
  add column shipping_zone_id uuid null references shipping_zones(id),
  add column shipping_cost_type varchar(12) null,
  add column shipping_eta_min_days int null, add column shipping_eta_max_days int null,
  add column pickup_code_hash varchar(100) null,
  add column pickup_authorized_name varchar(120) null,
  add column ready_for_pickup_at timestamptz null,
  add column pickup_deadline timestamptz null,
  add column picked_up_at timestamptz null,
  add column pickup_failed_attempts int not null default 0,
  add column pickup_locked_until timestamptz null;
-- order_addresses pasa a opcional cuando todas las ventas son PICKUP.
-- Nuevo estado de venta: ('READY_FOR_PICKUP','Listo para recoger'); motivo de cancelación NOT_PICKED_UP.

-- Transportadoras
create table carriers (
  code varchar(30) primary key,              -- SERVIENTREGA, COORDINADORA, ENVIA, INTERRAPIDISIMO, TCC, DEPRISA, SPN_472
  name varchar(60) not null,
  logo_url varchar(500) null,
  tracking_url_template varchar(300) null,   -- con {tracking}; null = solo página de rastreo
  tracking_page_url varchar(300) null,
  customer_service_phone varchar(30) null,
  tracking_pattern varchar(100) null,        -- regex opcional del n.º de guía
  api_adapter varchar(30) null,              -- null = solo manual
  active boolean not null default true
);
create table store_carrier_accounts (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references store(id),
  carrier_code varchar(30) not null references carriers(code),
  credentials_ciphertext bytea not null,     -- AES-GCM, clave en .env (CARRIER_CREDENTIALS_KEY)
  credentials_hint varchar(8) null,
  status varchar(12) not null default 'ACTIVE' check (status in ('ACTIVE','INVALID','DISABLED')),
  last_checked_at timestamptz null,
  unique (store_id, carrier_code)
);
create table store_couriers (
  id uuid primary key default gen_random_uuid(),
  store_id uuid not null references store(id),
  full_name varchar(120) not null,
  phone varchar(20) not null,
  vehicle_type varchar(10) not null check (vehicle_type in ('MOTO','CAR','VAN','TRUCK','BICYCLE')),
  plate varchar(10) null,
  consent_declared_at timestamptz not null,
  active boolean not null default true
);

alter table shipping_zones drop constraint shipping_zones_cost_type_check,
  add constraint shipping_zones_cost_type_check check (cost_type in ('FREE','FLAT','FREE_OVER','ON_DELIVERY','CARRIER_RATE')),
  add column carrier_code varchar(30) null references carriers(code),   -- obligatorio si CARRIER_RATE
  add column markup_percent numeric(5,2) null check (markup_percent between 0 and 100);

alter table shipments
  alter column carrier drop not null, alter column tracking_number drop not null,
  add column mode varchar(12) not null default 'CARRIER' check (mode in ('CARRIER','CARRIER_API','OTHER','COURIER')),
  add column carrier_code varchar(30) null references carriers(code),
  add column service_level varchar(20) null,
  add column tracking_url varchar(500) null,
  add column packages int null check (packages > 0),
  add column weight_kg numeric(8,3) null,
  add column declared_value numeric(14,2) null,
  add column carrier_cost numeric(14,2) null,               -- interno
  add column freight_on_delivery boolean not null default false,
  add column freight_on_delivery_amount numeric(14,2) null,
  add column label_url varchar(500) null, add column guide_file_url varchar(500) null,
  add column external_id varchar(100) null,
  add column courier_id uuid null references store_couriers(id),
  add column courier_name varchar(120) null, add column courier_phone varchar(20) null,
  add column courier_vehicle varchar(10) null, add column courier_plate varchar(10) null,
  add column delivery_window_start timestamptz null, add column delivery_window_end timestamptz null,
  add column delivery_code_hash varchar(100) null,
  add column delivery_proof_url varchar(500) null,
  add column last_synced_at timestamptz null;
-- shipment_statuses: ('EXCEPTION','Novedad'), ('RETURNED','Devuelto'). shipment_events + external_code, location.
-- Filas antiguas: mode = 'OTHER' con carrier/tracking existentes.
```

### 4.2 Backend (`core/fulfillment`)

```java
public record CoverageScope(Scope scope, Set<String> departments, Set<String> municipalities,
                            UUID originBranchId, BigDecimal radiusKm) {}
public record Destination(String municipalityCode, String departmentCode, Double lat, Double lng) {}

public interface CoverageMatcher {          // puro, sin BD; distancia haversine
    boolean covers(CoverageScope scope, GeoPoint origin, Destination dest);
}

public record ShippingQuote(boolean available, UUID zoneId, CostType costType,
                            BigDecimal chargedCost,      // lo que se cobra en el checkout (0 si FREE/ON_DELIVERY)
                            BigDecimal estimatedOnDelivery, int etaMinDays, int etaMaxDays,
                            String unavailableReason) {}

public interface ShippingQuoter {
    /** Una venta = una sucursal. Perfil por línea; si difieren, gana el costo mayor; FREE_OVER sobre el subtotal de la venta. */
    ShippingQuote quote(UUID branchId, List<QuoteLine> lines, BigDecimal saleSubtotal, Destination dest);
}
```

Reglas: zona elegida = la más específica que cubre (RADIUS > MUNICIPALITIES > DEPARTMENTS > NATIONAL); empate → menor costo. Sin zona → `available=false`, `reason=NOT_COVERED`. `CARRIER_RATE` delega en `CarrierGateway.quote` (resultado en caché 15 min por origen, destino y paquete; tiempo máximo 3 s; respaldo `price` de la zona).

```java
// core/fulfillment/carrier
public interface CarrierGateway {                    // un adaptador por proveedor (o agregador)
    String adapter();
    void verify(CarrierCredentials credentials);    // lanza CarrierAuthException
    List<CarrierRate> quote(CarrierCredentials c, Parcel parcel, Address origin, Address destination);
    CreatedShipment create(CarrierCredentials c, CarrierRate rate, Parcel parcel, Party sender, Party recipient,
                           BigDecimal declaredValue, String reference);   // guía, rótulo PDF, externalId
    void cancel(CarrierCredentials c, String externalId);
    List<TrackingEvent> track(CarrierCredentials c, String externalId);
    Optional<TrackingEvent> parseWebhook(HttpHeaders headers, byte[] body);  // verifica firma
}
public record Parcel(int packages, BigDecimal weightKg, BigDecimal lengthCm, BigDecimal widthCm, BigDecimal heightCm) {}
public record CarrierRate(String carrierCode, String serviceLevel, BigDecimal price, int etaMinDays, int etaMaxDays, String rateToken) {}
public record TrackingEvent(String externalCode, ShipmentStatus mapped, String description, String location, OffsetDateTime at) {}
```

`CarrierCredentials` solo se descifra dentro de `core/fulfillment/carrier`; no se registra en logs ni auditoría.

### 4.3 Endpoints

| Método y ruta | Cuerpo / parámetros | Respuesta |
|---|---|---|
| `GET /api/v1/marketplace/products/{id}/fulfillment` | `branchId`, `municipalityCode?`, `lat?`, `lng?` | `{ shipping: ShippingQuote\|null, pickup: {available, branch{id,name,address,openingHours,lat,lng}, readyInDays} \| null }` |
| `POST /api/v1/marketplace/checkout/options` (amplía el actual) | `+ addressId?`, `+ fulfillment[{branchId, method}]` | por venta: `{branchId, methods:[SHIPPING,PICKUP], selected, quote, pickupBranch}` + totales |
| `POST /api/v1/marketplace/orders` | `PlaceOrderRequest` + `fulfillment[{branchId, method, authorizedName?}]`; `addressId` opcional si todo es PICKUP | 409 `SHIPPING_NOT_COVERED`, `PICKUP_NOT_AVAILABLE`, `ADDRESS_REQUIRED` |
| `GET/POST/PUT/DELETE /api/v1/store/shipping-profiles[/{id}]` | perfil con `zones[]` (cada una con `areas[]`) | perfil; 409 `PROFILE_IN_USE` al borrar uno asignado |
| `PUT /api/v1/store/branches/{id}/pickup` | `{enabled, instructions, holdDays}` | sucursal |
| `PATCH /api/v1/store/products/bulk-fulfillment` | `{productIds[], shippingEnabled?, pickupEnabled?, shippingProfileId?}` | `{updated}` |
| `POST /api/v1/store/sales/{id}/ready-for-pickup` | — | `SaleDetailResponse` (genera código, notifica) |
| `POST /api/v1/store/sales/{id}/pickup` | `{code}` | `SaleDetailResponse`; 422 `PICKUP_CODE_INVALID`, 429 `PICKUP_LOCKED` |
| `GET /api/v1/me/orders/{id}` (amplía) | — | por venta: `fulfillmentMethod`, `pickup{code, qr, deadline, branch, authorizedName}` (código solo al dueño) |
| `GET /api/v1/marketplace/carriers` | — | catálogo público (code, name, logo, trackingPageUrl, customerServicePhone) |
| `GET /api/v1/store/carrier-accounts` · `PUT /api/v1/store/carrier-accounts/{carrierCode}` · `DELETE …` | `{credentials:{…}}` (campos según adaptador) | `{carrierCode, status, hint, lastCheckedAt}`; 422 `CARRIER_AUTH_FAILED` |
| `GET/POST/PUT/DELETE /api/v1/store/couriers[/{id}]` | `{fullName, phone, vehicleType, plate?, consent:true}` | mensajero |
| `POST /api/v1/store/sales/{id}/shipment/quote` | `{carrierCode?, parcel}` | `CarrierRate[]`; 503 `CARRIER_UNAVAILABLE` |
| `POST /api/v1/store/sales/{id}/shipment` (reemplaza contrato actual) | `ShipmentCreateRequest` por `mode` (abajo) | `SaleDetailResponse` |
| `PUT /api/v1/store/sales/{id}/shipment` | mismos campos, antes de `DELIVERED` | `SaleDetailResponse` |
| `POST /api/v1/store/sales/{id}/shipment/cancel-label` | — | 409 `LABEL_NOT_CANCELLABLE` |
| `POST /api/v1/store/sales/{id}/shipment/deliver` | `{code}` o `{proofUrl}` (solo `COURIER`) | `SaleDetailResponse`; 422/429 como retiro |
| `POST /api/v1/webhooks/carriers/{adapter}` | cuerpo del proveedor | 204; 401 si la firma no valida; idempotente por `external_code`+`at` |

`ShipmentCreateRequest` (unión discriminada por `mode`):

```json
{ "mode": "CARRIER", "carrierCode": "SERVIENTREGA", "serviceLevel": "STANDARD", "trackingNumber": "…",
  "parcel": {"packages":1,"weightKg":2.5}, "declaredValue": 180000, "shippedAt": "2026-12-05",
  "carrierCost": 14000, "freightOnDelivery": false, "guideFileUrl": null }
{ "mode": "CARRIER_API", "rateToken": "…", "parcel": {…}, "declaredValue": 180000 }
{ "mode": "OTHER", "carrierName": "Transportes X", "trackingNumber": "…", "trackingUrl": "https://…", "customerServicePhone": "…" }
{ "mode": "COURIER", "courierId": "uuid" | null, "courier": {"fullName":"…","phone":"+57…","vehicleType":"MOTO","plate":"ABC12D","consent":true},
  "deliveryWindow": {"start":"…","end":"…"}, "freightOnDeliveryAmount": 8000, "carrierCost": 8000 }
```

Respuesta al comprador (`BuyerOrderResponse.Shipment`): `mode`, `carrier{code,name,logoUrl,customerServicePhone}`, `trackingNumber`, `trackingUrl`, `status`, `events[]`, `eta`, `freightOnDelivery{amount}`, `courier{name,phone,whatsappUrl,vehicleType,plate,window}` (null tras 72 h de entregado), `deliveryCode` (solo `COURIER`). La respuesta del portal nunca incluye `deliveryCode`.

Estados de venta: `PREPARING → READY_FOR_PICKUP → DELIVERED` (solo PICKUP); `PREPARING → SHIPPED` sigue solo para SHIPPING.

## 5. Decisiones

| Decisión | Motivo | Descartado |
|---|---|---|
| Perfiles de envío del almacén asignados a productos | Se configura una vez; excepciones por perfil | Reglas por producto (inmanejable con miles de SKU) |
| Cotización por venta (sucursal), costo mayor si hay perfiles mezclados | Un paquete por sucursal; simple y predecible | Suma por línea (sobrecobra) |
| `ON_DELIVERY` no se cobra en Wompi | Práctica común en Colombia (flete contraentrega); evita conciliar fletes | Cobrar estimado y ajustar después |
| Zonas sobre DIVIPOLA + radio | Datos ya existentes en `geo_municipalities`; radio para domicilios urbanos | Polígonos dibujados (costoso de editar y validar) |
| Código de retiro hasheado, intentos limitados | Evita entregas a terceros y fuerza bruta | Mostrar el código al vendedor |
| Formulario de envío según quién transporta | Pide solo lo útil en cada caso y da al comprador cómo rastrear o a quién llamar | Mantener texto libre |
| Catálogo de transportadoras en BD (no enum) | Agregar o corregir enlaces sin desplegar | Enum en código |
| Integración con la cuenta propia del almacén | Sin riesgo financiero para Autopartco ni facturación de fletes | Cuenta única de Autopartco (fase 2, requiere liquidación y facturación) |
| Interfaz `CarrierGateway` + adaptador por proveedor o agregador | El proveedor concreto se decide en T13 sin cambiar el núcleo | Llamar APIs directamente desde el caso de uso |
| Webhook + sondeo de respaldo | No todas las transportadoras envían eventos | Solo sondeo (lento) o solo webhook (incompleto) |
| Contacto del mensajero visible por tiempo limitado y con consentimiento declarado | Ley 1581, datos mínimos | Mostrarlo siempre |

## 6. Tareas

Orden v5.0: T1 → T3 → (T4, T5, T6) → T8–T10 → T18 → T17 (parcial). Orden v5.1: T12 → T13 → T14 → T15 → T16 → T17. Cada tarea se ejecuta en un chat nuevo leyendo este archivo (`docs/architecture/PLAN-envios-recogida-transportadoras.md`) y `AGENTS.md`.

**T1 — Esquema de envío y recogida** · Sonnet · `database`
Aplicar en Supabase `autopartco-dev` las sentencias de §4.1 para `shipping_*`, `products` (modalidades), `branches`, `sales` (sin `fulfillment_method`: se usa `fulfillment_type`), estado `READY_FOR_PICKUP` y motivo `NOT_PICKED_UP`; `order_addresses` opcional para pedidos solo PICKUP. Datos existentes: perfil «General» por almacén con zona `NATIONAL` `ON_DELIVERY` solo si el almacén tiene ventas previas (si no, sin zonas). No escribir SQL en el repo.
Aceptación: `list_tables` muestra columnas y checks; insertar zona `RADIUS` sin `origin_branch_id` falla; `ck_products_fulfillment` rechaza ambos en `false`.

**T3 — Núcleo `core/fulfillment`** · Opus · `backend`
Archivos: `backend/src/main/java/com/autopartco/backend/core/fulfillment/**` (+`package-info.java` con límites del módulo), pruebas en `backend/src/test/.../core/fulfillment/`. Implementar `CoverageMatcher`, `ShippingQuoter` y repositorio de perfiles según §4.2 y reglas de prioridad.
Aceptación: `-Dtest=CoverageMatcherTest,ShippingQuoterTest` cubre: radio dentro/fuera, municipio gana a departamento, `FREE_OVER` por debajo y encima del umbral, perfiles mezclados → mayor costo, sin cobertura → `NOT_COVERED`, `ON_DELIVERY` con `chargedCost=0`.

**T4 — API de configuración del vendedor** · Sonnet · `backend`
Archivos: `storesuite/store/ShippingProfilesController.java` y DTO, `storesuite/branches` (recogida), `storesuite/products` (bulk y campos en crear/editar), `core/catalog/PublicationIssue` + reglas de publicación de §3.1.6. Autorización por `store_id` del token (sin IDOR).
Aceptación: pruebas de controlador: CRUD de perfiles con zonas y áreas; 409 `PROFILE_IN_USE`; acceso a perfil de otro almacén → 404; publicar producto con envío y perfil sin zonas → issue `SHIPPING_PROFILE_EMPTY`.

**T5 — Cotización en ficha y checkout** · Sonnet · `backend`
Archivos: `marketplace/catalog/ProductFulfillmentController.java`, `marketplace/checkout/CheckoutOptions*.java`, `PlaceOrderRequest.java`, `PlaceMarketplaceOrder.java`, `core/order/NewOrder.java`, `core/order/OrderPlacement.java`. El servidor recotiza al crear el pedido y guarda método, zona, tipo de costo y ETA en `sales`; `shipping_cost` = `chargedCost`.
Aceptación: pruebas: pedido mixto (una venta SHIPPING, otra PICKUP); dirección fuera de cobertura → 409 `SHIPPING_NOT_COVERED`; todo PICKUP sin `addressId` → 201; total cobrado = subtotales + `chargedCost`; manipular el costo en el cliente no tiene efecto.

**T6 — Flujo de recogida** · Sonnet · `backend`
Archivos: `core/order/PickupService.java`, `SaleStatusService.java` (transiciones de §4.3), `storesuite/orders` (endpoints), `BuyerOrderQueries`/`BuyerOrderResponse` (datos de retiro), job de recordatorio y vencimiento, `OrderReceiptRenderer`.
Aceptación: pruebas: código de 6 dígitos guardado solo como hash; código correcto → `DELIVERED` y `picked_up_at`; 5 fallos → 429 hasta `pickup_locked_until`; `ready-for-pickup` en venta SHIPPING → 409; el código no aparece en respuestas del portal.

**T8 — Portal: envíos, recogida y producto** · Sonnet · `frontend`
Archivos: `frontend/src/features/portal/**` (página «Envíos y recogida», `ZoneEditor` con multiselección DIVIPOLA y radio en mapa usando `features/location`, sección «Entrega» del formulario de producto, acción masiva), `features/fulfillment/**`. Seguir `docs/design/AUTOPARTCO_DESIGN_SYSTEM.md` (§17, §20.15, §21).
Aceptación: crear perfil con zonas de los cuatro alcances y guardarlo; validaciones en línea (precio requerido en `FLAT`, umbral en `FREE_OVER`); `npm run build` y `npm run lint` sin errores.

**T9 — Comprador: ficha, carrito, checkout y pedido** · Sonnet · `frontend`
Archivos: ficha de producto, carrito, `features/checkout/**`, `mis-pedidos`, `features/fulfillment/DeliveryOptions.tsx`, `PickupCode.tsx` (código + QR). Textos de §3.2–3.3.
Aceptación: con área elegida la ficha muestra costo/ETA o «No envía a tu zona»; el checkout oculta la dirección si todo es recogida; cambio de dirección recotiza; pedido con recogida muestra código, QR, horario, «Cómo llegar» y fecha límite; build y lint limpios.

**T10 — Portal: ventas con recogida** · Haiku · `frontend`
Archivos: detalle de venta del portal. Botones «Marcar lista para recoger» y «Entregar» (diálogo con código, mensajes de 422/429).
Aceptación: acciones visibles solo en ventas PICKUP en el estado correcto; errores mostrados con el texto del backend.

**T12 — Esquema de transportadoras y envío replanteado** · Sonnet · `database`
Aplicar en Supabase el bloque «Transportadoras» de §4.1. Cargar `carriers` con Servientrega, Coordinadora, Envia, Interrapidísimo, TCC, Deprisa y 4-72, con `tracking_page_url` y `customer_service_phone` verificados en el sitio oficial de cada una (`tracking_url_template` solo si la página acepta la guía en la URL). Migrar `shipments` existentes a `mode='OTHER'`.
Aceptación: 7 filas en `carriers` con URL abiertas y comprobadas; `shipments` antiguos conservan carrier y guía; estados `EXCEPTION`/`RETURNED` presentes.

**T13 — Investigación y ADR de integración** · Opus · `arquitecto`
Comparar API directa de cada transportadora frente a agregadores con cobertura en Colombia (cotización, guía, rótulo, rastreo, webhooks, sandbox, autenticación, requisitos de contrato y costo). Elegir el primer adaptador (uno que cubra varias transportadoras si es posible) y escribir `docs/adr/0005-integracion-transportadoras.md` con el mapeo de estados externos a §3.8.6 y los campos de credenciales. Crear cuentas o sandbox requiere autorización del usuario.
Aceptación: ADR con tabla comparativa, decisión, campos de credenciales y mapeo de estados; sin código.

**T14 — Envío replanteado y mensajeros (backend)** · Sonnet · `backend`
Archivos: `core/order/ShipmentService.java`, `ShipmentCreateRequest.java` (unión por `mode`, §4.3), `SaleDetailResponse`, `BuyerOrderResponse`, `BuyerOrderQueries`, `storesuite/orders` (crear, editar, entregar), `storesuite/store/CouriersController.java`, `marketplace/catalog/CarriersController.java`, peso y dimensiones en crear/editar producto. Código de entrega para `COURIER` reutilizando el mecanismo de T6.
Aceptación: pruebas `-Dtest=ShipmentServiceTest,ShipmentCreateRequestTest`: cada `mode` valida sus obligatorios; guía con formato inválido según `tracking_pattern` → 422; `trackingUrl` se arma con la plantilla; datos del mensajero ausentes en la respuesta del comprador 72 h después de `DELIVERED`; `deliveryCode` nunca en el portal; mensajero de otro almacén → 404.

**T15 — Integración por API** · Opus · `backend`
Requiere T13. Archivos: `core/fulfillment/carrier/**` (`CarrierGateway`, adaptador elegido, `CarrierCredentials` cifradas con `SecretBox` (propósito `carrier`) de v3.0, `CarrierTrackingSync` cada 2 h), `CarrierWebhookController`, `storesuite/store/CarrierAccountsController.java`, cotización `CARRIER_RATE` en `ShippingQuoter`, endpoints quote/cancel-label. 
Aceptación: pruebas con el adaptador simulado (`-Dtest=CarrierRateQuoteTest,CarrierWebhookTest,CarrierCredentialsTest`): credenciales nunca en respuestas ni logs; timeout > 3 s usa el precio de respaldo; webhook con firma inválida → 401; evento repetido no duplica `shipment_events`; `DELIVERED` externo pasa la venta a `DELIVERED`. Prueba manual en sandbox documentada en el PR.

**T16 — UI de envío replanteado y transportadoras** · Sonnet · `frontend`
Archivos: portal (formulario «Registrar envío» por modo según §3.6, mensajeros frecuentes, pestaña Transportadoras con conectar/probar, peso y dimensiones en el producto, impresión de rótulo), `mis-pedidos` (seguimiento de §3.7 con Rastrear, Copiar guía, Llamar, WhatsApp, código de entrega, alerta de novedad). Diseño según `docs/design/AUTOPARTCO_DESIGN_SYSTEM.md`.
Aceptación: el formulario muestra solo los campos del modo elegido; el modo API cotiza, permite elegir tarifa y abre el rótulo; el comprador ve el bloque correcto para cada modo; build y lint limpios.

**T17 — QA y seguridad** · Opus · `qa-seguridad`
Revisar solo el diff de T3–T6, T14–T16 y T18: IDOR en perfiles/ventas/citas/mensajeros/cuentas de transportadora, recálculo de precios en servidor, fuerza bruta de códigos de retiro y entrega, exposición de dirección/teléfono del comprador y del mensajero (Ley 1581), costo `ON_DELIVERY` nunca sumado al cobro Wompi, cifrado y no exposición de credenciales, firma e idempotencia del webhook, SSRF en `trackingUrl` y `guideFileUrl`. Ejecutar las clases de prueba nombradas en T3–T6, T14 y T15 con `-Dtest=`.
Aceptación: informe con hallazgos clasificados; cero hallazgos críticos abiertos.

## 7. Riesgos y puntos a verificar

- Direcciones sin `municipality_code` o sin coordenadas: la cotización por radio necesita lat/lng; sin ellas solo aplican zonas DIVIPOLA (mostrar «completa tu dirección»).
- Carritos en curso al desplegar: `checkout/options` debe aceptar ausencia de `fulfillment` (defecto SHIPPING si está disponible, si no PICKUP).
- Almacenes sin zonas tras T1 dejarán de vender con envío: avisar en el portal y en el correo de lanzamiento antes de activar la validación de publicación.
- Reembolsos por `NOT_PICKED_UP`: confirmar que el flujo de cancelación con Wompi existente cubre ventas ya pagadas.
- APIs de transportadoras: suelen exigir contrato comercial o cuenta corporativa; algunos almacenes no la tendrán. El modo manual con catálogo debe quedar completo aunque T15 se retrase.
- Enlaces de rastreo: las páginas oficiales cambian; revisar el catálogo periódicamente y, si no aceptan la guía en la URL, mostrar «Copiar guía» + página de rastreo.
- `CARRIER_RATE` depende de peso y dimensiones: productos sin ellos no pueden cotizarse por API (usar precio de respaldo y avisar en el portal).
- Rotación de claves: la cubre la versión de clave de `SecretBox` (v3.0).
- Índice de búsqueda: decidir si `search_products` incorpora «envío gratis a mi ciudad» como filtro (fuera de este plan; anotar en backlog).

**T18 — Cobertura en ficha y checkout (fase 2 de cobertura progresiva)** · Sonnet · `backend` → `frontend`
Archivos: `ProductFulfillmentController`, ficha y checkout. Textos «Este almacén envía a {lugar}» / «Solo recogida en {ciudad}, a {km} km» con `CoverageMatcher` y `ShippingQuoter`.
Aceptación: con un área sin cobertura de envío la ficha muestra la alternativa de recogida y su distancia; recorrido en local sin errores de consola.
