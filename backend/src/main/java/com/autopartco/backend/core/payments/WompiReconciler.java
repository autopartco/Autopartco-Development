package com.autopartco.backend.core.payments;

import java.util.List;

import org.springframework.stereotype.Component;

import lombok.extern.slf4j.Slf4j;

/**
 * Conciliación común de pagos Wompi (ADR 0004 §2.8, B7): para una referencia consulta
 * {@code GET /v1/transactions?reference=} y aplica cada resultado final nuevo con {@link WompiEventSource#RECONCILIATION}
 * por el {@link WompiEventRouter}, que abre su propia transacción y lo deja en {@code payment_provider_events}. Omite las
 * transacciones de otra referencia, las {@code PENDING} y la ya aplicada (mismo id y estado), para no llenar el
 * registro de filas IGNORED. Cada fuente (pedidos, anuncios, suscripciones) elige sus candidatos y lo que hace después
 * (vencer, liberar reservas). Se llama fuera de cualquier transacción: la consulta HTTP no debe retener una
 * conexión de la BD.
 */
@Slf4j
@Component
public class WompiReconciler {

    /**
     * Pago abierto que se va a conciliar. {@code appliedTransactionId}/{@code appliedStatus}: lo último aplicado
     * (ambos nulos si no se sabe; entonces no se omite nada por ya aplicado y el handler sigue siendo idempotente).
     */
    public record Candidate(String reference, String appliedTransactionId, String appliedStatus) {
        public static Candidate of(String reference) {
            return new Candidate(reference, null, null);
        }
    }

    private final WompiClient wompiClient;
    private final WompiEventRouter eventRouter;

    public WompiReconciler(WompiClient wompiClient, WompiEventRouter eventRouter) {
        this.wompiClient = wompiClient;
        this.eventRouter = eventRouter;
    }

    /**
     * Concilia los candidatos en orden; devuelve cuántas transacciones aplicó. Se detiene en el primero si Wompi no
     * responde (el resto queda para la siguiente ronda).
     */
    public int reconcile(List<Candidate> candidates) {
        int applied = 0;
        for (Candidate candidate : candidates) {
            try {
                applied += applyFinal(candidate);
            } catch (WompiUnavailableException exception) {
                log.warn("Wompi reconciliation stopped: {}", exception.getMessage());
                return applied;
            }
        }
        return applied;
    }

    /**
     * Concilia una referencia; devuelve cuántas transacciones aplicó. Un fallo al aplicar una transacción se registra y
     * no detiene las demás.
     *
     * @throws WompiUnavailableException si Wompi no responde: quien llama decide si sigue con otras tareas
     */
    public int applyFinal(Candidate candidate) {
        int applied = 0;
        for (WompiTransaction transaction : wompiClient.findTransactionsByReference(candidate.reference())) {
            if (!candidate.reference().equals(transaction.reference()) || transaction.pending()
                    || alreadyApplied(candidate, transaction)) {
                continue;
            }
            try {
                eventRouter.apply(transaction, WompiEventSource.RECONCILIATION);
                applied++;
            } catch (RuntimeException exception) {
                log.error("Wompi reconciliation failed for reference {} transaction {}",
                        candidate.reference(), transaction.id(), exception);
            }
        }
        return applied;
    }

    private static boolean alreadyApplied(Candidate candidate, WompiTransaction transaction) {
        return transaction.id().equals(candidate.appliedTransactionId())
                && transaction.status().equals(candidate.appliedStatus());
    }
}
