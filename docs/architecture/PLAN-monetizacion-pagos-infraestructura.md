# PLAN — Monetización, movimiento de dinero, devoluciones e infraestructura

Versiones: **v4.0.0** (modelo comercial y suscripción), **v4.1.0** (dinero del marketplace: ventas, comisión y ledger), **v4.2.0** (pagos a almacenes, devoluciones y conciliación). Índice general: `PLAN-MAESTRO-v3-v7.md`.
Revisado 2026-12-07: **reemplaza el modelo anterior** (comisión de 8–12 % todo incluido + planes de 49.900–299.900). Mercado: Colombia (COP). Pasarela: Wompi (sandbox opera como producción en autopartco.co).

## 1. Objetivo y alcance

Entra: modelo de ingresos, planes y capacidades, cobro real de la suscripción, comisión por venta, flujo del dinero comprador → Autopartco → almacén con ledger, pagos por lotes, devoluciones, contracargos, facturación de Autopartco a los almacenes e infraestructura.

No entra: logística propia, crédito o anticipos, otros países, microservicios.

## 2. Mercado de referencia (verificar cifras antes de publicar precios)

| Competidor | Qué cobra | Fuente |
|---|---|---|
| Mercado Libre Colombia | 9–16 % (Clásica) o 13–20 % (Premium) + $2.500 por unidad hasta $30.000 y $4.000 por unidad entre $30.000 y $60.000 | [Ayuda Mercado Libre](https://www.mercadolibre.com.co/ayuda/Costos-de-vender-productos_1628) |
| Falabella Marketplace | Comisión por categoría + costos logísticos (no publica la tarifa de autopartes) | [Falabella](https://www.falabella.com.co/falabella-co/page/cuanto-cuesta-vender-en-falabella) |
| Tiendanube (tienda propia, sin tráfico) | $24.900–$149.900/mes + 2 % a 0,6 % por transacción | [Tiendanube](https://www.tiendanube.com/blog/precio-tiendanube/) |
| Shopify | USD 29–39/mes + pasarela | [Shopify](https://www.shopify.com/mx/precios) |
| Alegra (ERP) | Desde ~$74.900/mes con factura electrónica ilimitada (según su blog) | [Alegra](https://blog.alegra.com/colombia/alegra-vs-siigo-colombia/) |
| Siigo (ERP) | Por cotización; terceros citan ~$191.000/mes + módulos | [Siigo](https://siigo.com/precios-siigo) |
| PayU (pasarela) | 3,29 % + $300 + IVA | [PayU](https://corporate.payu.com/?p=36826) |
| Wompi QR | 1 % (sept. 2026) | [Cambio](https://cambiocolombia.com/peso-a-peso-paso-a-paso/articulo/2026/9/wompi-amplia-los-pagos-sin-contacto-y-baja-al-uno-por-ciento-la-tarifa-de-los-pagos-con-qr) |

Conclusión: un almacén pequeño hoy paga **marketplace (≥ 12 % efectivo en ML) + ERP (≥ $75.000/mes) + POS**. Autopartco gana si junta las tres cosas, no cobra nada fijo para empezar y cobra menos comisión que ML sin cargo por unidad.

## 3. Modelo de negocio nuevo

### 3.1 Principios

1. **Empezar cuesta $0.** Plan Gratis permanente: portal, inventario, POS básico, importador y marketplace. Autopartco gana solo cuando el almacén vende.
2. **Comisión baja y sin cargos por unidad.** La suscripción **baja la comisión**: quien vende más, paga plan y ahorra.
3. **Costo de pago al costo, separado y visible.** La tarifa real de Wompi (por medio de pago) se descuenta tal cual, sin margen. El almacén ve en cada venta: precio − comisión − costo de pago = neto. PSE, Nequi y QR cuestan menos que tarjeta y eso beneficia al almacén.
4. **Ventas con clientes propios a comisión 0 %.** Si el comprador llega por el enlace o QR del almacén (atribución de 30 días), Autopartco cobra solo el costo de pago. El almacén trae su clientela sin miedo y Autopartco gana tráfico.
5. **La mensualidad puede descontarse del saldo de ventas.** Sin tarjeta y sin olvidos; si no hay saldo, enlace de pago o tarjeta guardada.
6. Precios en COP **+ IVA**, mostrando siempre el total con IVA al lado.

### 3.2 Planes (propuesta para aprobar: decisión D1)

| Plan | Mensual | Anual (2 meses gratis) | Comisión marketplace | Sedes / productos / usuarios | Incluye |
|---|---|---|---|---|---|
| **Gratis** | $0 | — | 6 % | 1 / 300 / 2 | Marketplace, inventario por sede, ventas, citas y servicios, importador, envíos y recogida, POS sin factura electrónica (cotización y remisión), analítica básica |
| **Emprende** | $39.900 | $399.000 | 4,5 % | 1 / 3.000 / 3 | + factura electrónica y POS electrónico (300 documentos/mes), listas de precios, promociones, notificaciones por WhatsApp, reportes |
| **Negocio** (recomendado) | $99.900 | $999.000 | 3,5 % | 3 / 20.000 / 10 | + compras y proveedores, documento soporte, RADIAN, cartera, caja y bancos, órdenes de trabajo de taller, roles personalizados, 1.500 documentos/mes |
| **Pro** | $199.900 | $1.999.000 | 2,5 % | 10 / 100.000 / 30 | + contabilidad e impuestos, información exógena, conectores ERP, API y webhooks, documentos sin límite (uso justo 10.000/mes) |
| **Empresarial** | A medida | — | Desde 1,5 % | Sin límite | SLA, migración asistida, dominio propio |

Punto de equilibrio para el almacén: Emprende se paga solo desde ~$2,7 M/mes en ventas del marketplace (o desde el primer mes si necesita factura electrónica, que en un ERP cuesta más). Negocio desde ~$6 M/mes frente a Emprende.

Ejemplo (pedido de $230.000 pagado con tarjeta, almacén en Gratis):

| Concepto | COP |
|---|---|
| Comisión 6 % (+ IVA $2.622) | 13.800 |
| Costo de pago real (Wompi tarjeta ≈ 2,65 % + $700 + IVA, por confirmar) | ≈ 8.086 |
| Neto al almacén | ≈ 205.492 (89,3 %) |
| Mismo pedido en ML Clásica a 12 % | 202.400 (88 %) |

Con PSE o QR el neto sube a ~92–94 %. En Pro: ~94 %.

### 3.3 Otros ingresos (por orden de llegada)

| Fuente | Valor | Versión |
|---|---|---|
| Programa Fundadores | Primeros 50 almacenes por ciudad: Emprende gratis 6 meses y 0 % de comisión 3 meses | v4.0 |
| Productos patrocinados (CPC, ya existe `core/advertising`) | Subasta de segundo precio con piso | ya existe |
| Comisión en servicios pagados en línea (domicilio y emergencias) | Misma tabla por plan | v5.2 / v7.1 |
| Pago rápido (T+1 sobre saldo disponible) | 1,2 % | v4.2.x |
| Documentos electrónicos extra | Paquetes de 500 por $15.000 | v6.0 |
| Inteligencia automotriz (datos agregados y anónimos) | Informes a marcas y distribuidores | posterior |

### 3.4 Capacidades (catálogo único, sustituye las claves actuales)

| Clave | Plan mínimo | Llega en |
|---|---|---|
| `MARKETPLACE`, `INVENTORY`, `BOOKINGS`, `CATALOG_IMPORT`, `FULFILLMENT`, `POS_BASIC`, `BASIC_ANALYTICS` | Gratis | ya / v3.2 / v5.0 / v6.0 |
| `E_INVOICING`, `POS_ELECTRONIC`, `PRICE_LISTS`, `PROMOTIONS`, `WHATSAPP_NOTIFICATIONS`, `ADVANCED_REPORTS` | Emprende | v6.0 / v3.1 / ya |
| `PURCHASING`, `SUPPORT_DOCUMENT`, `RADIAN`, `RECEIVABLES`, `CASH_BANKS`, `WORK_ORDERS`, `CUSTOM_ROLES` | Negocio | v6.1 / v5.2 |
| `ACCOUNTING`, `EXOGENOUS_REPORTS`, `ERP_SYNC`, `API_ACCESS`, `WEBHOOKS` | Pro | v6.2 / v6.3 |

Cada clave tiene estado `AVAILABLE` o `COMING_SOON`; solo se cobra como beneficio lo `AVAILABLE` (regla del plan comercial de 2026-10-17, que este plan sustituye en precios y claves). `INTEGRATIONS`, `CSV_IMPORT` y `ERP_IMPORT` se retiran como alias.

Migración de suscripciones actuales: `TRY`→Gratis, `BASIC`→Emprende, `BUSINESS`→Negocio, `PRO`→Pro. Todos los precios bajan y los cupos suben: nadie pierde.

## 4. Marco legal y tributario (validar con contador y abogado: decisión D2)

- **Contrato de mandato**: Autopartco recauda a nombre del almacén; el valor del producto es ingreso para terceros; el ingreso de Autopartco es la comisión y la suscripción. Incluye cláusula de compensación (mensualidad y saldos negativos se descuentan del saldo de ventas).
- **Factura electrónica**: el almacén factura al comprador (desde v6.0 lo hace en Autopartco; antes, en su propio sistema con los datos que el portal le da). Autopartco factura al almacén **una vez al mes** comisiones + suscripción + servicios, con IVA: hasta v6.0 con su proveedor contable; desde v6.0 con el módulo propio `core/invoicing`.
- **Retenciones** (fuente, ReteIVA, ReteICA) sobre la comisión según los regímenes: cuentas propias en el ledger y certificados.
- **No retener dinero sin plazo**: el saldo se paga en un calendario fijo y publicado (§5.3).
- **Cuenta bancaria del almacén** a nombre del titular del RUT, verificada con certificado bancario.
- **Ley 1480**: retracto de 5 días hábiles en ventas a distancia; garantía legal a cargo del vendedor.
- **Ley 1581**: atribución por enlace propio usa una cookie técnica sin datos personales.

## 5. Movimiento del dinero

### 5.1 Ventas como sub-pedidos

El pedido (`orders`) ya se divide en **ventas por sucursal** (`sales`). No se crea `seller_order`: `sales` recibe los campos financieros y los pagos se agregan por almacén (`store_id` de la sucursal).

### 5.2 Ledger de doble partida

Todo movimiento es un asiento inmutable (débitos = créditos). Los saldos se calculan desde los asientos. Montos del ledger en `bigint` centavos; las tablas de negocio siguen en `numeric(14,2)`.

| Cuenta | Qué representa |
|---|---|
| `gateway_clearing` | Cobrado que está en Wompi |
| `processing_costs` | Tarifas de Wompi, GMF y transferencias (se trasladan al almacén) |
| `platform_revenue:commission` · `:subscription` · `:ads` · `:services` | Ingresos de Autopartco |
| `tax_iva_payable`, `tax_withholding_*` | Impuestos y retenciones |
| `seller_pending:{store}` · `seller_available:{store}` · `seller_paid:{store}` | Saldo del almacén |
| `seller_receivable:{store}` | Lo que el almacén debe (saldo negativo, mensualidad sin saldo) |
| `refunds_payable` | Reembolsos por pagar |

| Evento | Asiento |
|---|---|
| Pago aprobado (webhook Wompi) | `gateway_clearing` ↑ total; por venta: `seller_pending` ↑ neto, `platform_revenue:commission` ↑ comisión, `tax_iva_payable` ↑ IVA de la comisión, `processing_costs` ↑ parte prorrateada de la tarifa real |
| Venta entregada + 5 días hábiles sin reclamo | `seller_pending` → `seller_available` |
| Mensualidad (día de corte) | `seller_available` → `platform_revenue:subscription` (+ IVA); si no alcanza, `seller_receivable` ↑ y se emite enlace de pago |
| Lote de pago | `seller_available` → `seller_paid`; `processing_costs` ↑ GMF y transferencia |
| Reembolso | Ver §6 |

La tarifa fija de Wompi de un pago con varios almacenes se reparte en proporción al valor de cada venta.

### 5.3 Calendario de pagos

- Saldo disponible = entregado + 5 días hábiles.
- **Lote semanal** (martes) con saldos ≥ $20.000 y cuenta verificada, por la **API de Pagos a Terceros de Wompi**; mientras se contrata, archivo de pagos masivos de Bancolombia subido a mano.
- Conciliación diaria Wompi ↔ ledger con alerta en admin.
- El almacén ve: retenido, disponible, próximos pagos, pagos hechos y el detalle de cada venta.

## 6. Devoluciones

| Causa | Comprador recibe | Comisión | Costo de pago (Wompi no lo devuelve) | Envío de vuelta |
|---|---|---|---|---|
| Retracto (5 días hábiles) | 100 % | Se reversa | Almacén | Comprador |
| Error del almacén (equivocado, defectuoso, incompatible por su ficha) | 100 % | Se reversa | Almacén | Almacén |
| Error de compatibilidad atribuible a Autopartco (catálogo maestro o parser aprobado por Autopartco) | 100 % | Se reversa | Autopartco | Autopartco |
| Garantía legal | Reparación, cambio o reembolso | Se reversa si hay reembolso | Almacén | Almacén |
| Contracargo | Lo decide el banco | Se reversa | Almacén si es su culpa; Autopartco si es fraude no detectado | n/a |

- Usa las tablas existentes `return_requests` / `return_request_items`; el reembolso cuelga de la solicitud.
- Tarjeta: anulación o reverso por Wompi. PSE, Nequi, QR: el comprador registra su cuenta y se paga por Pagos a Terceros (`refunds_payable`). Plazo publicado: 15 días hábiles.
- Antes del pago al almacén se debita su saldo; después, queda `seller_receivable` y se compensa en el lote siguiente. Más de 30 días negativo: enlace de cobro y pausa del catálogo.
- Logística inversa: la guía de vuelta usa el mismo módulo de envíos (v5.0); quién la paga sale de esta tabla.

## 7. Infraestructura

- **Monolito modular** (`core`, `marketplace`, `storesuite`, `intelligence`, `operations`) con perfiles `api` y `worker`. Microservicios descartados: un equipo pequeño, y el dinero necesita transacciones consistentes (pedido + ledger + stock).
- **Frontends separados** en v4.3: `autopartco.co` (marketplace con prerender de fichas), `portal.autopartco.co`, `admin.autopartco.co` (Cloudflare Access + 2FA). Es también la base de las apps de v7.0.
- **BD en us-east-1** junto al VPS (v3.0).
- Costos (USD/mes): etapa 1 (hasta ~2.000 pedidos/mes) ≈ 60–110 (VPS KVM 2, Supabase Pro, R2, Cloudflare, correo, proveedor de factura de Autopartco hasta v6.0); etapa 2 (10.000–30.000 pedidos/mes) ≈ 250–400 (segundo VPS worker, compute de Supabase, PITR, observabilidad). Los costos que pesan son personas y mercadeo, no servidores.
- Inversión inicial: abogado (mandato, términos, devoluciones, datos) $3–8 M; contador (mandato, retenciones) $1,5–3 M; infraestructura del primer año $3–5,5 M.

## 8. Contratos

### 8.1 Datos (Supabase; no se escribe SQL en el repo)

```
-- v4.0
seller_plans: precios y cupos de §3.2; capabilities con las claves de §3.4
commission_rules(id, plan_code, category_id null, rate_bps, valid_from, valid_to)          -- tasa por plan; excepción por categoría
store_referral_links(store_id pk, slug unique, created_at)                                -- enlace y QR propios
store_billing(store_id pk, billing_mode check in ('BALANCE','CARD','LINK'), payment_source_ref_enc bytea null,
              founder_until date null, next_cut_on date)
-- v4.1
sales + commission_rate_bps int, commission numeric(14,2), commission_vat numeric(14,2),
        processing_cost numeric(14,2), net_payable numeric(14,2), own_customer boolean default false,
        release_at timestamptz, payout_item_id uuid null
ledger_transaction(id, kind, reference_type, reference_id, idempotency_key unique, created_at)
ledger_entry(id, transaction_id, account, store_id null, debit_cents bigint, credit_cents bigint)
  -- trigger diferido: por transacción, sum(debit) = sum(credit)
-- v4.2
store_payout_account(store_id pk, bank_code, account_type, account_number_enc bytea, holder_doc_type, holder_doc, verified_at, verified_by)
payout_batch(id, provider, provider_batch_id, status, scheduled_for, approved_by_1, approved_by_2, created_at)
payout_item(id, batch_id, store_id null, refund_id null, amount_cents, status, provider_item_id, failure_reason)
refund(id, return_request_id, sale_id, reason_code, amount_cents, commission_reversed_cents, processing_cost_bearer,
       method, status, approved_by, created_at)
platform_invoices(id, store_id, period, subtotal, vat, withholdings jsonb, external_ref, status)   -- factura mensual de Autopartco
```

### 8.2 Endpoints

| Método y ruta | Rol | Uso | Versión |
|---|---|---|---|
| `GET /api/v1/plans` (amplía `PlanResponse`) | público | Planes, `commissionRate`, `capabilityDetails[{key,label,status}]`, `annualPrice`, `limits` | v4.0 |
| `PUT /api/v1/store/subscription` | almacén | Cambiar plan (subir inmediato con prorrateo; bajar al fin de período, sin borrar datos) | v4.0 |
| `PUT /api/v1/store/billing` | almacén | Modo de cobro (`BALANCE`, `CARD`, `LINK`) | v4.0 |
| `GET /api/v1/store/referral-link` | almacén | Enlace y QR propios | v4.0 |
| `GET /api/v1/store/finance/balance` · `/movements?from&to` · `/payouts` · `/invoices` | almacén | Saldos y detalle por venta | v4.1–4.2 |
| `PUT /api/v1/store/finance/payout-account` | almacén | Cuenta bancaria (pendiente de verificar) | v4.2 |
| `POST /api/v1/me/orders/{id}/returns` | comprador | Devolución con `reasonCode` (amplía `return_requests`) | v4.2 |
| `POST /api/v1/admin/returns/{id}/approve` · `/reject` | soporte | Resolver | v4.2 |
| `POST /api/v1/admin/payout-batches` · `/{id}/execute` | finanzas | Generar y ejecutar (doble aprobación) | v4.2 |
| `GET /api/v1/admin/reconciliation?date` | finanzas | Diferencias Wompi ↔ ledger | v4.2 |
| `POST /api/v1/webhooks/wompi/payouts` | Wompi | Resultado de cada pago (firma verificada) | v4.2 |

## 9. Decisiones

| Decisión | Descartado | Motivo |
|---|---|---|
| Gratis permanente + comisión decreciente por plan | Comisión fija 8–12 % todo incluido; planes caros sin comisión | Atrae al pequeño y premia al que crece |
| Costo de pago trasladado al costo, visible | Incluirlo en la comisión | Comisión más baja y honesta; el almacén aprovecha PSE/QR |
| Sin cargo fijo por unidad | Cargo por unidad como ML | Las autopartes baratas (filtros, bombillos) quedan competitivas |
| 0 % con clientes propios | Comisión igual siempre | El almacén trae su clientela; Autopartco gana compradores |
| Mensualidad descontada del saldo | Solo tarjeta | Los pequeños no usan tarjeta empresarial |
| Reutilizar `sales` como sub-pedido | Tabla `seller_order` nueva | Ya existe una venta por sucursal |
| Ledger inmutable en centavos | Columnas de saldo | Auditoría y conciliación |
| Recaudo central + lotes | Split en la pasarela | Wompi no lo ofrece en el pago |

## 10. Tareas

> Cada tarea se ejecuta en un chat nuevo leyendo este archivo y `AGENTS.md`.

### v4.0 — Modelo comercial y suscripción

**M1 — ADR de modelo comercial y dinero** · Opus · `arquitecto` · `docs/adr/0007-modelo-comercial-y-flujo-de-dinero.md`. Aceptación: fija §3, §5 y §6 con alternativas; lista D1–D3 resueltas por el usuario. Bloquea M2–M6.

**M2 — Planes, reglas de comisión y facturación del almacén** · Sonnet · `database` — §8.1 bloque v4.0; actualizar `seller_plans` solo con precios aprobados (D1); migrar suscripciones según §3.4. Aceptación: suscripciones activas conservan acceso; ningún precio sube.

**M3 — Catálogo de capacidades** · Sonnet · `backend` — `core/billing/PlanCapability.java` (enum con estado y plan mínimo), `PlanEntitlements`, `PlanService`, `PlanResponse`, `PlanCatalogController`. Aceptación: `-Dtest=PlanEntitlementsTest`: `COMING_SOON` no se concede; alias retirados mapeados; bajar de plan con uso mayor deja solo lectura sin borrar.

**M4 — Cobro de la suscripción** · Opus · `backend` — `core/billing/SubscriptionBillingJob` (corte mensual con ShedLock), modos `BALANCE` (asiento de §5.2, activo desde v4.1; antes cae a `LINK`), `CARD` (fuente de pago tokenizada de Wompi, secreto con `SecretBox`), `LINK`; reintentos y gracia de 7 días; Fundadores. Aceptación: `-Dtest=SubscriptionBillingJobTest`: cobro idempotente por período; sin saldo → enlace; vencido → solo lectura, nunca borrado.

**M5 — Enlace propio y atribución** · Sonnet · `backend` — `marketplace/stores/ReferralController`, cookie técnica de 30 días, `sales.own_customer`. Aceptación: compra entrando por el enlace marca `own_customer=true` solo en ventas de ese almacén.

**M6 — Portal y `/vender`** · Sonnet · `frontend` — comparador de planes con calculadora («vendes $X al mes → pagas $Y»), enlace y QR, modo de cobro. Aceptación: sistema de diseño; cálculo igual al backend.

### v4.1 — Dinero del marketplace

**M7 — Esquema financiero** · Sonnet · `database` — §8.1 bloque v4.1; trigger de balance. Aceptación: transacción desbalanceada rechazada; `idempotency_key` única.

**M8 — Comisión y neto por venta** · Sonnet · `backend` — `core/finance/SaleFinancials` en `OrderPlacement`: tasa vigente por plan (o 0 % si `own_customer`), IVA de la comisión con `core/tax`. Aceptación: `-Dtest=SaleFinancialsTest`: carrito de 2 almacenes en planes distintos; Fundador a 0 %; neto = total − comisión − IVA comisión − costo de pago.

**M9 — Ledger y asientos del webhook** · Opus · `backend` — `core/finance/**`, `WompiTransactionHandler` de pedidos. Aceptación: webhook repetido → una sola transacción; tarifa real de Wompi usada; pruebas de idempotencia y prorrateo.

### v4.2 — Pagos, devoluciones y conciliación

**M10 — Esquema de pagos y reembolsos** · Sonnet · `database` — bloque v4.2.

**M11 — Liberación y lote semanal** · Sonnet · `backend` — `core/finance/payouts/**`, `core/payments/WompiPayoutsClient`. Aceptación: libera `release_at <= now`; excluye < $20.000 y cuentas sin verificar; doble aprobación; webhook de resultado; archivo Bancolombia.

**M12 — Devoluciones y reembolsos** · Opus · `backend` — `marketplace/returns/**` sobre `return_requests`, `core/finance/**`. Aceptación: cada causa produce los asientos de §6; reembolso tras pago al almacén deja `seller_receivable` y se compensa.

**M13 — Conciliación diaria y factura mensual de Autopartco** · Sonnet · `backend` — `core/finance/reconciliation/**`, `PlatformInvoiceJob` (exporta el detalle para el proveedor contable hasta v6.0). Aceptación: diferencias registradas; factura mensual por almacén con comisión, suscripción, IVA y retenciones.

**M14 — Contrato API de finanzas** · Haiku u OpenCode · `redactor` · `docs/api/finance.md`.

**M15 — Finanzas en portal y admin; devoluciones en marketplace** · Sonnet · `frontend`.

**M16 — QA de dinero** · Opus · `qa-seguridad` — solo el diff de M3–M13: IDOR en `/store/finance/*`, firmas, centavos enteros, ledger balanceado, doble aprobación no evitable, atribución no manipulable para ventas de otro almacén.

Secuencia: M1 → M2 → M3 → (M4, M5) → M6 → M7 → M8 → M9 → M10 → (M11, M12, M13) → M14 → M15 → M16.

## 11. Riesgos y decisiones abiertas

- **D1** Aprobar planes, comisiones y Fundadores de §3.2–3.3.
- **D2** Esquema tributario del mandato, quién factura al comprador antes de v6.0, retenciones y GMF: contador antes de M8.
- **D3** Tarifas reales de Wompi por medio de pago y costo de Pagos a Terceros; disponibilidad en sandbox.
- Abuso del 0 % por enlace propio (el almacén comparte su enlace en el marketplace): solo cuenta si el comprador entra por el enlace antes de buscar; tope mensual revisable.
- Fraude con tarjeta en almacenes nuevos: retención T+5 y tope de monto inicial.
- Saldo negativo de un almacén que se retira: cláusula de compensación y cobro en el mandato.
