package com.autopartco.backend.core.organization.internal;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;


public interface CollaboratorRepository extends JpaRepository<Collaborator, UUID> {

    @Query("select count(c) from Collaborator c where c.store.id = :storeId and c.state.code = 'ACTIVE'")
    long countActiveInStore(@Param("storeId") UUID storeId);

    @Query("""
            select case when count(c) > 0 then true else false end
            from Collaborator c
            where c.personId = :personId
              and c.store.id = :storeId
            """)
    boolean existsInStore(@Param("personId") UUID personId, @Param("storeId") UUID storeId);

    Optional<Collaborator> findByIdAndStore_Id(UUID id, UUID storeId);

    /*
     * Variantes "accesibles": además del permiso exigen que el almacén no tenga solicitud o que esté ACTIVE, en la
     * misma consulta (un viaje a la BD en vez de tres; ver StoreAccess).
     */
    @Query("""
            SELECT CASE WHEN COUNT(permission) > 0 THEN true ELSE false END
            FROM Collaborator collaborator
            JOIN collaborator.roles role
            JOIN role.permissions permission
            WHERE collaborator.personId = :personId
              AND collaborator.store.id = :storeId
              AND collaborator.state.code = 'ACTIVE'
              AND permission.code = :permissionCode
              AND (NOT EXISTS (SELECT application FROM StoreApplication application WHERE application.store.id = :storeId)
                   OR EXISTS (SELECT application FROM StoreApplication application WHERE application.store.id = :storeId
                              AND application.status = com.autopartco.backend.core.organization.StoreApplicationStatus.ACTIVE))
            """)
    boolean hasPermissionInAccessibleStore(
            @Param("personId") UUID personId,
            @Param("storeId") UUID storeId,
            @Param("permissionCode") String permissionCode
    );

    @Query("""
            SELECT CASE WHEN COUNT(role) > 0 THEN true ELSE false END
            FROM Collaborator collaborator
            JOIN collaborator.roles role
            WHERE collaborator.personId = :personId
              AND collaborator.store.id = :storeId
              AND collaborator.state.code = 'ACTIVE'
              AND role.code = 'OWNER'
              AND (NOT EXISTS (SELECT application FROM StoreApplication application WHERE application.store.id = :storeId)
                   OR EXISTS (SELECT application FROM StoreApplication application WHERE application.store.id = :storeId
                              AND application.status = com.autopartco.backend.core.organization.StoreApplicationStatus.ACTIVE))
            """)
    boolean isOwnerInAccessibleStore(@Param("personId") UUID personId, @Param("storeId") UUID storeId);

    /** Dueño o Administrador activo de un almacén accesible: ve todas las sucursales (S7). */
    @Query("""
            SELECT CASE WHEN COUNT(role) > 0 THEN true ELSE false END
            FROM Collaborator collaborator
            JOIN collaborator.roles role
            WHERE collaborator.personId = :personId
              AND collaborator.store.id = :storeId
              AND collaborator.state.code = 'ACTIVE'
              AND role.code IN ('OWNER', 'ADMIN')
              AND (NOT EXISTS (SELECT application FROM StoreApplication application WHERE application.store.id = :storeId)
                   OR EXISTS (SELECT application FROM StoreApplication application WHERE application.store.id = :storeId
                              AND application.status = com.autopartco.backend.core.organization.StoreApplicationStatus.ACTIVE))
            """)
    boolean isStoreWideInAccessibleStore(@Param("personId") UUID personId, @Param("storeId") UUID storeId);

    @Query("""
            SELECT DISTINCT permission.code
            FROM Collaborator collaborator
            JOIN collaborator.roles role
            JOIN role.permissions permission
            WHERE collaborator.personId = :personId
              AND collaborator.store.id = :storeId
              AND collaborator.state.code = 'ACTIVE'
              AND (NOT EXISTS (SELECT application FROM StoreApplication application WHERE application.store.id = :storeId)
                   OR EXISTS (SELECT application FROM StoreApplication application WHERE application.store.id = :storeId
                              AND application.status = com.autopartco.backend.core.organization.StoreApplicationStatus.ACTIVE))
            ORDER BY permission.code
            """)
    List<String> findPermissionCodesInAccessibleStore(@Param("personId") UUID personId, @Param("storeId") UUID storeId);

    @Query("""
            select case when count(c) > 0 then true else false end
            from Collaborator c
            join c.roles r
            where c.personId = :personId
              and c.store.id = :storeId
              and c.state.code = 'ACTIVE'
              and r.code = 'OWNER'
            """)
    boolean isOwner(@Param("personId") UUID personId, @Param("storeId") UUID storeId);

    /** Membresías activas de una persona, con su tienda y roles cargados. */
    @Query("""
            SELECT DISTINCT collaborator
            FROM Collaborator collaborator
            JOIN FETCH collaborator.store store
            LEFT JOIN FETCH collaborator.roles role
            WHERE collaborator.personId = :personId
              AND collaborator.state.code = 'ACTIVE'
            ORDER BY store.businessName
            """)
    List<Collaborator> findActiveMembershipsByPersonId(@Param("personId") UUID personId);

    @Query("""
            SELECT DISTINCT permission.code
            FROM Collaborator collaborator
            JOIN collaborator.roles role
            JOIN role.permissions permission
            WHERE collaborator.personId = :personId
              AND collaborator.store.id = :storeId
              AND collaborator.state.code = 'ACTIVE'
            ORDER BY permission.code
            """)
    List<String> findPermissionCodes(
            @Param("personId") UUID personId,
            @Param("storeId") UUID storeId
    );

    /**
     * Sucursales (no borradas) del almacén asignadas a la persona en {@code branches_collaborators}, si es colaboradora
     * activa del almacén.
     */
    @Query(value = """
            SELECT DISTINCT link.branch_id
            FROM branches_collaborators link
            JOIN collaborators collaborator ON collaborator.id = link.collaborator_id
                                           AND collaborator.deleted_at IS NULL
            JOIN states state ON state.id = collaborator.state AND state.code = 'ACTIVE'
            JOIN branches branch ON branch.id = link.branch_id
                                AND branch.deleted_at IS NULL
                                AND branch.store_id = :storeId
            WHERE collaborator.person_id = :personId
              AND collaborator.collab_store_id = :storeId
              AND link.deleted_at IS NULL
            """, nativeQuery = true)
    List<UUID> findAssignedBranchIds(@Param("personId") UUID personId, @Param("storeId") UUID storeId);

    @Query("""
            SELECT CASE WHEN COUNT(permission) > 0 THEN true ELSE false END
            FROM Collaborator collaborator
            JOIN collaborator.roles role
            JOIN role.permissions permission
            WHERE collaborator.personId = :personId
              AND collaborator.store.id = :storeId
              AND collaborator.state.code = 'ACTIVE'
              AND permission.code = :permissionCode
            """)
    boolean hasPermission(
            @Param("personId") UUID personId,
            @Param("storeId") UUID storeId,
            @Param("permissionCode") String permissionCode
    );
}