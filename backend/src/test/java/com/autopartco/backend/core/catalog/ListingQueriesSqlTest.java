package com.autopartco.backend.core.catalog;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;

import javax.sql.DataSource;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import com.autopartco.backend.support.CoreSchema;

/**
 * SQL de {@link ListingQueries} contra el esquema real (B2): qué listados ve el marketplace (producto, almacén y
 * sucursal activos, con stock, sin borrar), el filtro por vehículo, la compra por claves y las vistas del almacén.
 * Ejecuta las mismas constantes SQL que la clase; el mapeo a respuestas no entra aquí.
 */
@Testcontainers(disabledWithoutDocker = true)
class ListingQueriesSqlTest {
    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(CoreSchema.IMAGE);

    static JdbcTemplate jdbc;
    static UUID store;
    static UUID branch;
    static UUID secondBranch;
    static UUID inactiveBranch;
    static UUID published;
    static UUID universal;
    static UUID otherMake;
    static UUID inactiveProduct;
    static UUID noStock;
    static UUID deletedListing;
    static UUID inInactiveBranch;
    static UUID inInactiveStore;
    static final UUID MAZDA = UUID.randomUUID();
    static final UUID MAZDA_3 = UUID.randomUUID();
    static final UUID KIA = UUID.randomUUID();
    static final UUID KIA_RIO = UUID.randomUUID();
    static final UUID RIO_15 = UUID.randomUUID();

    @BeforeAll
    static void prepare() {
        DataSource dataSource = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(),
                POSTGRES.getPassword());
        CoreSchema db = CoreSchema.load(dataSource);
        jdbc = db.jdbc();
        store = db.store("Lubricantes Andinos", "ACTIVE");
        UUID closedStore = db.store("Almacen Cerrado", "INACTIVE");
        branch = db.branch(store, "Sede A", "ACTIVE");
        inactiveBranch = db.branch(store, "Sede B", "INACTIVE");
        secondBranch = db.branch(store, "Sede C", "ACTIVE");
        UUID closedBranch = db.branch(closedStore, "Sede unica", "ACTIVE");
        UUID manufacturer = db.manufacturer("Mobil");
        UUID category = db.category("LUBRICANTES");

        published = db.product(store, "Aceite 20W50 Mazda", manufacturer, category, "ACTIVE", false);
        universal = db.product(store, "Aceite universal", manufacturer, category, "ACTIVE", true);
        otherMake = db.product(store, "Aceite Kia", manufacturer, category, "ACTIVE", false);
        inactiveProduct = db.product(store, "Aceite retirado", manufacturer, category, "INACTIVE", false);
        noStock = db.product(store, "Aceite agotado", manufacturer, category, "ACTIVE", false);
        deletedListing = db.product(store, "Aceite sin listado", manufacturer, category, "ACTIVE", false);
        inInactiveBranch = db.product(store, "Aceite sede cerrada", manufacturer, category, "ACTIVE", false);
        inInactiveStore = db.product(closedStore, "Aceite almacen cerrado", manufacturer, category, "ACTIVE",
                false);

        db.inventory(branch, published, 5, "38000");
        db.inventory(secondBranch, published, 5, "37000");
        db.inventory(branch, universal, 5, "35000");
        db.inventory(branch, otherMake, 5, "36000");
        db.inventory(branch, inactiveProduct, 5, "30000");
        db.inventory(branch, noStock, 0, "31000");
        UUID deleted = db.inventory(branch, deletedListing, 5, "32000");
        jdbc.update("update inventory set deleted_at = now() where id = ?", deleted);
        db.inventory(inactiveBranch, inInactiveBranch, 5, "33000");
        db.inventory(closedBranch, inInactiveStore, 5, "34000");

        // Mazda (todos los modelos) para «published»; solo Kia Rio 1.5 para «otherMake»; una regla Kia borrada.
        jdbc.update("insert into product_vehicle_rules (product_id, make_id) values (?, ?)", published, MAZDA);
        jdbc.update("""
                insert into product_vehicle_rules (product_id, make_id, model_id, version_id)
                values (?, ?, ?, ?)""", otherMake, KIA, KIA_RIO, RIO_15);
        jdbc.update("""
                insert into product_vehicle_rules (product_id, make_id, deleted_at)
                values (?, ?, now())""", published, KIA);
    }

    @Test
    void marketplaceShowsOnlyActiveListingsWithStock() {
        assertThat(jdbc.queryForList(ListingQueries.PUBLISHED_LISTINGS_SQL).stream()
                .map(row -> row.get("product_id")))
                .containsExactly(published, published, otherMake, universal);
        assertThat(jdbc.queryForList(ListingQueries.PUBLISHED_PRODUCT_IDS_SQL, UUID.class))
                .containsExactlyInAnyOrder(published, universal, otherMake);
        assertThat(jdbc.queryForObject(ListingQueries.PUBLISHED_PRODUCT_COUNT_SQL, Long.class, store)).isEqualTo(3L);
        assertThat(jdbc.queryForList(ListingQueries.PUBLISHED_LISTING_SQL, published).stream()
                .map(row -> row.get("branch_id")))
                .as("el más barato primero")
                .containsExactly(secondBranch, branch);
        assertThat(jdbc.queryForList(ListingQueries.PUBLISHED_LISTING_SQL, noStock)).isEmpty();
        assertThat(jdbc.queryForList(ListingQueries.PUBLISHED_LISTING_SQL, inInactiveStore)).isEmpty();
    }

    @Test
    void vehicleFilterKeepsUniversalAndCoveringRules() {
        assertThat(vehicleListings(MAZDA, null, null)).containsExactlyInAnyOrder(published, universal);
        assertThat(vehicleListings(MAZDA, MAZDA_3, UUID.randomUUID())).containsExactlyInAnyOrder(published, universal);
        assertThat(vehicleListings(KIA, null, null)).containsExactlyInAnyOrder(otherMake, universal);
        assertThat(vehicleListings(KIA, KIA_RIO, RIO_15)).containsExactlyInAnyOrder(otherMake, universal);
        assertThat(vehicleListings(KIA, KIA_RIO, UUID.randomUUID())).containsExactly(universal);
        assertThat(vehicleListings(KIA, UUID.randomUUID(), null)).containsExactly(universal);
    }

    @Test
    void purchaseByKeysIgnoresStockButBrowsingByKeysDoesNot() {
        String keys = "(?::uuid, ?::uuid), (?::uuid, ?::uuid), (?::uuid, ?::uuid)";
        Object[] args = {published, branch, noStock, branch, inactiveProduct, branch};

        // «published» está en dos sucursales: la clave elige solo el listado (y el precio) de la sucursal pedida.
        assertThat(jdbc.queryForList(ListingQueries.PURCHASABLE_LISTINGS_SQL.replace(ListingQueries.KEYS_PLACEHOLDER,
                keys), args).stream().map(row -> row.get("product_id") + "@" + row.get("branch_id")))
                .containsExactlyInAnyOrder(published + "@" + branch, noStock + "@" + branch);
        assertThat(jdbc.queryForList(ListingQueries.PUBLISHED_BY_KEYS_SQL.replace(ListingQueries.KEYS_PLACEHOLDER,
                keys), args).stream().map(row -> row.get("product_id")))
                .containsExactly(published);
        assertThat(jdbc.queryForList(ListingQueries.PUBLISHED_OF_PRODUCTS_SQL.replace(ListingQueries.IDS_PLACEHOLDER,
                "?,?"), published, noStock).stream().map(row -> row.get("product_id")))
                .containsExactly(published, published);
    }

    @Test
    void storeViewsIncludeInactiveButNotDeletedListings() {
        assertThat(jdbc.queryForList(ListingQueries.STORE_LISTINGS_SQL, store).stream()
                .map(row -> row.get("product_id")))
                .contains(inactiveProduct, noStock, inInactiveBranch)
                .doesNotContain(deletedListing, inInactiveStore);
        assertThat(jdbc.queryForList(ListingQueries.STORE_LISTING_SQL, published, store, branch)).hasSize(1);
        assertThat(jdbc.queryForList(ListingQueries.STORE_LISTING_SQL, published, store, inactiveBranch)).isEmpty();
        assertThat(jdbc.queryForList(ListingQueries.STORE_PRODUCT_LISTINGS_SQL, inInactiveBranch, store))
                .singleElement()
                .satisfies(row -> assertThat(row.get("branch_state")).isEqualTo("INACTIVE"));
    }

    @Test
    void methodsWithoutMappingUseTheSqlWithTheirParametersInOrder() {
        ListingQueries queries = new ListingQueries(jdbc, null, null, null, null, null, null, null);

        assertThat(queries.publishedProductCount(store)).isEqualTo(3L);
        assertThat(queries.publishedProductIds()).containsExactlyInAnyOrder(published, universal, otherMake);
        assertThat(queries.publishedProductIdsAmong(store, java.util.List.of(published, inactiveProduct,
                inInactiveStore, published))).containsExactly(published);
    }

    private static java.util.List<Object> vehicleListings(UUID makeId, UUID modelId, UUID versionId) {
        StringBuilder sql = new StringBuilder(ListingQueries.PUBLISHED_LISTINGS_WHERE_SQL)
                .append(ListingQueries.VEHICLE_MATCH_MAKE_SQL);
        java.util.List<Object> args = new java.util.ArrayList<>();
        args.add(makeId);
        if (modelId != null) {
            sql.append(ListingQueries.VEHICLE_MATCH_MODEL_SQL);
            args.add(modelId);
        }
        if (versionId != null) {
            sql.append(ListingQueries.VEHICLE_MATCH_VERSION_SQL);
            args.add(versionId);
        }
        sql.append(ListingQueries.VEHICLE_MATCH_END_SQL).append(ListingQueries.PUBLISHED_LISTINGS_ORDER_SQL);
        return jdbc.queryForList(sql.toString(), args.toArray()).stream().map(row -> row.get("product_id")).distinct()
                .toList();
    }
}
