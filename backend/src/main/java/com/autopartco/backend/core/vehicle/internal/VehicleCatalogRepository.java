package com.autopartco.backend.core.vehicle.internal;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.util.Collection;
import java.util.List;
import java.util.UUID;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** Lecturas del catálogo maestro make/model/versions (sin entidades propias; solo registros vigentes). */
@Repository
public class VehicleCatalogRepository {
    private final JdbcClient jdbc;

    public VehicleCatalogRepository(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    public List<VehicleOptionView> findMakes() {
        return jdbc.sql("select id, name from make where deleted_at is null order by name, id")
                .query(VehicleCatalogRepository::option)
                .list();
    }

    public List<VehicleOptionView> findModels(UUID makeId) {
        return jdbc.sql("""
                        select id, name from model
                        where make_id = :makeId and deleted_at is null
                        order by name, id
                        """)
                .param("makeId", makeId)
                .query(VehicleCatalogRepository::option)
                .list();
    }

    public List<VehicleOptionView> findVersions(UUID modelId) {
        return jdbc.sql("""
                        select id, version as name from versions
                        where model_id = :modelId and deleted_at is null
                        order by version, id
                        """)
                .param("modelId", modelId)
                .query(VehicleCatalogRepository::option)
                .list();
    }

    public boolean makeExists(UUID makeId) {
        return jdbc.sql("select exists(select 1 from make where id = :makeId and deleted_at is null)")
                .param("makeId", makeId)
                .query(Boolean.class)
                .single();
    }

    public boolean modelExists(UUID modelId) {
        return jdbc.sql("select exists(select 1 from model where id = :modelId and deleted_at is null)")
                .param("modelId", modelId)
                .query(Boolean.class)
                .single();
    }

    /** Marcas vigentes entre {@code ids} (no llamar con colección vacía). */
    public List<VehicleOptionView> findMakesByIds(Collection<UUID> ids) {
        return jdbc.sql("select id, name from make where id in (:ids) and deleted_at is null")
                .param("ids", ids)
                .query(VehicleCatalogRepository::option)
                .list();
    }

    /** Modelos vigentes entre {@code ids} con su marca (no llamar con colección vacía). */
    public List<VehicleRefView> findModelsByIds(Collection<UUID> ids) {
        return jdbc.sql("select id, make_id as parent_id, name from model where id in (:ids) and deleted_at is null")
                .param("ids", ids)
                .query(VehicleCatalogRepository::ref)
                .list();
    }

    /** Versiones vigentes entre {@code ids} con su modelo (no llamar con colección vacía). */
    public List<VehicleRefView> findVersionsByIds(Collection<UUID> ids) {
        return jdbc.sql("""
                        select id, model_id as parent_id, version as name from versions
                        where id in (:ids) and deleted_at is null
                        """)
                .param("ids", ids)
                .query(VehicleCatalogRepository::ref)
                .list();
    }

    private static VehicleOptionView option(ResultSet rs, int row) throws SQLException {
        return new Option(rs.getObject("id", UUID.class), rs.getString("name"));
    }

    private static VehicleRefView ref(ResultSet rs, int row) throws SQLException {
        return new Ref(rs.getObject("id", UUID.class), rs.getObject("parent_id", UUID.class), rs.getString("name"));
    }

    private record Option(UUID id, String name) implements VehicleOptionView {
        @Override
        public UUID getId() {
            return id;
        }

        @Override
        public String getName() {
            return name;
        }
    }

    private record Ref(UUID id, UUID parentId, String name) implements VehicleRefView {
        @Override
        public UUID getId() {
            return id;
        }

        @Override
        public UUID getParentId() {
            return parentId;
        }

        @Override
        public String getName() {
            return name;
        }
    }
}
