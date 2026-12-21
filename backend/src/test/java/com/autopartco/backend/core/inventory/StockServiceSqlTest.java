package com.autopartco.backend.core.inventory;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;

import javax.sql.DataSource;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import com.autopartco.backend.support.CoreSchema;

/**
 * SQL de {@link StockService} contra el esquema real (B2): descuento atómico solo con stock suficiente y sobre el
 * listado vivo, devolución sumada por listado y la carrera por la última unidad entre dos compras.
 */
@Testcontainers(disabledWithoutDocker = true)
class StockServiceSqlTest {
    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(CoreSchema.IMAGE);

    static CoreSchema db;
    static StockService stock;
    static TransactionTemplate tx;
    static UUID branch;
    static UUID otherBranch;
    static UUID product;
    static UUID otherProduct;

    UUID listing;
    UUID otherListing;

    @BeforeAll
    static void prepare() {
        DataSource dataSource = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(),
                POSTGRES.getPassword());
        db = CoreSchema.load(dataSource);
        stock = new StockService(null, JdbcClient.create(dataSource), null, event -> {
        });
        tx = new TransactionTemplate(new DataSourceTransactionManager(dataSource));
        UUID store = db.store("Repuestos Norte", "ACTIVE");
        branch = db.branch(store, "Sede centro", "ACTIVE");
        otherBranch = db.branch(store, "Sede sur", "ACTIVE");
        UUID manufacturer = db.manufacturer("Bosch");
        UUID category = db.category("FRENOS");
        product = db.product(store, "Pastillas de freno", manufacturer, category, "ACTIVE", false);
        otherProduct = db.product(store, "Disco de freno", manufacturer, category, "ACTIVE", false);
    }

    @BeforeEach
    void resetListings() {
        db.jdbc().update("delete from inventory");
        listing = db.inventory(branch, product, 3, "45000");
        otherListing = db.inventory(otherBranch, otherProduct, 2, "90000");
    }

    @Test
    void decrementsWhenStockIsEnoughAndReturnsTheNewStockAndPrice() {
        Optional<StockDecrement> decrement = stock.decrementIfAvailable(branch, product, 2);

        assertThat(decrement).hasValueSatisfying(value -> {
            assertThat(value.inventoryId()).isEqualTo(listing);
            assertThat(value.newStock()).isEqualTo(1);
            assertThat(value.price()).isEqualByComparingTo("45000");
        });
        assertThat(db.stock(listing)).isEqualTo(1);
        assertThat(db.jdbc().queryForObject("select version from inventory where id = ?", Long.class, listing))
                .isEqualTo(1L);
    }

    @Test
    void doesNotDecrementBeyondStockNorOnADeletedListing() {
        assertThat(stock.decrementIfAvailable(branch, product, 4)).isEmpty();
        assertThat(db.stock(listing)).isEqualTo(3);

        db.jdbc().update("update inventory set deleted_at = now() where id = ?", listing);
        assertThat(stock.decrementIfAvailable(branch, product, 1)).isEmpty();
        assertThat(stock.availableStock(branch, product)).isZero();
    }

    @Test
    void returnsStockAddingUnitsPerListing() {
        stock.returnStock(List.of(new StockReturn(listing, 1), new StockReturn(otherListing, 2),
                new StockReturn(listing, 4)));

        assertThat(db.stock(listing)).isEqualTo(8);
        assertThat(db.stock(otherListing)).isEqualTo(4);
        assertThat(stock.availableStock(branch, product)).isEqualTo(8);
    }

    @Test
    void onlyOneOfTwoConcurrentPurchasesGetsTheLastUnit() throws Exception {
        db.jdbc().update("update inventory set stock = 1 where id = ?", listing);
        CountDownLatch firstDecremented = new CountDownLatch(1);
        CountDownLatch releaseFirst = new CountDownLatch(1);

        CompletableFuture<Optional<StockDecrement>> first = CompletableFuture.supplyAsync(() -> tx.execute(status -> {
            Optional<StockDecrement> result = stock.decrementIfAvailable(branch, product, 1);
            firstDecremented.countDown();
            await(releaseFirst);
            return result;
        }));
        assertThat(firstDecremented.await(10, TimeUnit.SECONDS)).isTrue();

        CompletableFuture<Optional<StockDecrement>> second = CompletableFuture.supplyAsync(
                () -> tx.execute(status -> stock.decrementIfAvailable(branch, product, 1)));
        assertThat(waitForLockWait()).as("la segunda compra espera el bloqueo de la fila").isTrue();
        assertThat(second).isNotDone();

        releaseFirst.countDown();
        assertThat(first.get(10, TimeUnit.SECONDS)).isPresent();
        assertThat(second.get(10, TimeUnit.SECONDS)).isEmpty();
        assertThat(db.stock(listing)).isZero();
    }

    @Test
    void decrementsTheWholeCartInOneStatementAndSkipsTheShortLines() {
        db.jdbc().update("update inventory set deleted_at = now() where id = ?", otherListing);
        UUID third = db.inventory(otherBranch, product, 1, "47000");
        List<StockService.StockRequest> cart = List.of(
                new StockService.StockRequest(branch, product, 2),
                new StockService.StockRequest(otherBranch, product, 2),
                new StockService.StockRequest(otherBranch, otherProduct, 1));

        Map<StockService.ListingRef, StockDecrement> applied = stock.decrementAllIfAvailable(cart);

        assertThat(applied).containsOnlyKeys(new StockService.ListingRef(branch, product));
        assertThat(applied.get(new StockService.ListingRef(branch, product))).satisfies(value -> {
            assertThat(value.inventoryId()).isEqualTo(listing);
            assertThat(value.newStock()).isEqualTo(1);
            assertThat(value.price()).isEqualByComparingTo("45000");
        });
        assertThat(db.stock(listing)).isEqualTo(1);
        assertThat(db.stock(third)).isEqualTo(1);
        assertThat(db.stock(otherListing)).isEqualTo(2);
        assertThat(stock.availableStocks(cart)).containsExactlyInAnyOrderEntriesOf(Map.of(
                new StockService.ListingRef(branch, product), 1,
                new StockService.ListingRef(otherBranch, product), 1));
        assertThat(stock.decrementAllIfAvailable(List.of())).isEmpty();
    }

    @Test
    void onlyOneOfTwoConcurrentCartsGetsTheLastUnit() throws Exception {
        db.jdbc().update("update inventory set stock = 1 where id = ?", listing);
        List<StockService.StockRequest> cart = List.of(new StockService.StockRequest(branch, product, 1),
                new StockService.StockRequest(otherBranch, otherProduct, 1));
        CountDownLatch firstDecremented = new CountDownLatch(1);
        CountDownLatch releaseFirst = new CountDownLatch(1);

        CompletableFuture<Map<StockService.ListingRef, StockDecrement>> first = CompletableFuture.supplyAsync(
                () -> tx.execute(status -> {
                    Map<StockService.ListingRef, StockDecrement> result = stock.decrementAllIfAvailable(cart);
                    firstDecremented.countDown();
                    await(releaseFirst);
                    return result;
                }));
        assertThat(firstDecremented.await(10, TimeUnit.SECONDS)).isTrue();

        CompletableFuture<Map<StockService.ListingRef, StockDecrement>> second = CompletableFuture.supplyAsync(
                () -> tx.execute(status -> stock.decrementAllIfAvailable(cart)));
        assertThat(waitForLockWait()).as("el segundo carrito espera el bloqueo de las filas").isTrue();
        assertThat(second).isNotDone();

        releaseFirst.countDown();
        assertThat(first.get(10, TimeUnit.SECONDS)).hasSize(2);
        assertThat(second.get(10, TimeUnit.SECONDS)).containsOnlyKeys(new StockService.ListingRef(otherBranch,
                otherProduct));
        assertThat(db.stock(listing)).isZero();
        assertThat(db.stock(otherListing)).isZero();
    }

    /** {@code true} cuando otra conexión queda esperando un bloqueo de fila (la segunda compra). */
    private static boolean waitForLockWait() throws InterruptedException {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (System.nanoTime() < deadline) {
            Integer waiting = db.jdbc().queryForObject("""
                    select count(*) from pg_stat_activity
                    where datname = current_database() and wait_event_type = 'Lock'""", Integer.class);
            if (waiting != null && waiting > 0) {
                return true;
            }
            Thread.sleep(20);
        }
        return false;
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
}
