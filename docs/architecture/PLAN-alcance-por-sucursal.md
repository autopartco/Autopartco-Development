# PLAN — Alcance por sucursal obligatorio (S7)

Versión: v3.0.0 (saneamiento, hallazgo S7). Secuencia: `backend` → `frontend` → `qa-seguridad`.

## 1. Objetivo y alcance

Hoy `branches_collaborators` no lo escribe nadie y solo las preguntas lo leen. Inventario, pedidos, analítica y el tablero aceptan cualquier sucursal del almacén.

Regla aprobada por el usuario el 2026-12-20:
- **Dueño (OWNER) y Administrador (ADMIN)** ven todo el almacén.
- **Los demás roles** (Ventas, Inventario, Mercadeo, Soporte, Consulta, Taller) ven solo sus sucursales asignadas.
- **Sin ninguna sucursal asignada** no ven datos por sucursal. El portal les dice que pidan una asignación.

Entra:
- asignar sucursales a un colaborador (API y portal);
- el alcance en inventario, pedidos, analítica, tablero, la lista de sucursales del portal y las preguntas.

No entra:
- los datos del producto (nombre, referencia, categoría, imágenes, publicación): el catálogo es del almacén. El precio y las existencias de cada listado sí entran;
- citas y servicios: tienen su propia regla de sucursal por servicio;
- reseñas, publicidad, promociones y configuración.

## 2. Componentes y contratos

```java
// core.organization
public sealed interface BranchScope {
    record Store() implements BranchScope {}                    // OWNER o ADMIN
    record Branches(Set<UUID> ids) implements BranchScope {}    // puede estar vacío
    boolean allows(UUID branchId);
    /** branchId pedido → filtro: null = todo; 403 BRANCH_OUT_OF_SCOPE si no está; 403 NO_BRANCH_ASSIGNED si vacío. */
    BranchFilter filter(UUID requestedBranchId);
}
// shared.persistence (lo usan core.inventory, core.order y core.analytics sin depender de organization)
public record BranchFilter(boolean all, List<UUID> ids) {}      // SQL: (:allBranches OR branch_id IN (:branchIds))
StoreAccess.branchScope(String email, UUID storeId): BranchScope
BranchScope.single(UUID requested): UUID                        // reportes de una sola sucursal (ver §3)
StaffDirectory.assignBranches(UUID storeId, UUID collaboratorId, Set<UUID> branchIds)   // reemplaza; valida que sean del almacén
```

API (portal; permiso `COLLABORATOR_MANAGE`):
- `PUT /api/v1/stores/{storeId}/staff/members/{memberId}/branches` con `{branchIds: []}` → `204` (auditado `STAFF_BRANCHES_CHANGED`).
- `GET /staff` devuelve por miembro `branchIds` y `storeWide` (verdadero si es OWNER o ADMIN); no hace falta otro GET.
- La invitación no lleva sucursales (no hay columna en `staff_invitations`): se asignan después de aceptar.

Por endpoint:

| Endpoint | Alcance limitado |
|---|---|
| Listas con `branchId` opcional (movimientos, traslados, stock bajo, export CSV, pedidos, tablero) | `branchId` fuera del alcance → 403; sin `branchId` → solo sus sucursales |
| Reportes de analítica por sucursal (ventas, productos, pronóstico, demanda) | Una sucursal a la vez: la pedida, o la única que tiene; con varias y sin elegir → 400 `BRANCH_REQUIRED` |
| Tablero sin sucursales asignadas | Plan y uso sí; ventas e inventario en cero (no 403, es la portada) |
| Acciones sobre un pedido (detalle, estado, envío, factura) o un traslado (detalle) | Fuera del alcance → 404, sin revelar que existe |
| Acciones donde la sucursal la indica quien llama (ajuste, mínimo, traslado desde, precio y existencias de un listado, alta o baja de listado, alta de producto con existencias) | Fuera del alcance → 403 `BRANCH_OUT_OF_SCOPE` (las sucursales son públicas en el marketplace; no se oculta nada) |
| Importar CSV | Solo filas de sus sucursales; las demás se rechazan con un error por fila |
| Reportes sin dimensión de sucursal (clientes, asociaciones, visibilidad, riesgo de agotado) | Solo `Store`; si no, 403 `STORE_WIDE_REQUIRED` |
| `GET /branches` del portal | Solo sus sucursales |
| Preguntas | `BranchScope` en lugar de la regla actual de permiso o asignación |

## 3. Decisiones

- **El alcance se calcula en el caso de uso, no en el controlador.** Así cada consulta recibe el `BranchFilter` y no se puede olvidar en una ruta nueva. Descartado: un filtro HTTP, porque no ve la sucursal de la entidad.
- **404 en lugar de 403 en las acciones sobre entidades:** no se revela que existen pedidos de otras sucursales.
- **ADMIN ve todo:** lo eligió el usuario. Descartado: limitar también a ADMIN.
- **Analítica de una sucursal a la vez para el personal limitado:** las consultas de `core.analytics` filtran por una sola sucursal y pasarlas a varias es un cambio grande sin beneficio claro; el portal elige por defecto su primera sucursal. Descartado: sumar varias sucursales en cada reporte.
- **Sin asignación no ve nada:** lo eligió el usuario. Al desplegar, los colaboradores actuales que no son dueños ni administradores quedan sin datos hasta que se les asigne una sucursal. Hay que avisar a los almacenes.

## 4. Tareas

**T1 — Alcance y asignación** · Sonnet · `backend`
- Archivos: `core/organization/{BranchScope,BranchFilter,StaffBranches}.java`, `StoreAccess`, `CollaboratorRepository`, `storesuite/staff/**`, `storesuite/branches/BranchController`, `storesuite/questions/StoreQuestionsPortal`.
- Aceptación: `StoreAccessSqlTest`, con Testcontainers, cubre OWNER, ADMIN, SALES con dos sucursales y SALES sin ninguna. Asignar una sucursal de otro almacén → 400. La API de asignación exige `COLLABORATOR_MANAGE`.

**T2 — Inventario, pedidos, analítica y tablero** · Sonnet · `backend`
- Archivos: los casos de uso de `storesuite/{inventory,orders,analytics,dashboard}` y las consultas de `core/{inventory,order,analytics}` que filtran por `branchId`.
- Aceptación: por cada fila de la tabla de §2, una prueba muestra que un colaborador SALES con la sucursal A no ve ni modifica nada de la sucursal B, y que OWNER sí.

**T3 — Portal** · Sonnet · `frontend`
- Contenido:
  - En el equipo: sucursales por miembro (editar y en la invitación). Para OWNER y ADMIN se muestra «Todo el almacén».
  - Los selectores de sucursal solo muestran las del alcance.
  - Sin sucursal: un aviso «Pide a tu administrador que te asigne una sucursal».
- Aceptación: pruebas de componentes y recorrido local con dos cuentas.

**T4 — QA** · Opus · `qa-seguridad`
- Revisar solo el diff: IDOR entre sucursales en cada endpoint de la tabla.

## 5. Riesgos

- **Roles heredados a medida:** solo `OWNER` y `ADMIN` ven todo. Un rol a medida con `COLLABORATOR_MANAGE` queda limitado: solo reparte sus propias sucursales y no puede cambiar las suyas. Esos colaboradores también necesitan una asignación tras el despliegue.
- **Pruebas SQL de inventario:** `core-schema.sql` no tiene `inventory_reorder_policies` ni `stock_transfers`, así que las consultas de exportación, stock bajo, importación y traslados con `IN (:branchIds)` se prueban con dobles y no contra Postgres. Hay que añadirlas cuando T1 de fundación traiga el volcado completo del esquema.

- **Colaboradores actuales sin asignación:** pierden datos al desplegar. T1, T2 y T3 salen en el mismo despliegue, y el dueño los asigna desde el portal.
- **Consultas con `branchId` único:** pasan a `ANY(:ids)`. Hay que revisar que el índice siga sirviendo (`branch_id` está indexado en `sales` e `inventory`).
