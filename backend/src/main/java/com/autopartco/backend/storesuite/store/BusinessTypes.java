package com.autopartco.backend.storesuite.store;

import java.util.Locale;

import com.autopartco.backend.core.organization.BusinessType;
import com.autopartco.backend.shared.error.BadRequestException;

final class BusinessTypes {
    private BusinessTypes() {
    }

    /** @throws BadRequestException {@code STORE_BUSINESS_TYPE_INVALID} si no es {@code PARTS}, {@code SERVICES} ni {@code BOTH} */
    static BusinessType parse(String value) {
        if (value != null) {
            String normalized = value.trim().toUpperCase(Locale.ROOT);
            for (BusinessType type : BusinessType.values()) {
                if (type.name().equals(normalized)) {
                    return type;
                }
            }
        }
        throw new BadRequestException("STORE_BUSINESS_TYPE_INVALID", "Elige repuestos, servicios o ambos.");
    }
}
