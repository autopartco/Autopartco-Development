package com.autopartco.backend.marketplace.checkout;

import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionOperations;
import org.springframework.transaction.support.TransactionTemplate;

import com.autopartco.backend.core.order.OrderPayments;
import com.autopartco.backend.core.payments.PaymentSettings;
import com.autopartco.backend.core.payments.WompiEventSource;
import com.autopartco.backend.core.payments.WompiReconciler;

/**
 * Conciliación de pagos Wompi del marketplace (ADR 0004 §2.8): toma los pagos abiertos (también los vencidos que aún no
 * se cerraron, para no cancelar un pago aprobado tarde) y con más de
 * {@value #MIN_AGE_SECONDS} s ({@code FOR UPDATE SKIP LOCKED} en una transacción corta), consulta
 * {@code GET /v1/transactions?reference=} fuera de cualquier transacción y aplica cada resultado final nuevo con
 * {@link WompiEventSource#RECONCILIATION} con {@link WompiReconciler}.
 */
@Service
class ReconcilePendingPayments {
    static final long MIN_AGE_SECONDS = 120;

    private final OrderPayments orderPayments;
    private final WompiReconciler reconciler;
    private final PaymentSettings paymentSettings;
    private final TransactionOperations transactions;

    @Autowired
    ReconcilePendingPayments(
            OrderPayments orderPayments,
            WompiReconciler reconciler,
            PaymentSettings paymentSettings,
            PlatformTransactionManager transactionManager
    ) {
        this(orderPayments, reconciler, paymentSettings, new TransactionTemplate(transactionManager));
    }

    ReconcilePendingPayments(
            OrderPayments orderPayments,
            WompiReconciler reconciler,
            PaymentSettings paymentSettings,
            TransactionOperations transactions
    ) {
        this.orderPayments = orderPayments;
        this.reconciler = reconciler;
        this.paymentSettings = paymentSettings;
        this.transactions = transactions;
    }

    /** Concilia hasta {@code limit} pagos; devuelve cuántas transacciones aplicó. Se detiene si Wompi no responde. */
    public int reconcile(int limit) {
        List<OrderPayments.ReconciliationCandidate> candidates = transactions.execute(status ->
                orderPayments.lockReconciliationCandidates(
                        MarketplacePaymentLinks.PROVIDER,
                        paymentSettings.wompiEnvironment().name(),
                        MIN_AGE_SECONDS,
                        limit));
        if (candidates == null || candidates.isEmpty()) {
            return 0;
        }
        return reconciler.reconcile(candidates.stream()
                .map(candidate -> new WompiReconciler.Candidate(candidate.reference(),
                        candidate.providerTransactionId(), candidate.providerStatus()))
                .toList());
    }
}
