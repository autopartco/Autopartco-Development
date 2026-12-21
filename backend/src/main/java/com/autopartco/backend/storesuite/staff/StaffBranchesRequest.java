package com.autopartco.backend.storesuite.staff;

import java.util.Set;
import java.util.UUID;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Sucursales asignadas a un colaborador (reemplaza las anteriores). Vacío = ninguna. */
public record StaffBranchesRequest(@NotNull @Size(max = 200) Set<@NotNull UUID> branchIds) {
}
