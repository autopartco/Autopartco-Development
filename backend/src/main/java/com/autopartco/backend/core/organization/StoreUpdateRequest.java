package com.autopartco.backend.core.organization;

import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

import org.jspecify.annotations.Nullable;

public record StoreUpdateRequest(
        @Size(max = 255, message = "El nombre del almacén no puede superar 255 caracteres.")
        @Pattern(regexp = "(?s).*\\S.*", message = "El nombre del almacén no puede estar vacío.")
        @Nullable String businessName,

        @Size(max = 20, message = "El NIT no puede superar 20 caracteres.")
        @Pattern(regexp = "(?s).*\\S.*", message = "El NIT no puede estar vacío.")
        @Nullable String nit,

        @Email(message = "El correo del almacén debe tener un formato válido.")
        @Size(max = 200, message = "El correo no puede superar 200 caracteres.")
        @Pattern(regexp = "(?s).*\\S.*", message = "El correo no puede estar vacío.")
        @Nullable String businessEmail,

        @Size(max = 1000, message = "La descripción no puede superar 1000 caracteres.")
        @Nullable String description,
        @Valid
        @Nullable StorePublicContactRequest publicProfile,
        /** Opcional: repuestos, servicios o ambos. */
        @Nullable BusinessType businessType
) {
    public StoreUpdateRequest(String businessName, String nit, String businessEmail, String description,
            StorePublicContactRequest publicProfile) {
        this(businessName, nit, businessEmail, description, publicProfile, null);
    }

    @AssertTrue(message = "Debe proporcionar al menos un dato permitido para actualizar.")
    public boolean hasChanges() {
        return businessName != null || nit != null || businessEmail != null || description != null
                || businessType != null || (publicProfile != null && publicProfile.hasChanges());
    }
}