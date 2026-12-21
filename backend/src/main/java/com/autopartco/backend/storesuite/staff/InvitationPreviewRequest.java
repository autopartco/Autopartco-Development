package com.autopartco.backend.storesuite.staff;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Token del enlace de invitación, en el cuerpo y no en la URL (S11). */
public record InvitationPreviewRequest(@NotBlank @Size(max = 200) String token) {
}
