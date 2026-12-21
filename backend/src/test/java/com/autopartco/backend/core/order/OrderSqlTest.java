package com.autopartco.backend.core.order;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Method;
import java.lang.reflect.Proxy;
import java.math.BigDecimal;
import java.sql.Connection;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

import javax.sql.DataSource;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import com.autopartco.backend.support.CoreSchema;

/**
 * SQL de {@link OrderPlacement} y {@link OrderPayments} contra el esquema real (B2): pedido aprobado y en espera con
 * todas sus filas, idempotencia, un solo pago aprobado por pedido, confirmación y cancelación, vencimiento y
 * conciliación de pagos abiertos.
 */
@Testcontainers(disabledWithoutDocker = true)
class OrderSqlTest {
    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(CoreSchema.IMAGE);

    static CoreSchema db;
    static DataSource dataSource;
    static JdbcTemplate jdbc;
    static TransactionTemplate tx;
    static OrderPlacement placement;
    static OrderPayments payments;
    static UUID store;
    static UUID branch;
    static UUID otherBranch;
    static UUID product;
    static UUID listing;
    static UUID otherListing;

    @BeforeAll
    static void prepare() {
        dataSource = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(),
                POSTGRES.getPassword());
        db = CoreSchema.load(dataSource);
        jdbc = db.jdbc();
        tx = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
        placement = new OrderPlacement(JdbcClient.create(dataSource));
        payments = new OrderPayments(JdbcClient.create(dataSource));
        store = db.store("Autopartes Sur", "ACTIVE");
        branch = db.branch(store, "Sede principal", "ACTIVE");
        otherBranch = db.branch(store, "Sede norte", "ACTIVE");
        UUID manufacturer = db.manufacturer("Valeo");
        UUID category = db.category("EMBRAGUE");
        product = db.product(store, "Kit de embrague", manufacturer, category, "ACTIVE", false);
        listing = db.inventory(branch, product, 10, "250000");
        otherListing = db.inventory(otherBranch, product, 10, "260000");
    }

    @Test
    void monthlySummaryAndBranchOfRespectTheBranchScope() {
        UUID person = UUID.randomUUID();
        UUID first = placement.placeApproved(new NewOrder(person, address(), "SIMULATED_CARD",
                "SIM-" + UUID.randomUUID(), List.of(sale(branch, listing, 1, "250000", "0")), null));
        placement.placeApproved(new NewOrder(person, address(), "SIMULATED_CARD", "SIM-" + UUID.randomUUID(),
                List.of(sale(otherBranch, otherListing, 1, "260000", "0")), null));
        SaleQueries queries = new SaleQueries(jdbc);
        UUID firstSale = jdbc.queryForObject("select id from sales where order_id = ?", UUID.class, first);

        long all = queries.monthlySummary(store).ordersThisMonth();
        long onlyBranch = queries.monthlySummary(store,
                com.autopartco.backend.shared.persistence.BranchFilter.only(branch)).ordersThisMonth();
        long both = queries.monthlySummary(store, new com.autopartco.backend.shared.persistence.BranchFilter(false,
                List.of(branch, otherBranch))).ordersThisMonth();

        assertThat(both).isEqualTo(all);
        assertThat(onlyBranch).isPositive().isLessThan(all);
        assertThat(queries.branchOf(store, firstSale)).contains(branch);
        assertThat(queries.branchOf(UUID.randomUUID(), firstSale)).isEmpty();
    }

    @Test
    void placeApprovedWritesEveryRowOfTheOrder() {
        UUID person = UUID.randomUUID();
        UUID anonymous = UUID.randomUUID();
        NewOrder order = new NewOrder(person, address(), "SIMULATED_CARD", "SIM-" + UUID.randomUUID(),
                List.of(sale(branch, listing, 2, "250000", "12000")), anonymous);

        UUID orderId = placement.placeApproved(order);

        Map<String, Object> row = jdbc.queryForMap("""
                select o.person_id, o.order_number, s.code as status
                from orders o join states s on s.id = o.state_id where o.id = ?""", orderId);
        assertThat(row.get("person_id")).isEqualTo(person);
        assertThat(row.get("order_number")).isNotNull();
        assertThat(row.get("status")).isEqualTo("CONFIRMED");
        assertThat(jdbc.queryForObject("select city from order_addresses where order_id = ?", String.class, orderId))
                .isEqualTo("Bogotá");
        assertThat(jdbc.queryForObject("""
                select s.code from sales sa join states s on s.id = sa.state_id where sa.order_id = ?""",
                String.class, orderId)).isEqualTo("PENDING");
        assertThat(jdbc.queryForObject("select sum(units) from order_details where order_id = ?", Long.class,
                orderId)).isEqualTo(2L);
        Map<String, Object> payment = jdbc.queryForMap("""
                select p.amount, p.currency, p.provider, p.paid_at, ps.code as status
                from payments p join payment_statuses ps on ps.id = p.payment_status_id where p.order_id = ?""",
                orderId);
        assertThat((BigDecimal) payment.get("amount")).isEqualByComparingTo("512000");
        assertThat(payment.get("currency")).isEqualTo("COP");
        assertThat(payment.get("provider")).isEqualTo("SIMULATED");
        assertThat(payment.get("paid_at")).isNotNull();
        assertThat(payment.get("status")).isEqualTo("APPROVED");
        assertThat(jdbc.queryForObject("""
                select count(*) from payment_events e join payments p on p.id = e.payment_id where p.order_id = ?""",
                Long.class, orderId)).isEqualTo(1L);
        assertThat(jdbc.queryForObject("""
                select attribution_window_days from order_attributions where order_id = ? and anonymous_id = ?""",
                Integer.class, orderId, anonymous)).isEqualTo(OrderPlacement.AD_ATTRIBUTION_WINDOW_DAYS);
        assertThat(placement.findByPaymentReference(order.paymentReference()))
                .hasValueSatisfying(owner -> assertThat(owner.personId()).isEqualTo(person));
    }

    @Test
    void aCartOfAnySizeIsWrittenInFourStatements() {
        UUID person = UUID.randomUUID();
        UUID secondProduct = db.product(store, "Disco de embrague", db.manufacturer("LuK"), db.category("FRENOS"),
                "ACTIVE", false);
        UUID secondListing = db.inventory(branch, secondProduct, 10, "80000.50");
        UUID promotion = UUID.randomUUID();
        NewOrder.NewSale first = new NewOrder.NewSale(branch, new BigDecimal("580000.50"), new BigDecimal("0.00"),
                new BigDecimal("580000.50"), List.of(
                        new NewOrder.NewLine(listing, product, 2, new BigDecimal("250000.00"), promotion),
                        new NewOrder.NewLine(secondListing, secondProduct, 1, new BigDecimal("80000.50"))));
        NewOrder order = new NewOrder(person, address(), "SIMULATED_CARD", "SIM-" + UUID.randomUUID(),
                List.of(first, sale(otherBranch, otherListing, 3, "260000", "0")), null);
        AtomicInteger statements = new AtomicInteger();
        OrderPlacement counted = new OrderPlacement(JdbcClient.create(counting(dataSource, statements)));

        UUID orderId = counted.placeApproved(order);

        assertThat(statements).hasValue(4);
        assertThat(jdbc.queryForList("""
                select sa.branch_id, d.product_id, d.units, d.unit_price, d.promotion_id
                from order_details d join sales sa on sa.id = d.sale_id
                where d.order_id = ? order by sa.branch_id = ? desc, d.unit_price desc""", orderId, branch))
                .extracting(row -> List.of(row.get("branch_id"), row.get("product_id"), row.get("units"),
                        ((BigDecimal) row.get("unit_price")).toPlainString(),
                        String.valueOf(row.get("promotion_id"))))
                .containsExactly(
                        List.of(branch, product, 2, "250000.00", promotion.toString()),
                        List.of(branch, secondProduct, 1, "80000.50", "null"),
                        List.of(otherBranch, product, 3, "260000.00", "null"));
        assertThat(jdbc.queryForObject("select sum(total) from sales where order_id = ?", BigDecimal.class, orderId))
                .isEqualByComparingTo("1360000.50");
        assertThat(jdbc.queryForObject("select amount from payments where order_id = ?", BigDecimal.class, orderId))
                .isEqualByComparingTo("1360000.50");
        assertThat(jdbc.queryForObject("select message from payment_events e join payments p on p.id = e.payment_id"
                + " where p.order_id = ?", String.class, orderId)).isEqualTo(OrderPlacement.PAYMENT_EVENT_MESSAGE);
        assertThat(jdbc.queryForObject("select count(*) from order_attributions where order_id = ?", Long.class,
                orderId)).isZero();
    }

    @Test
    void aRepeatedPaymentReferenceRollsBackTheWholeOrder() {
        UUID person = UUID.randomUUID();
        String reference = "SIM-" + UUID.randomUUID();
        placement.placeApproved(new NewOrder(UUID.randomUUID(), address(), "SIMULATED_CARD", reference,
                List.of(sale(branch, listing, 1, "250000", "0")), null));

        assertThatThrownBy(() -> tx.executeWithoutResult(status -> placement.placeApproved(new NewOrder(person,
                address(), "SIMULATED_CARD", reference, List.of(sale(branch, listing, 1, "250000", "0")), null))))
                .isInstanceOf(DuplicateKeyException.class);
        assertThat(jdbc.queryForObject("select count(*) from orders where person_id = ?", Long.class, person))
                .isZero();
    }

    /** Cuenta las sentencias preparadas sobre {@code dataSource}. */
    private static DataSource counting(DataSource dataSource, AtomicInteger statements) {
        return (DataSource) Proxy.newProxyInstance(DataSource.class.getClassLoader(),
                new Class<?>[] {DataSource.class}, (proxy, method, args) -> {
                    Object result = invoke(dataSource, method, args);
                    if (!(result instanceof Connection connection)) {
                        return result;
                    }
                    return Proxy.newProxyInstance(Connection.class.getClassLoader(),
                            new Class<?>[] {Connection.class}, (cProxy, cMethod, cArgs) -> {
                                if (cMethod.getName().equals("prepareStatement")
                                        || cMethod.getName().equals("createStatement")
                                        || cMethod.getName().equals("prepareCall")) {
                                    statements.incrementAndGet();
                                }
                                return invoke(connection, cMethod, cArgs);
                            });
                });
    }

    private static Object invoke(Object target, Method method, Object[] args) throws Throwable {
        try {
            return method.invoke(target, args);
        } catch (InvocationTargetException exception) {
            throw exception.getCause();
        }
    }

    @Test
    void aLineFromAnotherBranchRollsBackTheWholeOrder() {
        UUID person = UUID.randomUUID();
        NewOrder order = new NewOrder(person, address(), "SIMULATED_CARD", "SIM-" + UUID.randomUUID(),
                List.of(sale(branch, otherListing, 1, "260000", "0")), null);

        assertThatThrownBy(() -> tx.executeWithoutResult(status -> placement.placeApproved(order)))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("Línea incoherente");
        assertThat(jdbc.queryForObject("select count(*) from orders where person_id = ?", Long.class, person))
                .isZero();
    }

    @Test
    void awaitingPaymentIsIdempotentAndConfirmsOnce() {
        UUID person = UUID.randomUUID();
        String reference = "WOMPI-" + UUID.randomUUID();
        String idempotencyKey = UUID.randomUUID().toString();
        UUID orderId = placement.placeAwaitingPayment(
                new NewOrder(person, address(), "WOMPI", null, List.of(sale(branch, listing, 1, "250000", "0")), null),
                new PendingPayment("WOMPI", reference, idempotencyKey, "SANDBOX",
                        Instant.now().plus(30, ChronoUnit.MINUTES)));

        assertThat(placement.findByIdempotencyKey(idempotencyKey))
                .hasValueSatisfying(owner -> assertThat(owner.orderId()).isEqualTo(orderId));
        assertThatThrownBy(() -> tx.execute(status -> placement.placeAwaitingPayment(
                new NewOrder(person, address(), "WOMPI", null, List.of(sale(branch, listing, 1, "250000", "0")), null),
                new PendingPayment("WOMPI", "WOMPI-" + UUID.randomUUID(), idempotencyKey, "SANDBOX",
                        Instant.now().plus(30, ChronoUnit.MINUTES)))))
                .isInstanceOf(DuplicateKeyException.class);
        assertThat(jdbc.queryForObject("select count(*) from orders where person_id = ?", Long.class, person))
                .isEqualTo(1L);

        OrderPayment pending = tx.execute(status -> payments.lockByReference("WOMPI", reference).orElseThrow());
        assertThat(pending.orderStatus()).isEqualTo(OrderPayments.AWAITING_PAYMENT);
        assertThat(pending.status()).isEqualTo("PENDING");
        assertThat(pending.paidAt()).isNull();
        assertThat(payments.findForBuyer(person, orderId)).isPresent();
        assertThat(payments.findForBuyer(UUID.randomUUID(), orderId)).isEmpty();

        payments.markApproved(pending.paymentId(), "tx-" + reference, "APPROVED", false, "Aprobado por Wompi");
        assertThat(payments.confirmAwaitingOrder(orderId)).isTrue();
        assertThat(payments.confirmAwaitingOrder(orderId)).isFalse();
        assertThat(payments.transactionLinkedToOtherPayment("WOMPI", "tx-" + reference, UUID.randomUUID())).isTrue();
        assertThat(payments.transactionLinkedToOtherPayment("WOMPI", "tx-" + reference, pending.paymentId()))
                .isFalse();

        OrderPayment approved = payments.findForBuyer(person, orderId).orElseThrow();
        assertThat(approved.orderStatus()).isEqualTo(OrderPayments.CONFIRMED);
        assertThat(approved.status()).isEqualTo("APPROVED");
        assertThat(approved.paidAt()).isNotNull();
        assertThat(jdbc.queryForObject("select count(*) from payment_events where payment_id = ?", Long.class,
                pending.paymentId())).isEqualTo(2L);
        assertThatThrownBy(() -> jdbc.update("update payment_events set message = 'x' where payment_id = ?",
                pending.paymentId()))
                .isInstanceOf(DataAccessException.class)
                .rootCause().hasMessageContaining("append-only");
    }

    @Test
    void anOrderNeverHasTwoApprovedPayments() {
        UUID orderId = placement.placeApproved(new NewOrder(UUID.randomUUID(), address(), "SIMULATED_CARD",
                "SIM-" + UUID.randomUUID(), List.of(sale(branch, listing, 1, "250000", "0")), null));

        assertThatThrownBy(() -> jdbc.update("""
                insert into payments (order_id, payment_method_id, payment_status_id, amount)
                values (?, (select id from payment_methods where code = 'SIMULATED_CARD'),
                        (select id from payment_statuses where code = 'APPROVED'), 1000)""", orderId))
                .isInstanceOf(DuplicateKeyException.class);
    }

    @Test
    void cancelsTheAwaitingOrderAndItsPendingSales() {
        UUID person = UUID.randomUUID();
        UUID orderId = placement.placeAwaitingPayment(
                new NewOrder(person, address(), "WOMPI", null,
                        List.of(sale(branch, listing, 2, "250000", "0"), sale(otherBranch, otherListing, 1, "260000",
                                "0")), null),
                new PendingPayment("WOMPI", "WOMPI-" + UUID.randomUUID(), UUID.randomUUID().toString(), "SANDBOX",
                        Instant.now().plus(30, ChronoUnit.MINUTES)));

        assertThat(payments.reservedLines(orderId))
                .containsExactlyInAnyOrder(new OrderPayments.ReservedLine(listing, 2),
                        new OrderPayments.ReservedLine(otherListing, 1));
        assertThat(payments.cancelAwaitingOrder(orderId, "PAYMENT_EXPIRED")).isTrue();
        assertThat(payments.cancelAwaitingOrder(orderId, "PAYMENT_EXPIRED")).isFalse();

        Map<String, Object> order = jdbc.queryForMap("""
                select s.code as status, o.cancellation_reason_code, o.cancelled_at
                from orders o join states s on s.id = o.state_id where o.id = ?""", orderId);
        assertThat(order.get("status")).isEqualTo("CANCELLED");
        assertThat(order.get("cancellation_reason_code")).isEqualTo("PAYMENT_EXPIRED");
        assertThat(order.get("cancelled_at")).isNotNull();
        assertThat(jdbc.queryForList("""
                select s.code from sales sa join states s on s.id = sa.state_id where sa.order_id = ?""",
                String.class, orderId)).containsOnly("CANCELLED");
    }

    @Test
    void expiresOnlyOpenPaymentsPastTheirDeadlineAndPagesByExpiry() {
        String provider = "WOMPI";
        UUID first = pendingPayment(Instant.now().minus(2, ChronoUnit.HOURS));
        UUID second = pendingPayment(Instant.now().minus(1, ChronoUnit.HOURS));
        UUID future = pendingPayment(Instant.now().plus(1, ChronoUnit.HOURS));

        List<OrderPayments.ExpiredCandidate> page = payments.findExpired(provider, null, 1);
        assertThat(page).extracting(OrderPayments.ExpiredCandidate::paymentId).containsExactly(first);
        assertThat(payments.findExpired(provider, page.getFirst(), 10))
                .extracting(OrderPayments.ExpiredCandidate::paymentId).contains(second).doesNotContain(first, future);

        assertThat(locked(first)).isPresent();
        assertThat(locked(future)).isEmpty();
        assertThat(payments.markExpired(first, "Venció sin pago")).isTrue();
        assertThat(payments.markExpired(first, "Venció sin pago")).isFalse();
        assertThat(jdbc.queryForObject("""
                select ps.code from payments p join payment_statuses ps on ps.id = p.payment_status_id
                where p.id = ?""", String.class, first)).isEqualTo("EXPIRED");
    }

    @Test
    void reconcilesOnlyOpenUnexpiredPaymentsOlderThanTheMinimumAge() {
        UUID old = pendingPayment(Instant.now().plus(1, ChronoUnit.HOURS));
        UUID fresh = pendingPayment(Instant.now().plus(1, ChronoUnit.HOURS));
        jdbc.update("update payments set created_at = now() - interval '10 minutes' where id = ?", old);

        List<String> references = tx.execute(status -> payments
                .lockReconciliationCandidates("WOMPI", "SANDBOX", 300, 50).stream()
                .map(OrderPayments.ReconciliationCandidate::reference).toList());

        assertThat(references).contains(reference(old)).doesNotContain(reference(fresh));
        List<OrderPayments.ReconciliationCandidate> production = tx.execute(
                status -> payments.lockReconciliationCandidates("WOMPI", "PRODUCTION", 300, 50));
        assertThat(production).isEmpty();
    }

    @Test
    void listsOnlyActivePaymentMethodsByPrefix() {
        assertThat(placement.isActivePaymentMethod("SIMULATED_CARD")).isTrue();
        assertThat(placement.isActivePaymentMethod("NOPE")).isFalse();
        jdbc.update("update payment_methods set active = false where code = 'SIMULATED_CASH'");
        try {
            assertThat(placement.activePaymentMethods("SIMULATED_"))
                    .extracting(PaymentMethodOption::code).containsExactly("SIMULATED_CARD", "SIMULATED_TRANSFER");
        } finally {
            jdbc.update("update payment_methods set active = true where code = 'SIMULATED_CASH'");
        }
    }

    @Test
    void aFailedPaymentKeepsItsProviderDataAndCanStillExpire() {
        UUID payment = pendingPayment(Instant.now().minus(30, ChronoUnit.MINUTES));
        UUID orderId = jdbc.queryForObject("select order_id from payments where id = ?", UUID.class, payment);
        UUID person = jdbc.queryForObject("select person_id from orders where id = ?", UUID.class, orderId);

        payments.markFailed(payment, "REJECTED", "tx-rechazada", "DECLINED", "Rechazado por el banco");
        payments.flagManualRefund(payment);

        OrderPayment failed = payments.findForBuyer(person, orderId).orElseThrow();
        assertThat(failed.status()).isEqualTo("REJECTED");
        assertThat(failed.providerTransactionId()).isEqualTo("tx-rechazada");
        assertThat(failed.providerStatus()).isEqualTo("DECLINED");
        assertThat(failed.requiresManualRefund()).isTrue();
        assertThat(jdbc.queryForList("""
                select ps.code from payment_events e join payment_statuses ps on ps.id = e.payment_status_id
                where e.payment_id = ? order by e.created_at""", String.class, payment))
                .containsExactlyInAnyOrder("PENDING", "REJECTED");
        assertThat(payments.markExpired(payment, "Venció tras el rechazo")).isTrue();

        jdbc.update("update orders set deleted_at = now() where id = ?", orderId);
        assertThat(payments.findForBuyer(person, orderId)).isEmpty();
    }

    @Test
    void aPaymentLockedElsewhereIsSkippedNotAwaited() throws Exception {
        UUID payment = pendingPayment(Instant.now().minus(20, ChronoUnit.MINUTES));
        CountDownLatch held = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        CompletableFuture<Boolean> holder = CompletableFuture.supplyAsync(() -> tx.execute(status -> {
            boolean found = payments.lockExpired(payment).isPresent();
            held.countDown();
            await(release);
            return found;
        }));
        try {
            assertThat(held.await(10, TimeUnit.SECONDS)).isTrue();
            long start = System.nanoTime();
            assertThat(locked(payment)).as("SKIP LOCKED: la fila bloqueada se omite").isEmpty();
            assertThat(TimeUnit.NANOSECONDS.toSeconds(System.nanoTime() - start)).isLessThan(5);
        } finally {
            release.countDown();
        }
        assertThat(holder.get(10, TimeUnit.SECONDS)).isTrue();
        assertThat(locked(payment)).isPresent();
    }

    private static void await(CountDownLatch latch) {
        try {
            if (!latch.await(10, TimeUnit.SECONDS)) {
                throw new IllegalStateException("timeout");
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }

    private static UUID pendingPayment(Instant expiresAt) {
        String reference = "WOMPI-" + UUID.randomUUID();
        UUID orderId = placement.placeAwaitingPayment(
                new NewOrder(UUID.randomUUID(), address(), "WOMPI", null,
                        List.of(sale(branch, listing, 1, "250000", "0")), null),
                new PendingPayment("WOMPI", reference, UUID.randomUUID().toString(), "SANDBOX", expiresAt));
        return jdbc.queryForObject("select id from payments where order_id = ?", UUID.class, orderId);
    }

    private static Optional<OrderPayments.ExpiredPayment> locked(UUID paymentId) {
        return Optional.ofNullable(tx.execute(status -> payments.lockExpired(paymentId))).flatMap(found -> found);
    }

    private static String reference(UUID paymentId) {
        return jdbc.queryForObject("select provider_reference from payments where id = ?", String.class, paymentId);
    }

    private static NewOrder.NewSale sale(UUID branchId, UUID inventoryId, int units, String unitPrice,
            String shipping) {
        BigDecimal subtotal = new BigDecimal(unitPrice).multiply(BigDecimal.valueOf(units));
        BigDecimal shippingCost = new BigDecimal(shipping);
        return new NewOrder.NewSale(branchId, subtotal, shippingCost, subtotal.add(shippingCost),
                List.of(new NewOrder.NewLine(inventoryId, product, units, new BigDecimal(unitPrice))));
    }

    private static NewOrder.DeliveryAddress address() {
        return new NewOrder.DeliveryAddress("Calle 10 # 5-20", null, "Bogotá", "Bogotá D.C.", "Colombia", null,
                null, null);
    }
}
