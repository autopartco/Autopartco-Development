package com.autopartco.backend.support;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

import javax.sql.DataSource;

import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Esquema de producción para las pruebas SQL de B2 ({@code db/core-schema.sql}) y ayudas para sembrar datos con el
 * mínimo de columnas obligatorias. El script se ejecuta entero en una sola sentencia: el driver JDBC separa las
 * sentencias y respeta los cuerpos {@code $$} de las funciones.
 */
public final class CoreSchema {
    public static final String IMAGE = "postgres:17-alpine";

    private final JdbcTemplate jdbc;

    private CoreSchema(JdbcTemplate jdbc) {
        this.jdbc = jdbc;
    }

    public static CoreSchema load(DataSource dataSource) {
        JdbcTemplate jdbc = new JdbcTemplate(dataSource);
        try (InputStream in = CoreSchema.class.getResourceAsStream("/db/core-schema.sql")) {
            if (in == null) {
                throw new IllegalStateException("No se encontró db/core-schema.sql en el classpath de pruebas.");
            }
            jdbc.execute(new String(in.readAllBytes(), StandardCharsets.UTF_8));
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        return new CoreSchema(jdbc);
    }

    public JdbcTemplate jdbc() {
        return jdbc;
    }

    public UUID state(String code) {
        return jdbc.queryForObject("select id from states where code = ?", UUID.class, code);
    }

    public UUID store(String name, String stateCode) {
        String slug = name.toLowerCase().replaceAll("[^a-z0-9]", "");
        return jdbc.queryForObject("""
                insert into store (business_name, nit, business_email, state)
                values (?, ?, ?, ?) returning id""", UUID.class,
                name, String.valueOf(Math.abs((long) name.hashCode())), slug + "@tienda.test", state(stateCode));
    }

    public UUID branch(UUID storeId, String name, String stateCode) {
        return jdbc.queryForObject("""
                insert into branches (store_id, name, location_id, number_phone, state)
                values (?, ?, ?, '6015550000', ?) returning id""", UUID.class,
                storeId, name, UUID.randomUUID(), state(stateCode));
    }

    public UUID category(String code) {
        return jdbc.queryForObject("insert into categories (code) values (?) returning id", UUID.class, code);
    }

    public UUID manufacturer(String name) {
        return jdbc.queryForObject("insert into manufacturers (name) values (?) returning id", UUID.class, name);
    }

    public UUID product(UUID storeId, String name, UUID manufacturerId, UUID categoryId, String stateCode,
            boolean universal) {
        return jdbc.queryForObject("""
                insert into products (store_id, name, manufacturer_id, category_id, state_id, is_universal)
                values (?, ?, ?, ?, ?, ?) returning id""", UUID.class,
                storeId, name, manufacturerId, categoryId, state(stateCode), universal);
    }

    public UUID inventory(UUID branchId, UUID productId, int stock, String price) {
        return jdbc.queryForObject("""
                insert into inventory (branch_id, product_id, stock, price)
                values (?, ?, ?, ?) returning id""", UUID.class, branchId, productId, stock, new BigDecimal(price));
    }

    public int stock(UUID inventoryId) {
        return jdbc.queryForObject("select stock from inventory where id = ?", Integer.class, inventoryId);
    }
}
