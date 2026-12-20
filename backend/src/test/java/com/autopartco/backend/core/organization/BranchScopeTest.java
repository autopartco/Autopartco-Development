package com.autopartco.backend.core.organization;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.autopartco.backend.shared.error.BadRequestException;
import com.autopartco.backend.shared.error.ForbiddenException;
import com.autopartco.backend.shared.persistence.BranchFilter;

/** Reglas del alcance por sucursal (S7). */
class BranchScopeTest {
    private final UUID a = UUID.randomUUID();
    private final UUID b = UUID.randomUUID();
    private final UUID other = UUID.randomUUID();

    @Test
    void storeWideSeesEverythingOrTheChosenBranch() {
        assertThat(BranchScope.STORE_WIDE.filter(null)).isEqualTo(BranchFilter.ALL);
        assertThat(BranchScope.STORE_WIDE.filter(other)).isEqualTo(BranchFilter.only(other));
        assertThat(BranchScope.STORE_WIDE.single(null)).isNull();
        BranchScope.STORE_WIDE.requireStoreWide();
    }

    @Test
    void assignedBranchesLimitEveryQuery() {
        BranchScope scope = new BranchScope.Branches(Set.of(a, b));

        assertThat(scope.filter(null).all()).isFalse();
        assertThat(scope.filter(null).ids()).containsExactlyInAnyOrder(a, b);
        assertThat(scope.filter(a)).isEqualTo(BranchFilter.only(a));
        assertThat(scope.allows(other)).isFalse();
        assertThat(scope.allows(null)).isFalse();
        assertThatThrownBy(() -> scope.filter(other)).isInstanceOfSatisfying(ForbiddenException.class,
                error -> assertThat(error.getCode()).isEqualTo("BRANCH_OUT_OF_SCOPE"));
        assertThatThrownBy(scope::requireStoreWide).isInstanceOfSatisfying(ForbiddenException.class,
                error -> assertThat(error.getCode()).isEqualTo("STORE_WIDE_REQUIRED"));
    }

    @Test
    void singleBranchReportsNeedAChoiceWhenThereAreSeveral() {
        assertThat(new BranchScope.Branches(Set.of(a)).single(null)).isEqualTo(a);
        assertThat(new BranchScope.Branches(Set.of(a, b)).single(b)).isEqualTo(b);
        assertThatThrownBy(() -> new BranchScope.Branches(Set.of(a, b)).single(null))
                .isInstanceOfSatisfying(BadRequestException.class,
                        error -> assertThat(error.getCode()).isEqualTo("BRANCH_REQUIRED"));
    }

    @Test
    void withoutBranchesNothingIsVisible() {
        BranchScope scope = new BranchScope.Branches(Set.of());

        assertThatThrownBy(() -> scope.filter(null)).isInstanceOfSatisfying(ForbiddenException.class,
                error -> assertThat(error.getCode()).isEqualTo("NO_BRANCH_ASSIGNED"));
        assertThatThrownBy(() -> scope.single(a)).isInstanceOf(ForbiddenException.class);
    }

    @Test
    void filterSqlParameters() {
        assertThat(BranchFilter.ALL.sqlList()).containsExactly((UUID) null);
        assertThat(BranchFilter.only(a).sqlList()).isEqualTo(List.of(a));
        assertThat(BranchFilter.ALL.sqlIds()).containsExactly((UUID) null);
        assertThatThrownBy(() -> new BranchFilter(false, List.of())).isInstanceOf(IllegalArgumentException.class);
    }
}
