# PLAN — Roles de colaborador y enfoque de la tienda

Estado: aprobado e implementado en `feature/roles-enfoque-tienda` (2026-12-07); la tarea 1 (SQL) queda pendiente de aplicar. Base: v2.18.0.

## 1. Objetivo y alcance

Entra:
- Permisos propios para responder preguntas, responder reseñas, gestionar servicios y gestionar publicidad, que hoy dependen de `STORE_UPDATE` (solo el administrador y el propietario los tienen).
- Tres roles nuevos (Atención al cliente, Marketing, Taller) y ajustes a los roles actuales.
- Cambio de enfoque del negocio (`PARTS`, `SERVICES` o `BOTH`) como acción visible, con vista previa del impacto, para el propietario y el administrador.

No entra:
- Roles personalizados creados por la tienda: se mantienen los predefinidos.
- Alcance por sucursal de los permisos, salvo el filtro de lectura de preguntas que ya existe.
- Diferencias de plan o precio según el enfoque.
- Ocultar secciones del menú según el enfoque: se mantiene la regla «nada se esconde, los permisos deciden».

## 2. Situación actual

### 2.1 Matriz de roles (`core/organization/StaffRoles.java`)

| Permiso | OWNER | ADMIN | SALES | INVENTORY | VIEWER |
|---|---|---|---|---|---|
| STORE_READ | ✓ | ✓ | ✓ | ✓ | ✓ |
| STORE_UPDATE | ✓ | ✓ | | | |
| BRANCH_READ | ✓ | ✓ | ✓ | ✓ | ✓ |
| BRANCH_CREATE/UPDATE/DELETE | ✓ | ✓ | | | |
| PRODUCT_READ | ✓ | ✓ | ✓ | ✓ | ✓ |
| PRODUCT_CREATE/UPDATE/PUBLISH/DELETE/IMAGE_MANAGE | ✓ | ✓ | | ✓ | |
| INVENTORY_ADJUST/TRANSFER | ✓ | ✓ | | ✓ | |
| PROMOTION_READ | ✓ | ✓ | ✓ | | ✓ |
| PROMOTION_CREATE/UPDATE/DELETE | ✓ | ✓ | | | |
| ORDER_READ | ✓ | ✓ | ✓ | | ✓ |
| ORDER_UPDATE, SHIPMENT_UPDATE | ✓ | ✓ | ✓ | | |
| ANALYTICS_READ | ✓ | ✓ | | | ✓ |
| ALERT_MANAGE | ✓ | ✓ | | | |
| COLLABORATOR_READ | ✓ | ✓ | | | ✓ |
| COLLABORATOR_MANAGE | ✓ | ✓ | | | |
| BOOKING_READ/MANAGE | ✓ | ✓ | ✓ | | |
| Plan y pago (`requireOwner`) | ✓ | | | | |

### 2.2 Qué protege `STORE_UPDATE` hoy

Perfil y marca de la tienda, configuración (WhatsApp, correos, citas), enfoque del negocio (`businessType` en `PATCH /stores/{id}`), servicios (`ManageStoreServices`), escritura de publicidad (`StoreAds`), respuestas a reseñas (`StoreReviewsPortal`) y respuestas a preguntas (`StoreQuestionsPortal`).

### 2.3 Huecos

1. Reseñas: solo responden el propietario y el administrador.
2. Preguntas: responden el propietario y el administrador, y además cualquier colaborador con sucursal asignada, aunque sea de solo lectura (rama `scope()` de `StoreQuestionsPortal`). Es una fuga de permiso. En el frontend, el botón «Responder» se muestra a todos y falla con 403.
3. Servicios: un jefe de taller no puede crear ni editar servicios sin ser administrador.
4. Promociones y publicidad: ningún rol que no sea administrador puede crearlas.
5. Citas: solo las atiende `SALES`, y no hay un rol pensado para talleres.
6. `staff-roles.ts` (resumen por áreas del equipo) no incluye citas, preguntas, reseñas ni servicios.

### 2.4 Enfoque del negocio

- Ya existe `store.business_type` (`PARTS`, `SERVICES` o `BOTH`), editable con `STORE_UPDATE` desde un selector dentro de «Tienda → Contacto y presentación». Como está escondido en el formulario de perfil y no explica qué cambia, en la práctica nadie sabe que puede cambiarlo.
- Qué depende del enfoque: el orden del menú (`groupsFor`), la exigencia de productos para completar el perfil (`requiresProducts`), el filtro `businessType` del marketplace y la etiqueta en las tarjetas de servicio.
- No depende del enfoque: la visibilidad de productos y servicios, los límites del plan y las citas.

## 3. Propuesta de permisos y roles

### 3.1 Permisos nuevos (`StorePermissionCodes`)

| Código | Protege | Reemplaza a |
|---|---|---|
| `QUESTION_ANSWER` | Responder y quitar respuestas a preguntas de productos | `STORE_UPDATE` y el atajo por sucursal |
| `REVIEW_REPLY` | Responder y quitar respuestas a reseñas | `STORE_UPDATE` |
| `SERVICE_MANAGE` | Crear, editar, desactivar e ilustrar servicios | `STORE_UPDATE` |
| `AD_MANAGE` | Crear, pausar y cancelar campañas de publicidad | `STORE_UPDATE` |

Las lecturas no cambian (`STORE_READ`, más `ANALYTICS_READ` para publicidad). El enfoque del negocio sigue exigiendo `STORE_UPDATE`.

### 3.2 Matriz propuesta (solo cambios; ✚ = nuevo)

| Rol | Código | Permisos |
|---|---|---|
| Administrador | ADMIN | los actuales + ✚ QUESTION_ANSWER, REVIEW_REPLY, SERVICE_MANAGE, AD_MANAGE |
| Ventas y pedidos | SALES | los actuales + ✚ QUESTION_ANSWER |
| Inventario y productos | INVENTORY | los actuales + ✚ QUESTION_ANSWER |
| ✚ Atención al cliente | SUPPORT | STORE_READ, BRANCH_READ, PRODUCT_READ, ORDER_READ, BOOKING_READ, QUESTION_ANSWER, REVIEW_REPLY |
| ✚ Marketing y promociones | MARKETING | STORE_READ, BRANCH_READ, PRODUCT_READ, PROMOTION_READ/CREATE/UPDATE/DELETE, AD_MANAGE, ANALYTICS_READ, QUESTION_ANSWER, REVIEW_REPLY |
| ✚ Taller y servicios | WORKSHOP | STORE_READ, BRANCH_READ, PRODUCT_READ, SERVICE_MANAGE, BOOKING_READ, BOOKING_MANAGE, QUESTION_ANSWER |
| Solo lectura | VIEWER | sin cambios |
| Propietario | OWNER | todos (incluidos los nuevos) |

## 4. Diseño del cambio de enfoque

Reglas:
1. Lo cambian el propietario y el administrador (`STORE_UPDATE`), en cualquier momento y sin costo.
2. El cambio nunca borra, despublica ni cancela nada. Productos, servicios y citas siguen como estaban.
3. Antes de confirmar se muestra el impacto: productos publicados, servicios activos, citas pendientes o confirmadas, y si el perfil queda incompleto.
4. Si la tienda tiene productos publicados y servicios activos a la vez y elige un enfoque único, la interfaz recomienda «Ambos», sin bloquear el cambio.
5. Efectos: orden del menú, lista de requisitos del perfil, filtro del marketplace y etiqueta en las tarjetas (`ListingsChanged` + `StoreProfileChanged`, ya existentes). El plan no cambia.
6. El enfoque sale del formulario de perfil y pasa a una sección propia, «Enfoque del negocio», al inicio de «Tienda», con tres tarjetas de opción (Repuestos, Servicios, Ambos) y un diálogo de confirmación con el impacto (§7.5 y §22 del sistema de diseño).
7. `PATCH /stores/{id}` sigue aceptando `businessType` por compatibilidad, pero el frontend deja de usarlo.

## 5. Contratos

```
GET  /api/v1/stores/{storeId}/business-type/impact?to={PARTS|SERVICES|BOTH}   (STORE_UPDATE)
200 {
  "from": "PARTS", "to": "SERVICES",
  "publishedProducts": 42, "activeServices": 0, "upcomingBookings": 0,
  "profileIncomplete": false,          // el perfil quedaría incompleto con el nuevo enfoque
  "recommendBoth": false               // publishedProducts>0 && activeServices>0 && to != BOTH
}
400 STORE_BUSINESS_TYPE_INVALID

PUT  /api/v1/stores/{storeId}/business-type   (STORE_UPDATE)
body { "businessType": "SERVICES" }
204                         // también si ya tenía ese enfoque (sin publicar eventos)
400 STORE_BUSINESS_TYPE_INVALID · 403 sin permiso
```

Backend:
- `storesuite/store/ChangeBusinessType.java`: `StoreResponse execute(UUID storeId, String email, BusinessType to)`.
- `storesuite/store/BusinessTypeImpactQuery.java`: `BusinessTypeImpact impact(UUID storeId, String email, BusinessType to)`.
- `StaffRoles.DEFINITIONS`: tres definiciones nuevas más los permisos añadidos (§3.2).

Frontend (`features/portal/api/types.ts`):
```ts
type StorePermission = ... | 'QUESTION_ANSWER' | 'REVIEW_REPLY' | 'SERVICE_MANAGE' | 'AD_MANAGE'
interface BusinessTypeImpact { from: BusinessType; to: BusinessType; publishedProducts: number; activeServices: number; upcomingBookings: number; profileIncomplete: boolean; recommendBoth: boolean }
portalService.businessTypeImpact(storeId, to): Promise<BusinessTypeImpact>
portalService.changeBusinessType(storeId, to): Promise<void>
```

Base de datos (Supabase, nunca en el repo): 4 filas en `permissions`, y en `roles_permissions` se añaden los 4 permisos a toda fila de `roles` que ya tenga `STORE_UPDATE` (propietario, administrador y roles personalizados) y `QUESTION_ANSWER` a las filas con `code` `SALES` o `INVENTORY`.

## 6. Decisiones clave

- Permisos finos en lugar de ampliar `STORE_UPDATE`: dar `STORE_UPDATE` a ventas permitiría editar el perfil y la configuración. Se descartó.
- Se elimina el atajo «responde quien tenga sucursal asignada», porque concedía escritura sin permiso. Para leer se mantiene el filtro por sucursal.
- Sincronización de roles existentes por SQL único y no por un proceso al arrancar: `ensure()` ya resincroniza al asignar un rol, y un proceso al arrancar sumaría viajes a la base de datos (~70 ms cada uno). Se descartó.
- El enfoque no oculta secciones ni datos. Ocultarlos dejaría citas o productos vivos sin pantalla para atenderlos. Se descartó.
- Endpoint propio para el enfoque, en lugar del `PATCH` de perfil, para tener la vista previa del impacto y un único punto de eventos.

## 7. Tareas

### Tarea 1 — Permisos nuevos en Supabase
- Modelo: Haiku · Agente: `database` · Archivos: ninguno (SQL aplicado en Supabase `hwojkaguqmegvdxlcysd`; requiere autorización del usuario).
- Contexto: el esquema tiene `permissions(id, code, …)`, `roles(id, store_id, code, …)` y `roles_permissions(role_id, permission_id)`. Revisar las columnas reales con `list_tables` antes de escribir el SQL.
- Hacer: insertar `QUESTION_ANSWER`, `REVIEW_REPLY`, `SERVICE_MANAGE` y `AD_MANAGE` con su descripción en español. Añadir los 4 a toda fila de `roles` que tenga `STORE_UPDATE`, y `QUESTION_ANSWER` a las filas con `code IN ('SALES','INVENTORY')`. Que sea idempotente (`ON CONFLICT DO NOTHING`).
- Aceptación: `select code from permissions` incluye los 4. Ningún rol con `STORE_UPDATE` queda sin los 4. Repetir el SQL no cambia nada.

### Tarea 2 — Permisos y roles en el backend
- Modelo: Sonnet · Agente: `backend` · Archivos: `core/organization/StorePermissionCodes.java`, `core/organization/StaffRoles.java`, `storesuite/questions/StoreQuestionsPortal.java`, `storesuite/reviews/StoreReviewsPortal.java`, `storesuite/services/ManageStoreServices.java`, `storesuite/advertising/StoreAds.java` y sus pruebas.
- Hacer: añadir las 4 constantes y la matriz §3.2 (`SUPPORT`, `MARKETING`, `WORKSHOP` con nombre y descripción en español). Cambiar las escrituras: preguntas → `QUESTION_ANSWER` (sin el atajo por sucursal en `answer` y `removeAnswer`), reseñas → `REVIEW_REPLY`, servicios → `SERVICE_MANAGE`, `StoreAds.requireWrite` y `requireRead` → `AD_MANAGE` en lugar de `STORE_UPDATE`. Las lecturas quedan igual.
- Aceptación: pruebas con `-Dtest=StaffRolesTest,StoreQuestionsPortalTest,StoreReviewsPortalTest,ManageStoreServicesTest` (crear las que falten) que cubran: VIEWER con sucursal asignada recibe 403 al responder una pregunta; SUPPORT responde preguntas y reseñas; WORKSHOP gestiona servicios; SALES no gestiona servicios. Nunca ejecutar `BackendApplicationTests`.

### Tarea 3 — Cambio de enfoque en el backend
- Modelo: Sonnet · Agente: `backend` · Archivos: `storesuite/store/ChangeBusinessType.java`, `storesuite/store/BusinessTypeImpactQuery.java`, `storesuite/store/BusinessTypeImpact.java`, `storesuite/store/StoreProfileController.java` y sus pruebas.
- Hacer: los endpoints de §5. `ChangeBusinessType` exige `STORE_UPDATE`, delega en `StoreService.update` y publica `StoreProfileChanged` y `ListingsChanged.ofStore` solo si el tipo cambió. El impacto cuenta productos publicados, servicios activos y citas futuras no canceladas; `profileIncomplete` sale de `requiresProducts()` del nuevo tipo con 0 productos publicados.
- Aceptación: `-Dtest=ChangeBusinessTypeTest,BusinessTypeImpactQueryTest`: el cambio se persiste; sin cambio no se publican eventos; `recommendBoth` es verdadero con productos y servicios activos; 403 sin `STORE_UPDATE`.

### Tarea 4 — Permisos en el frontend
- Modelo: Sonnet · Agente: `frontend` · Archivos: `features/portal/api/types.ts`, `lib/sections.ts`, `lib/staff-roles.ts`, `pages/questions-page.tsx`, `pages/reviews-page.tsx`, `pages/services-page.tsx`, `pages/ads/*`, `api/mock/mock-state.ts` y `api/mock/mock-staff-service.ts`.
- Hacer: añadir los 4 permisos al tipo. Mostrar «Responder» en preguntas solo con `can('QUESTION_ANSWER')`, responder reseñas con `REVIEW_REPLY`, editar servicios con `SERVICE_MANAGE` y escribir publicidad con `AD_MANAGE`. La sección «Publicidad» pasa a `['AD_MANAGE','ANALYTICS_READ']`. Añadir a `staff-roles.ts` las áreas «Clientes» (preguntas y reseñas), «Servicios y citas» y la publicidad dentro de promociones. El mock refleja la matriz §3.2 con usuarios de prueba por prefijo (`atencion@`, `marketing@`, `taller@`; `soporte@` ya es personal de plataforma).
- Aceptación: `npm run typecheck`, `lint` y las pruebas de `sections` y `staff-roles` en verde. En el mock (5174), `atencion@` ve «Responder» en preguntas y reseñas, pero no ve el botón de editar servicios, y `taller@` gestiona servicios y citas.

### Tarea 5 — Enfoque del negocio en el frontend
- Modelo: Sonnet · Agente: `frontend` · Archivos: `pages/store-profile-page.tsx`, `components/business-type-section.tsx` (nuevo), `api/types.ts`, `api/http/*` (servicio del portal), `api/mock/mock-portal-service.ts`.
- Hacer: quitar el selector «Tipo de negocio» del formulario de perfil. Crear la sección «Enfoque del negocio» al inicio de «Tienda», con tres tarjetas de opción y la actual marcada. Con `STORE_UPDATE`, elegir otra opción abre un diálogo que carga el impacto y muestra las cifras, el aviso de perfil incompleto y la recomendación de «Ambos». Al confirmar llama a `changeBusinessType` e invalida la tienda para que el menú se reordene. Sin `STORE_UPDATE` la sección es de solo lectura. Seguir `docs/design/AUTOPARTCO_DESIGN_SYSTEM.md` §7.5, §17, §20.15 y §22.
- Aceptación: `typecheck`, `lint` y una prueba del componente (lectura, diálogo, confirmación) en verde. En el mock, `gerente@` cambia de Repuestos a Servicios, el menú pone «Servicios» y «Citas» primero, y los productos siguen publicados.

### Tarea 6 — QA de los cambios
- Modelo: Sonnet · Agente: `qa-seguridad` · Archivos: solo lectura del diff de las tareas 2 a 5.
- Hacer: revisar que ninguna escritura de preguntas, reseñas, servicios o publicidad acepte ya `STORE_UPDATE` sin el permiso nuevo, que no queden accesos indebidos entre tiendas (IDOR por `storeId`) y que el enfoque no altere datos. Ejecutar solo las clases de prueba de las tareas 2 y 3.
- Aceptación: informe sin hallazgos críticos o altos; los menores, en una lista.

Secuencia: 1 → 2 → 3 → 4 → 5 → 6. La 1 va antes del despliegue de la 2, porque `StaffRoles.ensure` falla si falta un permiso en `permissions`.

## 8. Riesgos y puntos a verificar

- Desplegar la tarea 2 sin la 1 rompe la asignación de roles con `SELLER_COLLABORATOR_PERMISSION_NOT_CONFIGURED`.
- Roles personalizados (`roleCode` nulo) sin `STORE_UPDATE` pierden la escritura de preguntas que tenían por sucursal. Es intencional, pero hay que listar en Supabase quiénes son antes de aplicar.
- Verificado: con 0 productos publicados, pasar a `PARTS` o `BOTH` no retira la tienda del marketplace. Solo cambia la guía «catálogo vacío» del inicio del portal.
- El límite `USERS` del plan cuenta los roles nuevos igual que los demás.
- Claves de React Query: tras el cambio de enfoque, invalidar el perfil (`usePortalBusinessType`) y la precarga del menú (`lib/preload.ts`).
