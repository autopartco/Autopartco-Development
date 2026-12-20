package com.autopartco.backend.core.inventory.internal;

import java.util.List;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

/**
 * Stock y precio por sucursal. Las consultas de listado (que cruzan sucursal, almacén y producto) viven en
 * {@code catalog.ListingQueries}.
 */
public interface InventoryRepository extends JpaRepository<Inventory, UUID> {

    @Query("select i from Inventory i where i.branchId = :branchId and i.productId = :productId")
    List<Inventory> findListings(@Param("branchId") UUID branchId, @Param("productId") UUID productId);

    @Modifying
    @Query("update Inventory i set i.deletedAt = current_timestamp where i.productId = :productId")
    void softDeleteAllForProduct(@Param("productId") UUID productId);

    @Query("select count(i) from Inventory i where i.productId = :productId")
    long countListingsOfProduct(@Param("productId") UUID productId);

    /** Borrado lógico de un listado vigente de una sucursal del almacén. Devuelve las filas afectadas (0 o 1). */
    @Modifying
    @Query(value = """
            update inventory set deleted_at = now(), updated_at = now(), version = coalesce(version, 0) + 1
            where branch_id = :branchId and product_id = :productId and deleted_at is null
              and exists (select 1 from branches b where b.id = inventory.branch_id and b.store_id = :storeId)
            """, nativeQuery = true)
    int softDeleteListing(
            @Param("storeId") UUID storeId,
            @Param("branchId") UUID branchId,
            @Param("productId") UUID productId
    );

    /**
     * Reactiva un listado borrado lógicamente: {@code uq_inventory_branch_product} no es parcial, así que no se puede
     * insertar otra fila para la misma sucursal y producto. No toca el stock: lo fija después {@code StockLedger}.
     * Devuelve las filas reactivadas (0 o 1).
     */
    @Modifying
    @Query(value = """
            update inventory set deleted_at = null, price = :price,
                   updated_at = now(), version = coalesce(version, 0) + 1
            where branch_id = :branchId and product_id = :productId and deleted_at is not null
            """, nativeQuery = true)
    int restoreListing(
            @Param("branchId") UUID branchId,
            @Param("productId") UUID productId,
            @Param("price") java.math.BigDecimal price
    );

    /** Cambia el precio sin cargar la entidad (el stock lo cambia {@code StockLedger} por JDBC). */
    @Modifying
    @Query(value = """
            update inventory set price = :price, updated_at = now(), version = coalesce(version, 0) + 1
            where id = :id and deleted_at is null
            """, nativeQuery = true)
    int updatePrice(@Param("id") UUID id, @Param("price") java.math.BigDecimal price);

    /**
     * Conteos de listados de un almacén (sucursales no borradas). Poco stock: {@code 0 < stock ≤} punto de reorden de
     * la política vigente ({@code inventory_reorder_policies.valid_to IS NULL}), o 3 sin política.
     */
    @Query(value = """
            select count(*) as listings,
                   count(*) filter (where i.stock <= 0) as outOfStock,
                   count(*) filter (where i.stock > 0 and i.stock <= coalesce(rp.reorder_point, 3)) as lowStock
            from inventory i
            join branches b on b.id = i.branch_id and b.deleted_at is null
            left join inventory_reorder_policies rp on rp.inventory_id = i.id and rp.valid_to is null
            where i.deleted_at is null and b.store_id = :storeId
              and (cast(:branchId as uuid) is null or i.branch_id = cast(:branchId as uuid))
            """, nativeQuery = true)
    StockCounts countStockForStore(@Param("storeId") UUID storeId, @Param("branchId") UUID branchId);

    /** Como {@link #countStockForStore}, solo de las sucursales {@code branchIds} (no vacío). */
    @Query(value = """
            select count(*) as listings,
                   count(*) filter (where i.stock <= 0) as outOfStock,
                   count(*) filter (where i.stock > 0 and i.stock <= coalesce(rp.reorder_point, 3)) as lowStock
            from inventory i
            join branches b on b.id = i.branch_id and b.deleted_at is null
            left join inventory_reorder_policies rp on rp.inventory_id = i.id and rp.valid_to is null
            where i.deleted_at is null and b.store_id = :storeId
              and i.branch_id in (:branchIds)
            """, nativeQuery = true)
    StockCounts countStockForBranches(@Param("storeId") UUID storeId,
            @Param("branchIds") java.util.Collection<UUID> branchIds);

    interface StockCounts {
        long getListings();

        long getOutOfStock();

        long getLowStock();
    }
}
