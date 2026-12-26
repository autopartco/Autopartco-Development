package com.autopartco.backend.core.order;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.sql.Types;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.StringJoiner;
import java.util.UUID;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.autopartco.backend.shared.events.OrderPaid;

/**
 * Escritura del pedido del comprador con {@link JdbcClient} (sin entidades JPA sobre las tablas de pedido). No valida
 * permisos, precios ni stock: lo hace el caso de uso antes de llamar. Los identificadores de estados, métodos y
 * estados de pago se resuelven por código dentro del propio SQL.
 */
@Service
public class OrderPlacement {
    static final String PROVIDER = "SIMULATED";
    static final String CURRENCY = "COP";
    static final String ORDER_STATUS = "CONFIRMED";
    static final String AWAITING_PAYMENT_STATUS = "AWAITING_PAYMENT";
    static final String SALE_STATUS = "PENDING";
    static final String PAYMENT_STATUS = "APPROVED";
    static final String PENDING_PAYMENT_STATUS = "PENDING";
    static final String PAYMENT_EVENT_MESSAGE = "Pago simulado aprobado";
    static final String PENDING_PAYMENT_EVENT_MESSAGE = "Pago iniciado; en espera del proveedor";

    static final String ACTIVE_PAYMENT_METHOD_SQL = """
            SELECT EXISTS (
                SELECT 1 FROM payment_methods
                WHERE code = :code AND active = true AND deleted_at IS NULL
            )
            """;

    static final String ACTIVE_PAYMENT_METHODS_SQL = """
            SELECT code, name
            FROM payment_methods
            WHERE active = true AND deleted_at IS NULL
              AND starts_with(code, :prefix)
            ORDER BY code
            """;

    static final String PAYMENT_REFERENCE_OWNER_SQL = """
            SELECT payment.order_id, customer_order.person_id
            FROM payments payment
            JOIN orders customer_order ON customer_order.id = payment.order_id
            WHERE payment.provider = :provider
              AND payment.provider_reference = :reference
            """;

    static final String IDEMPOTENCY_KEY_OWNER_SQL = """
            SELECT payment.order_id, customer_order.person_id
            FROM payments payment
            JOIN orders customer_order ON customer_order.id = payment.order_id
            WHERE payment.idempotency_key = :idempotencyKey
            """;

    /**
     * Pedido, dirección y atribución en una sentencia (B8). La atribución solo se inserta con {@code anonymousId}; no
     * hay trigger en esas tablas que necesite ver el pedido antes del final de la sentencia.
     */
    static final String INSERT_ORDER_WITH_ADDRESS_SQL = """
            WITH new_order AS (
                INSERT INTO orders (person_id, state_id)
                VALUES (:personId, (SELECT id FROM states WHERE code = :stateCode))
                RETURNING id
            ), address AS (
                INSERT INTO order_addresses (order_id, address_line, address_complement, city, department, country,
                                             postal_code, latitude, longitude)
                SELECT id, :addressLine, :addressComplement, :city, :department, :country,
                       :postalCode, :latitude, :longitude
                FROM new_order
            ), attribution AS (
                INSERT INTO order_attributions (order_id, anonymous_id, attribution_window_days, created_at)
                SELECT id, CAST(:anonymousId AS uuid), :windowDays, now()
                FROM new_order
                WHERE CAST(:anonymousId AS text) IS NOT NULL
                ON CONFLICT (order_id) DO NOTHING
            )
            SELECT id FROM new_order
            """;

    /** Todas las ventas del pedido (una por sucursal) en una sentencia. */
    static final String INSERT_SALES_SQL = """
            INSERT INTO sales (order_id, branch_id, state_id, subtotal, shipping_cost, total)
            SELECT :orderId, r.branch_id, (SELECT id FROM states WHERE code = :stateCode),
                   r.subtotal, r.shipping_cost, r.total
            FROM jsonb_to_recordset(CAST(:sales AS jsonb))
                 AS r(branch_id uuid, subtotal numeric, shipping_cost numeric, total numeric)
            RETURNING id, branch_id
            """;

    /**
     * Todas las líneas en una sentencia, aparte de las ventas: el trigger {@code trg_order_details__consistency} busca
     * la venta y no vería una insertada en la misma sentencia.
     */
    static final String INSERT_ORDER_DETAILS_SQL = """
            INSERT INTO order_details (order_id, sale_id, inventory_id, product_id, units, unit_price, promotion_id)
            SELECT :orderId, r.sale_id, r.inventory_id, r.product_id, r.units, r.unit_price, r.promotion_id
            FROM jsonb_to_recordset(CAST(:lines AS jsonb))
                 AS r(sale_id uuid, inventory_id uuid, product_id uuid, units int, unit_price numeric, promotion_id uuid)
            """;

    /**
     * Pago y su primer evento en una sentencia; {@code payment_events} no tiene trigger de inserción. El pago simulado no
     * trae entorno: queda {@code SANDBOX}, el valor por defecto de la columna.
     */
    static final String INSERT_PAYMENT_WITH_EVENT_SQL = """
            WITH payment AS (
                INSERT INTO payments (order_id, payment_method_id, payment_status_id, provider, provider_reference,
                                      amount, currency, paid_at, idempotency_key, environment, expires_at)
                VALUES (:orderId,
                        (SELECT id FROM payment_methods WHERE code = :methodCode),
                        (SELECT id FROM payment_statuses WHERE code = :statusCode),
                        :provider, :reference, :amount, :currency,
                        CASE WHEN :paid THEN now() END, :idempotencyKey,
                        COALESCE(:environment, 'SANDBOX'), :expiresAt)
                RETURNING id
            )
            INSERT INTO payment_events (payment_id, payment_status_id, message)
            SELECT id, (SELECT id FROM payment_statuses WHERE code = :statusCode), :message
            FROM payment
            RETURNING payment_id
            """;

    /** Ventana de atribución de anuncios (días) que se guarda con el id anónimo del comprador. */
    static final int AD_ATTRIBUTION_WINDOW_DAYS = 7;

    private final JdbcClient jdbcClient;
    private final ApplicationEventPublisher events;

    @Autowired
    public OrderPlacement(JdbcClient jdbcClient, ApplicationEventPublisher events) {
        this.jdbcClient = jdbcClient;
        this.events = events;
    }

    /** Sin publicador de eventos: no anuncia {@link OrderPaid} (pruebas y dobles). */
    public OrderPlacement(JdbcClient jdbcClient) {
        this(jdbcClient, event -> {
        });
    }

    /** {@code true} si el método de pago existe, está activo y no está borrado. */
    @Transactional(readOnly = true)
    public boolean isActivePaymentMethod(String code) {
        if (code == null || code.isBlank()) {
            return false;
        }
        return Boolean.TRUE.equals(jdbcClient.sql(ACTIVE_PAYMENT_METHOD_SQL)
                .param("code", code)
                .query(Boolean.class)
                .single());
    }

    /** Métodos de pago activos cuyo código empieza por {@code prefix} (p. ej. {@code SIMULATED_}), por código. */
    @Transactional(readOnly = true)
    public List<PaymentMethodOption> activePaymentMethods(String prefix) {
        return jdbcClient.sql(ACTIVE_PAYMENT_METHODS_SQL)
                .param("prefix", prefix)
                .query((result, row) -> new PaymentMethodOption(result.getString("code"), result.getString("name")))
                .list();
    }

    /** Pago con provider {@code SIMULATED} y esa referencia, si existe. */
    @Transactional(readOnly = true)
    public Optional<PaymentReferenceOwner> findByPaymentReference(String reference) {
        return jdbcClient.sql(PAYMENT_REFERENCE_OWNER_SQL)
                .param("provider", PROVIDER)
                .param("reference", reference)
                .query(OrderPlacement::mapOwner)
                .list()
                .stream()
                .findFirst();
    }

    /** Pago (de cualquier proveedor) con esa {@code idempotency_key} ({@code clientRequestId}), si existe. */
    @Transactional(readOnly = true)
    public Optional<PaymentReferenceOwner> findByIdempotencyKey(String idempotencyKey) {
        return jdbcClient.sql(IDEMPOTENCY_KEY_OWNER_SQL)
                .param("idempotencyKey", idempotencyKey)
                .query(OrderPlacement::mapOwner)
                .list()
                .stream()
                .findFirst();
    }

    /**
     * Inserta {@code orders} (CONFIRMED), {@code order_addresses}, por venta {@code sales} (PENDING) y sus
     * {@code order_details}, {@code payments} (APPROVED, provider SIMULATED, COP, monto = suma de los totales de las
     * ventas, {@code paid_at = now()}) y {@code payment_events} (APPROVED). Devuelve el id del pedido. Si la referencia
     * de pago está repetida, propaga la {@code DuplicateKeyException}.
     */
    @Transactional
    public UUID placeApproved(NewOrder order) {
        PlacedOrder placed = insertOrder(order, ORDER_STATUS);
        insertPayment(placed, order.paymentMethodCode(), PAYMENT_STATUS, PROVIDER, order.paymentReference(), true,
                null, null, null, PAYMENT_EVENT_MESSAGE);
        events.publishEvent(new OrderPaid(placed.orderId()));
        return placed.orderId();
    }

    /**
     * Inserta el pedido en espera de pago (ADR 0004 §2.4): {@code orders} (AWAITING_PAYMENT), dirección, ventas
     * (PENDING) y detalles, {@code payments} (PENDING, sin {@code paid_at}, con referencia, {@code idempotency_key},
     * entorno y {@code expires_at}) y {@code payment_events} (PENDING). {@code order.paymentReference()} se ignora:
     * manda {@code payment.reference()}. Una referencia o clave de idempotencia repetida propaga la
     * {@code DuplicateKeyException}.
     */
    @Transactional
    public UUID placeAwaitingPayment(NewOrder order, PendingPayment payment) {
        PlacedOrder placed = insertOrder(order, AWAITING_PAYMENT_STATUS);
        insertPayment(placed, order.paymentMethodCode(), PENDING_PAYMENT_STATUS, payment.provider(),
                payment.reference(), false, payment.idempotencyKey(), payment.environment(),
                OffsetDateTime.ofInstant(payment.expiresAt(), ZoneOffset.UTC), PENDING_PAYMENT_EVENT_MESSAGE);
        return placed.orderId();
    }

    /** Cuatro sentencias por pedido, sea cual sea el tamaño del carrito (B8). */
    private PlacedOrder insertOrder(NewOrder order, String orderStatus) {
        NewOrder.DeliveryAddress address = order.address();
        UUID orderId = jdbcClient.sql(INSERT_ORDER_WITH_ADDRESS_SQL)
                .param("personId", order.personId())
                .param("stateCode", orderStatus)
                .param("addressLine", address.addressLine())
                .param("addressComplement", address.addressComplement(), Types.VARCHAR)
                .param("city", address.city())
                .param("department", address.department())
                .param("country", address.country())
                .param("postalCode", address.postalCode(), Types.VARCHAR)
                .param("latitude", address.latitude(), Types.NUMERIC)
                .param("longitude", address.longitude(), Types.NUMERIC)
                .param("anonymousId", order.anonymousId() == null ? null : order.anonymousId().toString(), Types.VARCHAR)
                .param("windowDays", AD_ATTRIBUTION_WINDOW_DAYS)
                .query(UUID.class)
                .single();

        StringJoiner sales = new StringJoiner(",", "[", "]");
        BigDecimal amount = BigDecimal.ZERO.setScale(2);
        for (NewOrder.NewSale sale : order.sales()) {
            sales.add("{\"branch_id\":\"" + sale.branchId() + "\",\"subtotal\":" + sale.subtotal().toPlainString()
                    + ",\"shipping_cost\":" + sale.shippingCost().toPlainString()
                    + ",\"total\":" + sale.total().toPlainString() + "}");
            amount = amount.add(sale.total());
        }
        Map<UUID, UUID> saleByBranch = new HashMap<>();
        jdbcClient.sql(INSERT_SALES_SQL)
                .param("orderId", orderId)
                .param("stateCode", SALE_STATUS)
                .param("sales", sales.toString())
                .query((result, row) -> saleByBranch.put(result.getObject("branch_id", UUID.class),
                        result.getObject("id", UUID.class)))
                .list();

        StringJoiner lines = new StringJoiner(",", "[", "]");
        for (NewOrder.NewSale sale : order.sales()) {
            UUID saleId = saleByBranch.get(sale.branchId());
            for (NewOrder.NewLine line : sale.lines()) {
                lines.add("{\"sale_id\":\"" + saleId + "\",\"inventory_id\":\"" + line.inventoryId()
                        + "\",\"product_id\":\"" + line.productId() + "\",\"units\":" + line.units()
                        + ",\"unit_price\":" + line.unitPrice().toPlainString() + ",\"promotion_id\":"
                        + (line.promotionId() == null ? "null" : "\"" + line.promotionId() + "\"") + "}");
            }
        }
        jdbcClient.sql(INSERT_ORDER_DETAILS_SQL)
                .param("orderId", orderId)
                .param("lines", lines.toString())
                .update();
        return new PlacedOrder(orderId, amount.setScale(2, RoundingMode.HALF_UP));
    }

    private void insertPayment(PlacedOrder placed, String methodCode, String statusCode, String provider,
            String reference, boolean paid, String idempotencyKey, String environment, OffsetDateTime expiresAt,
            String message) {
        jdbcClient.sql(INSERT_PAYMENT_WITH_EVENT_SQL)
                .param("orderId", placed.orderId())
                .param("methodCode", methodCode)
                .param("statusCode", statusCode)
                .param("provider", provider)
                .param("reference", reference)
                .param("amount", placed.amount())
                .param("currency", CURRENCY)
                .param("paid", paid)
                .param("idempotencyKey", idempotencyKey, Types.VARCHAR)
                .param("environment", environment, Types.VARCHAR)
                .param("expiresAt", expiresAt, Types.TIMESTAMP_WITH_TIMEZONE)
                .param("message", message)
                .query(UUID.class)
                .single();
    }

    private static PaymentReferenceOwner mapOwner(java.sql.ResultSet result, int row) throws java.sql.SQLException {
        return new PaymentReferenceOwner(
                result.getObject("order_id", UUID.class),
                result.getObject("person_id", UUID.class));
    }

    private record PlacedOrder(UUID orderId, BigDecimal amount) {
    }
}
