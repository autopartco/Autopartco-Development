package com.autopartco.backend.core.identity.web;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * Token de un solo uso de un enlace de correo (verificación, desbloqueo). Va en el cuerpo, no en la URL: así no queda
 * en los logs de nginx ni en el historial (S11). El enlace lo lleva en el fragmento ({@code #token=}).
 */
public record LinkTokenRequest(
        @NotBlank(message = "El token es obligatorio.")
        @Size(max = 200, message = "El token no es válido.")
        String token
) {
}
