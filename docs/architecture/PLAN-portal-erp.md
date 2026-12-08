# PLAN — Portal del almacén como ERP colombiano

Versiones: **v6.0.0** (terceros, POS de mostrador y facturación electrónica), **v6.1.0** (compras, cartera, caja y bancos, inventario avanzado), **v6.2.0** (contabilidad, impuestos e información exógena). Las integraciones con ERP externos van en v6.3 (`docs/backlog/PLAN-integracion-erp.md`). Índice general: `PLAN-MAESTRO-v3-v7.md`.
Depende de: v3.1 (`core/tax`, ficha fiscal), v4.1 (ledger de la plataforma), v5.2 (órdenes de trabajo). Secuencia: `database` → `backend` → `frontend` → `qa-seguridad`.

## 1. Objetivo y alcance

Que un almacén o taller de repuestos **no necesite otro software**: vende en mostrador y en el marketplace, factura ante la DIAN, compra, cobra, paga y lleva su contabilidad en Autopartco, con obligaciones colombianas al día, a menor precio que Siigo o Alegra y con lo que ellos no tienen para el sector.

### 1.1 Obligaciones que cubre (validar vigencia con contador: decisión E1)

| Obligación | Norma de referencia | Versión |
|---|---|---|
| Factura electrónica de venta, notas crédito y débito (UBL 2.1, anexo técnico 1.9, CUFE, QR, representación gráfica) | Res. DIAN 000165 de 2023; E.T. arts. 615, 616-1, 617 | v6.0 |
| Documento equivalente electrónico tiquete POS (CUDE) y nota de ajuste | Res. 000165 de 2023; Res. 000008 y 000119 de 2024 | v6.0 |
| Direcciones y datos del adquirente | Res. 000202 de 2025 | v6.0 |
| Numeración autorizada (resolución, prefijo, rango, vigencia) y contingencia | Res. 000165 de 2023 | v6.0 |
| Documento soporte en adquisiciones a no obligados a facturar + nota de ajuste | Res. 000167 de 2021 | v6.1 |
| Eventos RADIAN sobre facturas de proveedores (acuse 030, reclamo 031, recibo del bien 032, aceptación expresa 033) | Res. 000085 de 2022 | v6.1 |
| Contabilidad con marco NIIF para pymes o microempresas (grupos 2 y 3), plan de cuentas configurable | Decreto 2420 de 2015; PUC Decreto 2650 de 1993 como referencia | v6.2 |
| IVA (19 %, 5 %, exento, excluido), retención en la fuente, ReteIVA, ReteICA por municipio, autorretención, régimen SIMPLE | Estatuto Tributario | v3.1 / v6.2 |
| Borradores para formularios 300 (IVA), 350 (retenciones) e ICA municipal; certificados de retención | E.T. y acuerdos municipales | v6.2 |
| Información exógena (formatos 1001, 1003, 1005, 1006, 1007, 1008, 1009) | Resolución anual de la DIAN | v6.2 |
| Conservación de documentos y soportes | E.T. art. 632; Código de Comercio art. 60 | v6.0 |
| Protección de datos del cliente final; garantía legal | Ley 1581 de 2012; Ley 1480 de 2011 | todas |

No entra: nómina electrónica (integración con un proveedor externo si hay demanda), activos fijos con depreciación (v6.2.x), producción y manufactura, multimoneda, presentar declaraciones ante la DIAN (se generan borradores y archivos; los presenta el contador).

### 1.2 Cómo supera a los ERP del mercado

| Necesidad del almacén de repuestos | Siigo / Alegra / World Office | Autopartco |
|---|---|---|
| Buscar por vehículo, referencia OEM o código equivalente | Búsqueda por código o nombre | Compatibilidad vehicular, referencias cruzadas, búsqueda por placa (ya existe `vehiclesearch`) en POS y compras |
| Vender en línea | Integraciones de pago aparte | Inventario publicado en el marketplace sin digitar de nuevo |
| Qué comprar y cuánto | Reportes de rotación | Sugerido de compra con pronóstico de demanda (`intelligence/demandforecast`) y precios del mercado local |
| Taller | Módulo aparte o inexistente | Órdenes de trabajo con repuestos del inventario y factura desde la OT |
| Mostrador | POS de escritorio | POS en navegador y en la app, con lector de código de barras, que sigue vendiendo si se cae internet |
| Arranque | Digitar o contratar migración | Importador flexible desde el export del ERP anterior (v3.2) |
| Precio | ~$75.000–$190.000/mes | Desde $0 con factura electrónica en $39.900/mes (plan Emprende) |

## 2. Componentes

| Módulo | Contenido |
|---|---|
| `core/parties` | Terceros (clientes, proveedores, ambos): tipo y número de documento (NIT con dígito de verificación), persona natural/jurídica, responsabilidades RUT (códigos de la factura electrónica: O-13, O-15, O-23, O-47, R-99-PN), régimen, dirección DIVIPOLA, correo de facturación, cupo y plazo de crédito |
| `core/fiscal` | Perfil fiscal completo del almacén (amplía `store_fiscal_profiles` de v3.1), resoluciones de numeración, certificado digital (cifrado con `SecretBox`), ambiente (habilitación o producción) |
| `core/invoicing` | Documentos electrónicos: factura, notas, documento equivalente POS, documento soporte, eventos RADIAN; armado UBL a partir de un modelo neutral; puerto `ElectronicDocumentGateway`; numeración atómica; contingencia; envío al adquirente |
| `storesuite/pos` | Caja: apertura, cierre y arqueo; venta rápida; medios de pago mixtos; cotizaciones y remisiones; devolución en mostrador; impresión térmica de 80 mm; modo sin conexión |
| `storesuite/purchasing` (hoy `package-info`) | Órdenes de compra, recepción con lector, factura de proveedor, costo promedio, devoluciones a proveedor, garantías (RMA) |
| `storesuite/receivables`, `payables` | Cartera y cuentas por pagar con edades, abonos y recibos |
| `storesuite/cashbank` | Cajas y cuentas bancarias, movimientos, conciliación con extracto CSV |
| `core/accounting` | Plan de cuentas, asientos automáticos por documento (reglas contables configurables), períodos y cierre, centros de costo por sede, libros y estados financieros |
| `core/taxreports` | Borradores de 300, 350, ICA, certificados y exógena |

`core/accounting` del almacén es independiente del ledger de la plataforma (`core/finance`, v4.1): el ledger registra el dinero que Autopartco custodia; la contabilidad del almacén registra su negocio. Una venta del marketplace genera, al liquidarse, un asiento en la contabilidad del almacén con la comisión como gasto y el neto como cuenta por cobrar a Autopartco.

## 3. Contratos

### 3.1 Datos (Supabase; no se escribe SQL en el repo)

```
-- v6.0
parties(id, store_id, kind text[] /*CUSTOMER,SUPPLIER*/, person_type, doc_type, doc_number, dv, legal_name, trade_name,
        tax_responsibilities text[], vat_responsible, municipality_code, address, email_invoicing, phone,
        credit_limit, credit_days, marketplace_person_id null, created_at)   unique(store_id, doc_type, doc_number)
numbering_ranges(id, store_id, doc_kind, prefix, resolution_number, resolution_date, from_no, to_no, next_no,
                 valid_from, valid_to, technical_key_enc, environment)
electronic_documents(id, store_id, doc_kind /*INVOICE,CREDIT_NOTE,DEBIT_NOTE,POS_TICKET,POS_ADJUSTMENT,SUPPORT_DOC,SUPPORT_ADJUSTMENT*/,
                     number, prefix, cufe_cude, issue_at, party_id, source_type /*SALE,POS,WORK_ORDER,PURCHASE*/, source_id,
                     subtotal, tax_total, withholding_total, total, status /*DRAFT,SENT,ACCEPTED,REJECTED,CONTINGENCY*/,
                     dian_response jsonb, xml_path, pdf_path, related_document_id null, created_at)
electronic_document_lines(document_id, line_no, product_id null, description, unit_code, units, unit_price, discount,
                          tax_code, tax_rate, tax_base, tax_amount, item_code_scheme, item_code)
pos_registers(id, branch_id, name), pos_sessions(id, register_id, opened_by, opened_at, opening_cash, closed_at, counted jsonb, expected jsonb)
pos_payments(id, session_id, document_id, method /*CASH,CARD,TRANSFER,NEQUI,QR,CREDIT*/, amount, reference)
quotes(id, store_id, party_id, number, valid_until, status, lines jsonb)
-- v6.1
purchase_orders, purchase_order_items, purchase_receipts, purchase_receipt_items   -- ya existen; se completan
-- suppliers (296 filas) y supplier_products ya existen: suppliers se migra a parties (kind SUPPLIER) conservando ids; supplier_products se mantiene
supplier_invoices(id, store_id, party_id, number, cufe, issue_at, due_at, total, radian_events jsonb, receipt_id)
receivables(id, store_id, party_id, document_id, due_at, balance), customer_receipts(id, store_id, party_id, amount, method, applied jsonb)   -- `receipts` ya existe con otro uso
payables(id, store_id, party_id, supplier_invoice_id, due_at, balance), payments_out(id, store_id, party_id, amount, method, applied jsonb)
cash_accounts(id, store_id, kind /*CASH,BANK*/, name, bank_code, number_last4), cash_movements(id, account_id, at, amount, source_type, source_id, reconciled)
product_kits(kit_product_id, component_product_id, units)
-- v6.2
chart_of_accounts(id, store_id, code, name, nature, level, parent_code, postable)
accounting_rules(id, store_id, event /*SALE,PURCHASE,RECEIPT,PAYMENT,POS_CLOSE,MARKETPLACE_SETTLEMENT,...*/, lines jsonb)
journal_entries(id, store_id, period, at, source_type, source_id, description), journal_lines(entry_id, account_code, party_id, cost_center, debit, credit)
accounting_periods(store_id, period, status /*OPEN,CLOSED*/, closed_by, closed_at)
withholding_rules(id, store_id, kind /*RENTA,IVA,ICA*/, concept, municipality_code null, base_min, rate)
```

### 3.2 Puerto de facturación

```java
public interface ElectronicDocumentGateway {          // core/invoicing; un adaptador por proveedor tecnológico o DIAN directo
    String adapter();
    SubmitResult submit(ElectronicDocument doc, FiscalCredentials creds);   // devuelve CUFE/CUDE, estado, XML y PDF
    DocumentStatus status(String trackId, FiscalCredentials creds);
    SubmitResult sendEvent(RadianEvent event, FiscalCredentials creds);
    List<ReceivedDocument> received(FiscalCredentials creds, Instant since); // facturas de proveedores (si el adaptador lo permite)
}
```

Reglas:
- La numeración se toma con `UPDATE numbering_ranges SET next_no = next_no + 1 … RETURNING` (atómico); rango vencido o agotado → bloqueo con aviso 30 días antes.
- Documento rechazado: queda `REJECTED` con el motivo legible; se corrige y se reenvía con el mismo número si la DIAN lo permite, si no, nota.
- **Contingencia**: si el proveedor o la DIAN no responden, el documento se emite con numeración de contingencia y se transmite automáticamente al volver (outbox de v3.0).
- **POS sin conexión**: la app y el navegador guardan ventas en IndexedDB con numeración de contingencia reservada por caja; al reconectar se sincronizan en orden y se transmiten.
- Representación gráfica en PDF con QR; XML y PDF en Storage privado; conservación ≥ 10 años (exportable).
- Las facturas del marketplace salen de la foto fiscal de `order_details` (v3.1); las del POS y de la OT, de sus líneas. Siempre `core/tax`.

### 3.3 Endpoints principales

| Método y ruta | Uso | Versión |
|---|---|---|
| `GET/POST/PUT /api/v1/store/parties[/{id}]` · `GET …/lookup?doc=` | Terceros (validación de DV) | v6.0 |
| `GET/PUT /api/v1/store/fiscal` · `POST …/fiscal/certificate` · `GET/POST …/fiscal/numbering` | Configuración fiscal y habilitación | v6.0 |
| `POST /api/v1/store/invoices` (`sourceType`, `sourceId`) · `POST …/{id}/credit-note` · `GET …/{id}/pdf` | Facturación | v6.0 |
| `POST /api/v1/store/pos/sessions` · `POST …/{id}/sales` · `POST …/{id}/close` · `POST …/sync` (lote sin conexión) | POS | v6.0 |
| `GET/POST /api/v1/store/quotes` · `POST …/{id}/convert` | Cotizaciones | v6.0 |
| `…/purchase-orders`, `…/receipts`, `…/supplier-invoices` (+ `/radian-events`), `…/support-documents` | Compras | v6.1 |
| `…/receivables`, `…/customer-receipts`, `…/payables`, `…/payments-out`, `…/cash-accounts`, `…/bank-reconciliation` | Cartera, pagos, bancos | v6.1 |
| `GET /api/v1/store/purchasing/suggestions?branchId` | Sugerido de compra con pronóstico | v6.1 |
| `…/accounting/chart`, `…/accounting/rules`, `…/accounting/entries`, `…/accounting/periods/{p}/close` | Contabilidad | v6.2 |
| `GET /api/v1/store/reports/{balance\|income\|ledger\|vat300\|withholding350\|ica\|exogenous/{format}}?period=` | Reportes y borradores (CSV/XLSX/PDF) | v6.2 |

## 4. Decisiones

| Decisión | Motivo | Descartado |
|---|---|---|
| Emitir mediante un proveedor tecnológico autorizado en v6.0, detrás de `ElectronicDocumentGateway` | Salida rápida y sin habilitarse como proveedor; el adaptador se cambia sin tocar el núcleo | Construir firma XAdES y cliente SOAP de la DIAN desde el inicio |
| Evaluar ruta propia (software propio por facturador o habilitación como proveedor) en ADR 0008 con costos por documento | A volumen, el costo por documento define el margen de Emprende | Quedar atados a un proveedor |
| Modelo neutral de documento → UBL en el adaptador | Mismo documento para PT o DIAN directo | UBL en el núcleo |
| Contabilidad por reglas configurables por evento | Cada contador ajusta cuentas sin código | Asientos fijos en código |
| POS en la web y la app con modo sin conexión | El mostrador no puede parar | POS de escritorio instalable |
| Terceros propios del almacén, enlazados a la persona del marketplace | El cliente del almacén no es siempre un comprador en línea; Ley 1581 (el almacén es responsable de su base) | Usar solo las personas del marketplace |

## 5. Tareas

### v6.0 — Terceros, POS y facturación electrónica

**E1 — Validación tributaria** · usuario + contador — confirmar §1.1, calendario POS vigente, régimen de Autopartco frente a la emisión por terceros. Bloquea E3.

**E2 — Investigación y ADR de facturación** · Opus · `arquitecto` — `docs/adr/0008-facturacion-electronica.md`: comparar 3 proveedores tecnológicos (API, costo por documento, sandbox, documento equivalente POS, documento soporte, RADIAN, recepción de facturas) frente a la ruta propia; elegir el primero; mapa de campos del modelo neutral. Crear cuentas sandbox requiere autorización. Aceptación: tabla comparativa, decisión, costos por volumen y riesgos.

**E3 — Esquema v6.0** · Sonnet · `database` — §3.1 bloque v6.0. Aceptación: únicos y checks; `get_advisors` limpio.

**E4 — `core/parties` y `core/fiscal`** · Sonnet · `backend` — DV del NIT, responsabilidades, resoluciones, certificado con `SecretBox`. Aceptación: `-Dtest=PartiesTest,NitCheckDigitTest,NumberingRangesTest` (numeración concurrente sin huecos ni duplicados con 50 hilos).

**E5 — `core/invoicing` + adaptador elegido** · Opus · `backend` — modelo neutral, factura, notas, documento equivalente POS, contingencia por outbox, PDF con QR, envío por correo. Aceptación: `-Dtest=InvoiceBuilderTest,ContingencyTest` con adaptador simulado; prueba en sandbox del proveedor documentada en el PR; totales idénticos a `core/tax`.

**E6 — POS** · Opus (sin conexión) → Sonnet · `backend` + `frontend` — sesiones, ventas, medios de pago, cotizaciones, devolución, sincronización de lotes sin conexión idempotente. Aceptación: `-Dtest=PosSyncTest` (lote repetido no duplica; orden preservado); en local, 20 ventas sin red se sincronizan y transmiten al reconectar.

**E7 — Facturar ventas del marketplace y OT** · Sonnet · `backend` — desde `order_details` y `work_order_lines`. Aceptación: factura de una venta del marketplace coincide línea a línea con lo cobrado.

**E8 — Contrato frontend** · Haiku · `arquitecto` — `docs/api/erp-v6.0.md`.

**E9 — Portal: terceros, configuración fiscal guiada, facturas, POS** · Sonnet · `frontend` — asistente de habilitación paso a paso; POS con teclado y lector; impresión térmica. Aceptación: sistema de diseño; venta de mostrador en ≤ 3 interacciones con lector; recorrido medido con `tools/perf`.

**E10 — QA** · Opus · `qa-seguridad` — certificado y claves fuera de logs y respuestas; numeración; IDOR en terceros y documentos; datos personales del cliente final.

### v6.1 — Compras, cartera, caja y bancos

**E11 — Esquema v6.1** · Sonnet · `database`. **E12 — Compras, documento soporte, RADIAN y costo promedio** · Opus · `backend` (aceptación: `-Dtest=PurchaseReceiptTest,AverageCostTest,SupportDocumentTest`; recepción actualiza costo promedio ponderado y kardex). **E13 — Cartera, pagos, caja y bancos con conciliación por CSV** · Sonnet · `backend`. **E14 — Sugerido de compra** · Sonnet · `backend` (usa `demandforecast`; aceptación: sugerido = pronóstico del período de reposición − existencias − pedidos en tránsito, nunca negativo). **E15 — Kits** · Haiku · `backend`. **E16 — Portal** · Sonnet · `frontend`. **E17 — QA** · Opus · `qa-seguridad`.

### v6.2 — Contabilidad e impuestos

**E18 — ADR de reglas contables** · Opus · `arquitecto` (`docs/adr/0009-contabilidad-del-almacen.md`; plantillas de plan de cuentas y reglas para grupo 2 y 3, revisadas por contador). **E19 — Esquema v6.2** · Sonnet · `database`. **E20 — Motor de asientos y cierre** · Opus · `backend` (aceptación: `-Dtest=JournalEngineTest`: cada evento genera asiento balanceado según reglas; período cerrado rechaza escrituras; reproceso idempotente). **E21 — Retenciones y reportes (300, 350, ICA, exógena, estados financieros)** · Sonnet · `backend` (aceptación: casos de prueba revisados por contador con cifras esperadas). **E22 — Portal contable** · Sonnet · `frontend`. **E23 — QA** · Opus · `qa-seguridad`.

## 6. Riesgos

- Cambios normativos frecuentes de la DIAN: el adaptador y el modelo neutral aíslan el formato; revisar el normograma cada trimestre.
- Costo por documento del proveedor tecnológico: define si Emprende es rentable (decisión en E2 antes de fijar los cupos de documentos).
- Responsabilidad: Autopartco provee software; el almacén es el facturador y responsable. Términos claros.
- Volumen del POS sin conexión: límite de ventas offline por caja y alerta.
- Contabilidad incorrecta por reglas mal configuradas: plantillas validadas por contador y bloqueo de edición en períodos cerrados.
