package com.autopartco.backend.shared.crypto;

/**
 * Cifra secretos de terceros (credenciales de transportadoras, ERP, cuentas de pago, certificado DIAN) antes de
 * guardarlos. Cada propósito usa su propia clave, derivada de {@code APP_MASTER_KEY}; el resultado lleva la versión de
 * la clave maestra para poder rotarla. Nunca registra el contenido en claro ni en los mensajes de error.
 */
public interface SecretBox {

    /**
     * @param purpose   propósito en minúsculas ({@code carrier}, {@code erp}, {@code payout}, {@code dian-cert}…)
     * @param plaintext secreto en claro
     * @param aad       datos asociados que se autentican sin cifrarse (p. ej. el id de la fila); el mismo valor hace
     *                  falta para abrir. Puede ser vacío, no nulo.
     */
    byte[] seal(String purpose, byte[] plaintext, byte[] aad);

    /** Abre lo que {@link #seal} cerró con el mismo propósito y AAD; si no coinciden lanza {@link SecretBoxException}. */
    byte[] open(String purpose, byte[] sealed, byte[] aad);
}
