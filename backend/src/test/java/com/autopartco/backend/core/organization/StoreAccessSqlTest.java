package com.autopartco.backend.core.organization;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.Optional;
import java.util.UUID;

import javax.sql.DataSource;

import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringBootConfiguration;
import org.springframework.boot.autoconfigure.ImportAutoConfiguration;
import org.springframework.boot.hibernate.autoconfigure.HibernateJpaAutoConfiguration;
import org.springframework.boot.jdbc.autoconfigure.DataSourceAutoConfiguration;
import org.springframework.boot.jdbc.autoconfigure.JdbcTemplateAutoConfiguration;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.transaction.autoconfigure.TransactionAutoConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

import com.autopartco.backend.core.identity.AccountLookup;
import com.autopartco.backend.core.identity.AccountRef;
import com.autopartco.backend.core.organization.internal.CollaboratorRepository;
import com.autopartco.backend.shared.error.BadRequestException;
import com.autopartco.backend.shared.error.NotFoundException;
import com.autopartco.backend.shared.persistence.StateRepository;
import com.autopartco.backend.support.CoreSchema;

/**
 * Consultas JPA de {@link StoreAccess} ({@code CollaboratorRepository}, {@code StoreApplicationRepository}) contra el
 * esquema real (B2): mapeo de entidades a columnas, permisos por rol, colaborador inactivo, solicitud de vendedor
 * pendiente o activa y sucursales asignadas. Contexto mínimo: Hibernate sin DDL y solo los repositorios de
 * organización.
 */
@Testcontainers(disabledWithoutDocker = true)
@ActiveProfiles("test")
@SpringBootTest(classes = StoreAccessSqlTest.TestApp.class, properties = {
        "spring.jpa.hibernate.ddl-auto=none",
        "spring.jpa.properties.hibernate.hbm2ddl.auto=none",
        "spring.jpa.open-in-view=false",
        "spring.main.banner-mode=off"
})
class StoreAccessSqlTest {
    @Container
    static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(CoreSchema.IMAGE);

    static final String OWNER = "owner@tienda.test";
    static final String SELLER = "seller@tienda.test";
    static final String INACTIVE = "inactive@tienda.test";
    static final String ADMIN = "admin@tienda.test";
    static final String SALES = "sales@tienda.test";
    static final UUID OWNER_PERSON = UUID.randomUUID();
    static final UUID SELLER_PERSON = UUID.randomUUID();
    static final UUID INACTIVE_PERSON = UUID.randomUUID();
    static final UUID ADMIN_PERSON = UUID.randomUUID();
    static final UUID SALES_PERSON = UUID.randomUUID();

    static UUID openStore;
    static UUID pendingStore;
    static UUID approvedStore;
    static UUID foreignStore;
    static UUID assignedBranch;
    static UUID deletedBranch;
    static UUID salesCollaborator;
    static UUID ownerOfForeignStore;
    static UUID secondBranch;
    static UUID foreignBranch;

    @DynamicPropertySource
    static void datasource(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
    }

    @BeforeAll
    static void seed() {
        DataSource dataSource = new DriverManagerDataSource(POSTGRES.getJdbcUrl(), POSTGRES.getUsername(),
                POSTGRES.getPassword());
        CoreSchema db = CoreSchema.load(dataSource);
        JdbcTemplate jdbc = db.jdbc();
        UUID manage = permission(jdbc, "INVENTORY_MANAGE");
        UUID view = permission(jdbc, "ORDERS_VIEW");

        openStore = db.store("Tienda Abierta", "ACTIVE");
        pendingStore = db.store("Tienda Pendiente", "ACTIVE");
        approvedStore = db.store("Tienda Aprobada", "ACTIVE");
        application(jdbc, pendingStore, "PENDING_REVIEW");
        application(jdbc, approvedStore, "ACTIVE");
        // Almacén activo, sin solicitud y sin ninguno de estos colaboradores: aislamiento entre almacenes.
        foreignStore = db.store("Tienda Ajena", "ACTIVE");
        role(jdbc, foreignStore, "OWNER", "Propietario", manage, view);

        for (UUID store : new UUID[] {openStore, pendingStore, approvedStore}) {
            UUID owner = role(jdbc, store, "OWNER", "Propietario", manage, view);
            collaborator(jdbc, OWNER_PERSON, store, "ACTIVE", owner);
        }
        UUID seller = role(jdbc, openStore, "SELLER", "Vendedor", view);
        UUID sellerCollaborator = collaborator(jdbc, SELLER_PERSON, openStore, "ACTIVE", seller);
        UUID inactiveCollaborator = collaborator(jdbc, INACTIVE_PERSON, openStore, "INACTIVE", seller);
        collaborator(jdbc, ADMIN_PERSON, openStore, "ACTIVE", role(jdbc, openStore, "ADMIN", "Administrador", view));
        salesCollaborator = collaborator(jdbc, SALES_PERSON, openStore, "ACTIVE",
                role(jdbc, openStore, "SALES", "Ventas", view));
        ownerOfForeignStore = collaborator(jdbc, UUID.randomUUID(), foreignStore, "ACTIVE",
                role(jdbc, foreignStore, "SALES", "Ventas", view));

        assignedBranch = db.branch(openStore, "Sede asignada", "ACTIVE");
        deletedBranch = db.branch(openStore, "Sede borrada", "ACTIVE");
        UUID unlinkedBranch = db.branch(openStore, "Sede desvinculada", "ACTIVE");
        secondBranch = db.branch(openStore, "Sede dos", "ACTIVE");
        foreignBranch = db.branch(foreignStore, "Sede ajena", "ACTIVE");
        jdbc.update("update branches set deleted_at = now() where id = ?", deletedBranch);
        jdbc.update("""
                insert into branches_collaborators (collaborator_id, branch_id) values (?, ?), (?, ?), (?, ?)""",
                sellerCollaborator, assignedBranch, sellerCollaborator, deletedBranch, inactiveCollaborator,
                assignedBranch);
        jdbc.update("""
                insert into branches_collaborators (collaborator_id, branch_id, deleted_at) values (?, ?, now())""",
                sellerCollaborator, unlinkedBranch);
    }

    @Autowired StoreAccess access;
    @Autowired StaffDirectory staffDirectory;

    @Test
    void ownerAndAdminSeeTheWholeStoreAndTheRestOnlyTheirBranches() {
        assertThat(access.branchScope(OWNER, openStore)).isEqualTo(BranchScope.STORE_WIDE);
        assertThat(access.branchScope(ADMIN, openStore)).isEqualTo(BranchScope.STORE_WIDE);
        assertThat(access.branchScope(SELLER, openStore))
                .isEqualTo(new BranchScope.Branches(java.util.Set.of(assignedBranch)));
        assertThat(access.branchScope(INACTIVE, openStore)).isEqualTo(new BranchScope.Branches(java.util.Set.of()));
        assertThat(access.branchScope(OWNER, pendingStore).storeWide()).isFalse();
        assertThat(access.branchScope(OWNER, foreignStore).storeWide()).isFalse();
    }

    @Test
    void assigningBranchesReplacesThePreviousOnesAndOnlyAcceptsBranchesOfTheStore() {
        staffDirectory.assignBranches(openStore, salesCollaborator, java.util.Set.of(assignedBranch, secondBranch));
        assertThat(access.branchScope(SALES, openStore))
                .isEqualTo(new BranchScope.Branches(java.util.Set.of(assignedBranch, secondBranch)));

        staffDirectory.assignBranches(openStore, salesCollaborator, java.util.Set.of(secondBranch));
        assertThat(access.branchScope(SALES, openStore))
                .isEqualTo(new BranchScope.Branches(java.util.Set.of(secondBranch)));

        staffDirectory.assignBranches(openStore, salesCollaborator, java.util.Set.of(assignedBranch, secondBranch));
        assertThat(access.branchScope(SALES, openStore))
                .isEqualTo(new BranchScope.Branches(java.util.Set.of(assignedBranch, secondBranch)));

        assertThatThrownBy(() -> staffDirectory.assignBranches(openStore, salesCollaborator,
                java.util.Set.of(foreignBranch)))
                .isInstanceOfSatisfying(BadRequestException.class,
                        error -> assertThat(error.getCode()).isEqualTo("BRANCH_NOT_IN_STORE"));
        assertThatThrownBy(() -> staffDirectory.assignBranches(openStore, salesCollaborator,
                java.util.Set.of(deletedBranch)))
                .isInstanceOf(BadRequestException.class);
        assertThatThrownBy(() -> staffDirectory.assignBranches(openStore, ownerOfForeignStore,
                java.util.Set.of(assignedBranch)))
                .isInstanceOf(NotFoundException.class);

        staffDirectory.assignBranches(openStore, salesCollaborator, java.util.Set.of());
        assertThat(access.branchScope(SALES, openStore)).isEqualTo(new BranchScope.Branches(java.util.Set.of()));
    }

    @Test
    void ownerHasEveryPermissionOfItsRoleWhileTheStoreIsAccessible() {
        assertThat(access.permissionsFor(OWNER, openStore)).containsExactly("INVENTORY_MANAGE", "ORDERS_VIEW");
        assertThat(access.isOwner(OWNER, openStore)).isTrue();
        assertThat(access.hasPermission(OWNER, approvedStore, "INVENTORY_MANAGE")).isTrue();
        access.requireOwner(OWNER, approvedStore);
    }

    @Test
    void aPendingSellerApplicationBlocksTheStore() {
        assertThat(access.permissionsFor(OWNER, pendingStore)).isEmpty();
        assertThat(access.hasPermission(OWNER, pendingStore, "INVENTORY_MANAGE")).isFalse();
        assertThat(access.isOwner(OWNER, pendingStore)).isFalse();
        assertThatThrownBy(() -> access.requirePermission(OWNER, pendingStore, "ORDERS_VIEW"))
                .isInstanceOf(AccessDeniedException.class);
    }

    @Test
    void membershipInOneStoreGrantsNothingInAnother() {
        for (String email : new String[] {OWNER, SELLER}) {
            assertThat(access.permissionsFor(email, foreignStore)).isEmpty();
            assertThat(access.hasPermission(email, foreignStore, "ORDERS_VIEW")).isFalse();
            assertThat(access.isOwner(email, foreignStore)).isFalse();
            assertThat(access.assignedBranches(email, foreignStore)).isEmpty();
        }
        assertThat(access.isMember(OWNER_PERSON, foreignStore)).isFalse();
    }

    @Test
    void rolesLimitPermissionsAndInactiveCollaboratorsHaveNone() {
        assertThat(access.permissionsFor(SELLER, openStore)).containsExactly("ORDERS_VIEW");
        assertThat(access.hasPermission(SELLER, openStore, "INVENTORY_MANAGE")).isFalse();
        assertThat(access.isOwner(SELLER, openStore)).isFalse();
        assertThat(access.permissionsFor(INACTIVE, openStore)).isEmpty();
        assertThat(access.hasPermission(SELLER, pendingStore, "ORDERS_VIEW")).isFalse();
        assertThat(access.isMember(INACTIVE_PERSON, openStore)).isTrue();
    }

    @Test
    void assignedBranchesSkipDeletedBranchesUnlinkedBranchesAndInactiveCollaborators() {
        assertThat(access.assignedBranches(SELLER, openStore)).containsExactly(assignedBranch);
        assertThat(access.assignedBranches(INACTIVE, openStore)).isEmpty();
    }

    @Test
    void membershipsCarryTheApplicationStatusAndRoles() {
        assertThat(access.storesOf(OWNER))
                .extracting(MyStoreMembership::storeId, MyStoreMembership::applicationStatus,
                        MyStoreMembership::owner)
                .containsExactly(
                        org.assertj.core.groups.Tuple.tuple(openStore, StoreApplicationStatus.ACTIVE, true),
                        org.assertj.core.groups.Tuple.tuple(approvedStore, StoreApplicationStatus.ACTIVE, true),
                        org.assertj.core.groups.Tuple.tuple(pendingStore, StoreApplicationStatus.PENDING_REVIEW,
                                true));
        assertThat(access.storesOf(INACTIVE)).isEmpty();
        assertThat(access.storesOf(OWNER)).allMatch(MyStoreMembership::storeWide);
        assertThat(access.storesOf(ADMIN)).singleElement().satisfies(m -> assertThat(m.storeWide()).isTrue());
        assertThat(access.storesOf(SELLER)).singleElement().satisfies(m -> assertThat(m.storeWide()).isFalse());
    }

    private static UUID permission(JdbcTemplate jdbc, String code) {
        return jdbc.queryForObject("insert into permissions (code, description) values (?, ?) returning id",
                UUID.class, code, code);
    }

    private static UUID role(JdbcTemplate jdbc, UUID store, String code, String name, UUID... permissions) {
        UUID role = jdbc.queryForObject("insert into roles (store_id, code, name) values (?, ?, ?) returning id",
                UUID.class, store, code, name);
        for (UUID permission : permissions) {
            jdbc.update("insert into roles_permissions (role_id, permission_id) values (?, ?)", role, permission);
        }
        return role;
    }

    private static UUID collaborator(JdbcTemplate jdbc, UUID person, UUID store, String state, UUID role) {
        UUID collaborator = jdbc.queryForObject("""
                insert into collaborators (person_id, collab_store_id, state)
                values (?, ?, (select id from states where code = ?)) returning id""", UUID.class,
                person, store, state);
        jdbc.update("insert into roles_collaborators (collaborator_id, role_id) values (?, ?)", collaborator, role);
        return collaborator;
    }

    private static void application(JdbcTemplate jdbc, UUID store, String status) {
        jdbc.update("""
                insert into seller_applications (applicant_account_id, store_id, plan_id, selected_plan_id,
                    legal_type, status)
                values (?, ?, ?, ?, 'LEGAL_ENTITY', ?)""",
                UUID.randomUUID(), store, UUID.randomUUID(), UUID.randomUUID(), status);
    }

    @SpringBootConfiguration
    @ImportAutoConfiguration({DataSourceAutoConfiguration.class, HibernateJpaAutoConfiguration.class,
            TransactionAutoConfiguration.class, JdbcTemplateAutoConfiguration.class})
    @EntityScan(basePackages = "com.autopartco.backend")
    @EnableJpaRepositories(basePackageClasses = {CollaboratorRepository.class, StateRepository.class})
    @Import({StoreAccess.class, StaffDirectory.class})
    static class TestApp {
        @Bean
        AccountLookup accountLookup() {
            AccountLookup lookup = mock(AccountLookup.class);
            when(lookup.findByEmail(anyString())).thenAnswer(call -> switch ((String) call.getArgument(0)) {
                case OWNER -> Optional.of(ref(OWNER_PERSON, OWNER));
                case SELLER -> Optional.of(ref(SELLER_PERSON, SELLER));
                case INACTIVE -> Optional.of(ref(INACTIVE_PERSON, INACTIVE));
                case ADMIN -> Optional.of(ref(ADMIN_PERSON, ADMIN));
                case SALES -> Optional.of(ref(SALES_PERSON, SALES));
                default -> Optional.empty();
            });
            return lookup;
        }

        private static AccountRef ref(UUID person, String email) {
            return new AccountRef(UUID.randomUUID(), person, email, "Persona", "ACTIVE", "PERSON", "Persona");
        }
    }
}
