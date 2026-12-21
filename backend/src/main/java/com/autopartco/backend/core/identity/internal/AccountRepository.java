package com.autopartco.backend.core.identity.internal;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import java.util.Optional;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import jakarta.persistence.LockModeType;


public interface AccountRepository extends JpaRepository<Account, UUID> {
    boolean existsByEmailIgnoreCase(String email);

    /** Con persona, estado y tipo en el mismo SELECT: {@code AccountLookup.toRef} los lee en cada petición autenticada. */
    @EntityGraph(attributePaths = {"person", "state", "accountType"})
    Optional<Account> findByEmailIgnoreCase(String email);

    @EntityGraph(attributePaths = {"person", "state", "accountType"})
    @Query("SELECT account FROM Account account WHERE account.id = :id")
    Optional<Account> findRefById(@Param("id") UUID id);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT account FROM Account account WHERE lower(account.email) = lower(:email)")
    Optional<Account> lockByEmail(@Param("email") String email);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT account FROM Account account WHERE account.id = :id")
    Optional<Account> lockById(@Param("id") UUID id);

    /** Cuentas con su persona en una sola consulta (listados). */
    @Query("SELECT account FROM Account account JOIN FETCH account.person LEFT JOIN FETCH account.accountType"
            + " LEFT JOIN FETCH account.state WHERE account.id IN :ids")
    List<Account> findAllWithPersonByIdIn(@Param("ids") Collection<UUID> ids);
}
