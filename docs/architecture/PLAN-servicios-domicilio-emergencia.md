# PLAN — Servicios mecánicos a domicilio y emergencias en vía

Versiones: **v5.2.0** (servicios a domicilio programados + órdenes de trabajo) y **v7.1.0** (emergencias en vivo con despacho y seguimiento; requiere las apps de v7.0). Índice general: `PLAN-MAESTRO-v3-v7.md`.
Origen: §3.5, T2, T7 y T11 de `PLAN-envios-recogida-transportadoras.md`, que se retiran de ese plan y se amplían aquí. Secuencia: `database` → `backend` → `frontend` → `qa-seguridad`.

## 1. Objetivo y alcance

Hoy un servicio solo se agenda en la sede (`store_services`, `core/booking`). Objetivo: que el cliente **reciba el servicio donde está**, programado o de urgencia, con precio claro, técnico verificado, seguimiento, pago y garantía; y que el taller lo gestione con **órdenes de trabajo** que también sirven en la sede y alimentan el ERP.

Entra (v5.2, web):
1. Servicio en sede, a domicilio o ambos; cobertura por radio o municipios; tarifa de visita; modelo de precio (fijo, desde, por km, a cotizar); duración y **capacidad** (técnicos móviles en paralelo).
2. **Técnicos** del proveedor (`service_technicians`): habilidades, vehículo, documentos con vencimiento y verificación.
3. **Técnico independiente**: alta simplificada como proveedor persona natural (cédula, RUT opcional) que opera sin productos.
4. Agenda a domicilio con franjas que consideran el desplazamiento; dirección y vehículo del cliente.
5. **Orden de trabajo (OT)**: checklist, fotos antes y después, diagnóstico, presupuesto por líneas (mano de obra + repuestos del inventario, con reserva de stock), aprobación del cliente, cierre con garantía del servicio. La misma OT se usa en la sede.
6. **Pago**: en línea (Wompi, por el ledger de v4.1) o en sitio (efectivo, datáfono, QR) registrado en la OT; comisión por plan sobre servicios reservados en el marketplace (0 % con clientes propios).
7. Cancelación con política del proveedor; reseñas de servicios sobre citas completadas.

Entra (v7.1, apps):
8. **Emergencias**: grúa, batería, llanta, combustible, cerrajería, mecánico en sitio, eléctrico (autos y motos).
9. **Despacho en oleadas** a técnicos disponibles cercanos; el primero que acepta gana.
10. **Seguimiento en vivo** del técnico (posición y ETA), estados, PIN de inicio, compartir viaje, botón 123.
11. Precio estimado cerrado antes de confirmar; ajustes en sitio solo con aprobación del cliente en la OT.

No entra: flota propia de Autopartco, convenios con aseguradoras (posterior), llamadas enmascaradas, rutas óptimas con varios destinos, nómina de técnicos.

## 2. Componentes

| Capa | Componente | Responsabilidad |
|---|---|---|
| BD | `store_services` (+modalidad, cobertura, tarifas, capacidad, urgencia) | Configuración del servicio |
| BD | `service_technicians`, `technician_documents`, `technician_presence` | Técnicos, verificación y disponibilidad |
| BD | `service_bookings` (+domicilio, urgencia, PIN, pago) | Una cita o urgencia = un trabajo |
| BD | `work_orders`, `work_order_lines`, `work_order_media`, `work_order_checklists` | OT en sede y a domicilio |
| BD | `dispatch_offers` | Ofertas de urgencia por técnico y oleada |
| backend | `core/booking`: `HomeServiceRules`, `HomeAvailability`, `BookingPayments` | Cobertura (usa `CoverageMatcher` de v5.0), franjas y pago |
| backend | `core/workorder` (nuevo) | OT, presupuesto, aprobación, cierre, reserva de repuestos (`core/inventory`) |
| backend | `core/dispatch` (nuevo, v7.1): `DispatchService`, `TechnicianGeoIndex`, `EtaEstimator`, `JobStream` | Oleadas, índice geográfico en memoria, ETA, flujo SSE |
| backend | `operations/storeverification` (amplía) | Cola de verificación de técnicos y documentos |
| frontend | `features/services/**` | Elegir sede o domicilio, agendar, pedir ayuda, seguimiento, aprobar presupuesto |
| frontend | portal: servicios, técnicos, agenda móvil, OT, bandeja de urgencias | Proveedor |
| app (v7.0) | modo técnico | Turno, ubicación, ofertas con sonido, OT en sitio con cámara |

## 3. Procesos

### 3.1 Programado a domicilio (v5.2)

1. Cliente en `/servicio/:id` elige «A domicilio» si su dirección está cubierta; ve precio del servicio + visita (+ repuestos sugeridos del inventario del proveedor, opcional).
2. Elige franja: `HomeAvailability` calcula franjas por técnico disponible con colchón de desplazamiento (distancia desde la cita anterior ÷ 25 km/h).
3. Paga en línea (opcional según el proveedor) o elige pago en sitio.
4. El proveedor confirma, propone otra hora o rechaza (flujo actual). Al confirmar se crea la OT y se asigna un técnico.
5. En sitio: el técnico abre la OT, checklist y fotos; si hay hallazgos, agrega líneas → el cliente aprueba desde su cuenta (o firma en el dispositivo del técnico si no tiene sesión).
6. Cierre: fotos finales, garantía (días/km), cobro; recibo al cliente; desde v6.0 factura electrónica desde la OT.

### 3.2 Emergencia (v7.1)

1. Cliente pulsa **Pedir ayuda ahora**: ubicación (GPS o dirección), tipo de problema, vehículo/placa, destino si es grúa. Ve precio estimado (tarifa del proveedor más cercano o rango de la zona) y confirma.
2. `DispatchService` arma candidatos: técnicos `AVAILABLE`, con la categoría, cobertura del punto y documentos vigentes; orden por ETA estimada y calificación.
3. **Oleada 1**: 3 técnicos a la vez, 60 s. **Oleada 2**: siguientes 5, 60 s. Primera aceptación gana (`UPDATE … WHERE status='REQUESTED'`). A los 5 min sin aceptación: `EXPIRED` y se ofrecen opciones (programar, lista de proveedores con llamada).
4. Estados: `REQUESTED → ACCEPTED → EN_ROUTE → ON_SITE → IN_PROGRESS → COMPLETED`; además `CANCELLED`, `EXPIRED`, `NO_SHOW`.
5. Al llegar, el cliente da su **PIN de 4 dígitos** al técnico; sin PIN no inicia la OT (evita suplantación).
6. Seguimiento: posición del técnico cada 10 s en camino; el cliente lo ve en el mapa con ETA; puede **compartir el seguimiento** con un contacto (enlace temporal) y tiene **llamar al 123** siempre visible.
7. Pago al cerrar (Wompi en la app o efectivo registrado). Cancelación libre hasta `EN_ROUTE`; después, tarifa de desplazamiento si el proveedor la definió.

## 4. Contratos

### 4.1 BD (Supabase; no se escribe SQL en el repo)

```sql
alter table store_services
  add column service_mode varchar(10) not null default 'AT_BRANCH' check (service_mode in ('AT_BRANCH','AT_HOME','BOTH')),
  add column coverage_radius_km numeric(6,1), add column visit_fee_type varchar(10) check (visit_fee_type in ('FREE','FLAT','INCLUDED','QUOTE')),
  add column visit_fee numeric(14,2), add column pricing_model varchar(8) not null default 'FROM' check (pricing_model in ('FIXED','FROM','PER_KM','QUOTE')),
  add column price_per_km numeric(14,2), add column duration_minutes int, add column mobile_capacity int not null default 1,
  add column online_payment varchar(10) not null default 'OPTIONAL' check (online_payment in ('NONE','OPTIONAL','REQUIRED')),
  add column cancel_free_hours int not null default 2, add column late_cancel_fee numeric(14,2),
  add column urgent boolean not null default false, add column urgent_24h boolean not null default false;
create table service_zone_areas (service_id uuid references store_services(id) on delete cascade, municipality_code varchar(5),
  primary key (service_id, municipality_code));
-- category check: + TOWING, BATTERY, TIRE, FUEL, LOCKSMITH, MOBILE_MECHANICS, ELECTRICAL, MOBILE_WASH

create table service_technicians (id uuid pk, store_id uuid fk, staff_account_id uuid null, full_name varchar(120),
  doc_type varchar(5), doc_number_enc bytea, phone varchar(20), photo_path varchar(300),
  categories text[] not null, vehicle_type varchar(10), plate varchar(10), tow_capacity_kg int,
  status varchar(10) check (status in ('PENDING','VERIFIED','SUSPENDED')), rating numeric(3,2), created_at timestamptz);
create table technician_documents (id uuid pk, technician_id uuid fk,
  kind varchar(15) check (kind in ('ID','DRIVER_LICENSE','SOAT','RTM','RC_POLICY','TOW_PERMIT')),
  file_path varchar(300), expires_on date, verified_at timestamptz, verified_by uuid);
create table technician_presence (technician_id uuid pk, available boolean, lat numeric(9,6), lng numeric(9,6),
  updated_at timestamptz);   -- persistencia cada 60 s solo para recuperar el índice en memoria tras reinicio

alter table service_bookings
  add column location_type varchar(10) not null default 'AT_BRANCH' check (location_type in ('AT_BRANCH','AT_HOME','ROADSIDE')),
  add column urgent boolean not null default false, add column technician_id uuid null references service_technicians(id),
  add column address_line varchar(200), add column municipality_code varchar(5), add column latitude numeric(9,6), add column longitude numeric(9,6),
  add column destination_line varchar(200), add column destination_latitude numeric(9,6), add column destination_longitude numeric(9,6),
  add column problem_type varchar(20), add column quoted_price numeric(14,2), add column eta_minutes int,
  add column start_pin_hash varchar(100), add column share_token uuid, add column share_expires_at timestamptz,
  add column payment_mode varchar(10) check (payment_mode in ('ONLINE','ON_SITE')), add column order_id uuid null;
-- BookingStatus + ACCEPTED, EN_ROUTE, ON_SITE, IN_PROGRESS, NO_SHOW (los tres primeros solo con location_type <> 'AT_BRANCH')

create table work_orders (id uuid pk, store_id uuid fk, branch_id uuid fk, booking_id uuid null, number bigint,
  customer_id uuid, vehicle jsonb, odometer_km int, status varchar(12) check (status in ('OPEN','QUOTED','APPROVED','IN_PROGRESS','DONE','CLOSED','CANCELLED')),
  diagnosis text, warranty_days int, warranty_km int, approved_at timestamptz, approved_via varchar(10), closed_at timestamptz,
  subtotal numeric(14,2), tax numeric(14,2), total numeric(14,2), invoice_id uuid null);
create table work_order_lines (id uuid pk, work_order_id uuid fk, kind varchar(8) check (kind in ('LABOR','PART','FEE')),
  product_id uuid null, inventory_id uuid null, description varchar(200), units numeric(10,2), unit_price numeric(14,2),
  vat_rate numeric(5,2), approved boolean default false);
create table work_order_media (id uuid pk, work_order_id uuid fk, stage varchar(8) check (stage in ('BEFORE','AFTER','EVIDENCE')), file_path varchar(300));
create table work_order_checklists (work_order_id uuid fk, item varchar(80), result varchar(10), note varchar(200));

create table dispatch_offers (booking_id uuid fk, technician_id uuid fk, wave smallint, offered_at timestamptz,
  responded_at timestamptz, response varchar(8) check (response in ('ACCEPTED','REJECTED','TIMEOUT','LOST')),
  primary key (booking_id, technician_id));
```

### 4.2 Backend

```java
// core/dispatch (v7.1)
public interface TechnicianGeoIndex {           // en memoria, celdas geohash de ~5 km; una instancia
    void upsert(UUID technicianId, GeoPoint p, Set<ServiceCategory> cats, boolean available);
    List<Candidate> near(GeoPoint p, ServiceCategory cat, double radiusKm, int limit);
}
public interface EtaEstimator { int minutes(GeoPoint from, GeoPoint to); }   // haversine × 1,4 ÷ 25 km/h; reemplazable por OSRM
public interface DispatchService {
    Booking request(EmergencyRequest r, UUID buyerId);       // crea REQUESTED y lanza la oleada 1
    void respond(UUID bookingId, UUID technicianId, boolean accept, Integer etaMinutes);
}
public interface JobStream { SseEmitter subscribe(UUID bookingId, Principal p); void publish(UUID bookingId, JobEvent e); }
// core/workorder
public interface WorkOrders {
    WorkOrder open(UUID bookingId);                         // o sin cita, en sede
    WorkOrder addLines(UUID id, List<LineRequest> lines);   // PART reserva stock
    WorkOrder requestApproval(UUID id);                     // notifica al cliente
    WorkOrder approve(UUID id, ApprovalProof proof);
    WorkOrder close(UUID id, CloseRequest r);               // libera reservas no usadas, descuenta usadas, cobra
}
```

### 4.3 Endpoints

| Método y ruta | Uso | Versión |
|---|---|---|
| `GET /api/v1/marketplace/services/{id}/home-availability?addressId&from&to` | Franjas a domicilio | v5.2 |
| `POST /api/v1/me/bookings` (amplía) | `+locationType`, `+addressId`, `+paymentMode`; 409 `SERVICE_NOT_COVERED` | v5.2 |
| `GET/POST/PUT /api/v1/store/technicians[/{id}]` · `POST …/{id}/documents` | Técnicos y documentos | v5.2 |
| `POST /api/v1/store/work-orders` · `PUT …/{id}/lines` · `POST …/{id}/request-approval` · `POST …/{id}/close` | OT | v5.2 |
| `GET /api/v1/me/work-orders/{id}` · `POST …/{id}/approve` | Cliente revisa y aprueba | v5.2 |
| `GET /api/v1/marketplace/services/emergency?lat&lng&category` | Disponibilidad y precio estimado | v7.1 |
| `POST /api/v1/me/emergencies` | Solicitud; respuesta con `bookingId`, `pin` (solo al cliente) | v7.1 |
| `GET /api/v1/me/emergencies/{id}/stream` (SSE) · `GET …/{id}` (respaldo, sondeo 10 s) | Seguimiento | v7.1 |
| `POST /api/v1/me/emergencies/{id}/share` | Enlace temporal de seguimiento | v7.1 |
| `PUT /api/v1/tech/presence` | `{available, lat, lng}` cada 30 s (10 s en camino) | v7.1 |
| `POST /api/v1/tech/offers/{bookingId}/respond` | `{accept, etaMinutes}`; 409 `OFFER_TAKEN` | v7.1 |
| `POST /api/v1/tech/jobs/{id}/status` · `POST …/{id}/start` (`{pin}`) | Estados y PIN | v7.1 |
| `GET /api/v1/track/{shareToken}` | Seguimiento público temporal (solo posición, ETA y estado) | v7.1 |

## 5. Decisiones

| Decisión | Motivo | Descartado |
|---|---|---|
| Una cita = un trabajo (`service_bookings`), con OT aparte | Reutiliza permisos, notificaciones y portal; la OT sirve también en la sede | Módulo de despacho separado de citas |
| Oleadas de 3 y 5 técnicos | Respuesta rápida sin inundar a todos | Uno por uno (lento) o todos a la vez (conflictos y desgaste) |
| Índice geográfico en memoria | Una instancia; cero consultas por cada ubicación | PostGIS con escritura cada 10 s (carga y latencia de BD) |
| SSE con respaldo de sondeo | Unidireccional, liviano en Spring MVC, se reconecta solo tras despliegues | WebSockets (más estado y complejidad) |
| ETA por distancia con factor urbano | Costo cero; suficiente para ordenar candidatos | API de rutas paga |
| PIN de inicio | Evita que llegue otra persona | Solo foto y placa |
| Ubicación del técnico guardada solo durante el trabajo (+24 h) | Ley 1581, datos mínimos | Histórico de recorridos |
| Pago en sitio con comisión al saldo | Los clientes de urgencias pagan como puedan | Exigir pago en línea |
| Emergencias después de las apps | Requiere push confiable y ubicación del técnico con la pantalla apagada | Solo web (las ofertas se perderían) |

## 6. Tareas

### v5.2 — Programado a domicilio y OT

**S1 — Esquema de servicios, técnicos y OT** · Sonnet · `database` — §4.1 salvo `dispatch_offers` y `technician_presence`. Aceptación: filas existentes `AT_BRANCH`/`FROM`; checks visibles; `get_advisors` limpio.

**S2 — Reglas a domicilio y franjas** · Opus · `backend` — `core/booking/HomeServiceRules`, `HomeAvailability`, `BookingRules`, uso de `CoverageMatcher` (v5.0). Aceptación: `-Dtest=HomeAvailabilityTest,HomeServiceRulesTest`: fuera de cobertura → 409; capacidad 2 permite 2 citas simultáneas; colchón de desplazamiento respetado; `PER_KM` calcula precio.

**S3 — Técnicos y verificación** · Sonnet · `backend` — `storesuite/services/technicians/**`, `operations/storeverification` (cola de documentos, vencimientos y recordatorio 15 días antes). Documento de identidad con `SecretBox`. Aceptación: técnico con documento vencido no recibe citas a domicilio; IDOR entre almacenes → 404.

**S4 — `core/workorder`** · Opus · `backend` — OT, reserva y consumo de repuestos (`core/inventory`), aprobación, cierre, impuestos con `core/tax`, pago en línea por el ledger (v4.1) o en sitio con comisión a `seller_receivable`. Aceptación: `-Dtest=WorkOrdersTest`: reserva al agregar repuesto, liberación al cancelar, descuento al cerrar; línea no aprobada no se cobra; totales iguales a `core/tax`.

**S5 — Contrato frontend** · Haiku · `arquitecto` — `docs/api/servicios-domicilio.md`.

**S6 — Cliente: domicilio, pago y aprobación** · Sonnet · `frontend` — selector sede/domicilio, franjas, resumen de precio, aprobación del presupuesto, reseña. Aceptación: sistema de diseño; recorrido completo en local.

**S7 — Portal: técnicos, agenda móvil y OT** · Sonnet · `frontend` — OT usable en celular (fotos con cámara, checklist, líneas con lector de código de barras de v3.1). Aceptación: OT completa desde un celular en local.

**S8 — QA** · Opus · `qa-seguridad` — dirección y teléfono visibles solo en citas activas; documentos privados; manipulación de precios y líneas aprobadas; IDOR.

### v7.1 — Emergencias en vivo

**S9 — Esquema de despacho** · Haiku · `database` — `dispatch_offers`, `technician_presence`, estados nuevos.

**S10 — `core/dispatch`** · Opus · `backend` — índice en memoria con recuperación desde `technician_presence`, oleadas con ShedLock y temporizadores, aceptación atómica, ETA, SSE, enlace compartido, PIN. Push por `NotificationPort` (FCM de v7.0, web push de v3.0). Aceptación: `-Dtest=DispatchServiceTest,TechnicianGeoIndexTest`: dos aceptaciones simultáneas → una gana y la otra recibe `OFFER_TAKEN`; sin respuesta → oleada 2 → `EXPIRED`; técnico con documentos vencidos excluido; sin PIN correcto no inicia; 5 PIN errados bloquean.

**S11 — App: modo técnico** · Sonnet · `frontend` (app de v7.0) — turno, ubicación en segundo plano solo con turno activo (aviso destacado), oferta con sonido y cuenta regresiva, navegación con Waze/Google Maps, OT en sitio.

**S12 — Cliente: pedir ayuda y seguimiento** · Sonnet · `frontend` — flujo de §3.2, mapa con posición y ETA (MapLibre ya existe), compartir, 123.

**S13 — Prueba de campo** · usuario — piloto en Cartagena con 3 proveedores: medir tiempo de aceptación, precisión de ETA y tasa de `EXPIRED` durante 2 semanas.

**S14 — QA** · Opus · `qa-seguridad` — enlaces compartidos (expiración, datos mínimos), carreras en aceptación, suplantación, ubicación fuera de turno, abuso de solicitudes falsas (límite por cuenta y teléfono verificado).

## 7. Riesgos

- Pocos proveedores disponibles de noche: mostrar disponibilidad real antes de pedir; `urgent_24h` destaca a quien la cubre.
- Precio en sitio distinto al estimado: todo cambio pasa por aprobación en la OT; reseña y disputa en `operations/disputes`.
- Pago en sitio no reportado: incentivos al pago en línea (garantía Autopartco solo con pago en línea) y control de calificaciones.
- Grúas: exigir licencia C2/C3, SOAT, RTM y póliza vigentes; Autopartco no es la empresa de transporte (términos).
- Batería del celular del técnico: ubicación cada 30 s en espera y 10 s solo en camino.
