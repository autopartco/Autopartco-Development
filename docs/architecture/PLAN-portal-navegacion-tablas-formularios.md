# PLAN: navegación, tablas y formularios del portal

## Objetivo y alcance

El portal del almacén (`/portal/:storeId/*`) se siente básico. Hay tres problemas:

- **Menú:** una lista plana de 18 ítems en 3 grupos, todos con el mismo peso. En 1440×900 hay que hacer scroll para llegar a «Servicios», y los nombres de «Tienda», «Configuración» y «Plan» se confunden entre sí.
- **Tablas:** encima de cada tabla hay una rejilla de 4 a 6 `<select>` nativos con etiqueta. Las filas no tienen hover ni acciones visibles, las fechas son largas y en monoespaciada, y el botón «Columnas» queda suelto.
- **Formularios:** los `<select>` son nativos y debajo de cada campo hay un párrafo de ayuda. Algunas páginas (Configuración) son una columna estrecha, y el botón de guardar deshabilitado se ve lavado.

**Entra:** la carcasa del portal (menú lateral y barra superior) y los componentes compartidos `SelectField`, `DataTable`, `FormSection` y una barra de filtros nueva. También aplicarlos a las páginas del portal que ya usan esos componentes.

**No entra:** el backend, los endpoints, la consola `/admin`, el marketplace, los gráficos (§20) y cualquier funcionalidad nueva.

## Componentes y responsabilidades

| Componente | Archivo | Cambio |
|---|---|---|
| Grupos del menú | `features/portal/lib/sections.ts` | Reagrupar por tarea y añadir `collapsible` |
| Menú lateral | `features/portal/layout/portal-nav.tsx` | Grupos plegables y estado guardado; badges de pendientes en Pedidos y Citas |
| Barra superior | `portal-layout.tsx`, `layout/*` | Quitar el enlace redundante «Mis almacenes» (ya está en el selector de tienda) |
| Lista desplegable | `features/portal/components/form-controls.tsx` (`SelectField`) | Usar Base UI `Select` (`components/ui/select.tsx`) con la misma API |
| Barra de filtros | `components/common/filter-bar.tsx` (nuevo) | Búsqueda, chips rápidos, «Más filtros» en un popover y filtros activos que se pueden quitar |
| Tabla | `components/common/data-table.tsx` | Hover, `rowHref`, acciones por fila, encabezado fijo, densidad, pie con conteo |
| Sección de formulario | `components/common/form-section.tsx` | Layout `split` (título a la izquierda, campos a la derecha en `lg`) |
| Barra de guardado | `components/common/save-bar.tsx` (nuevo) | Barra fija abajo que aparece con cambios sin guardar |

## Contratos

```ts
// sections.ts: nuevos grupos (mismo PortalSection, mismos permisos y rutas)
type PortalSectionGroup = { label: string; items: PortalSection[]; collapsible?: boolean }
// Orden: Hoy (Inicio, Pedidos, Citas) · Catálogo (Productos, Servicios, Inventario)
//        · Clientes (Reseñas, Preguntas) · Crecer (Ventas, Inteligencia, Promociones, Publicidad)
//        · Mi almacén [collapsible] (Tienda, Sucursales, Equipo, Configuración, Plan y suscripción)
// «Alertas» sale del menú: ya está en la campana de la cabecera (la ruta /alertas se queda).
// localStorage `autopartco:portal-nav-collapsed` = string[] con las etiquetas de los grupos plegados.

// filter-bar.tsx
interface FilterBarProps {
  search: { value: string; onChange(v: string): void; placeholder: string; label: string }
  quick?: { value: string; onChange(v: string): void; options: { value: string; label: string; count?: number }[]; label: string }
  more?: { id: string; label: string; value: string; onChange(v: string): void; options: { value: string; label: string }[] }[]
  onClearAll(): void          // «Limpiar filtros», visible solo con algún filtro activo
  trailing?: ReactNode        // p. ej. el selector de columnas de DataTable
}

// data-table.tsx: props nuevas, todas opcionales y retrocompatibles
interface DataTableProps<T> {
  rowHref?: (row: T) => string            // la fila completa navega (enlace real en la primera celda)
  rowActions?: (row: T) => ReactNode      // un menú «⋯» por fila, siempre en la última columna
  density?: 'comfortable' | 'compact'     // compacta: filas de 40 px
  stickyHeader?: boolean                  // por defecto true
  columnsMenuSlot?: (menu: ReactNode) => void  // o exportar <DataTableColumnsMenu>, para ubicarlo en FilterBar.trailing
}

// form-section.tsx
interface FormSectionProps { layout?: 'stacked' | 'split' }   // 'split' = grid lg:grid-cols-[18rem_1fr]

// save-bar.tsx
interface SaveBarProps { dirty: boolean; saving: boolean; onSave(): void; onDiscard(): void; error?: string }

// utilidades de fecha (lib/format): formatShortDateTime(iso) -> «4 dic, 15:00»; fuente normal, no monoespaciada
```

## Decisiones

- **Reagrupar el menú por tarea en lugar de por área técnica.** Así el gerente encuentra lo urgente arriba. Plegar solo «Mi almacén», que es la configuración y se usa poco. *Descartado:* un rail de solo iconos, porque con 17 secciones los iconos solos son ambiguos (§8.6).
- **Mantener la API de `SelectField` y cambiar su interior.** Las 76 instancias en 41 archivos se actualizan sin tocar páginas. *Descartado:* migrar página por página.
- **Usar `FilterBar` en vez de una rejilla de selects.** Un filtro de estado como chips cubre el 80 % de los casos, y lo demás va en «Más filtros». Esto cumple §21, que limita los controles visibles.
- **Ayuda de campo en `HelpHint`** (con la regla ya existente en §21) cuando pase de una línea. La ayuda corta (≤ 60 caracteres) se queda visible.
- **Una sola `SaveBar` para todos los formularios de ajustes.** Reemplaza los botones «Guardar» lavados al final de cada página.

## Tareas

### Tarea 1: Reglas en el sistema de diseño
- **Modelo:** Sonnet · **Agente:** `arquitecto`
- **Archivos:** `docs/design/AUTOPARTCO_DESIGN_SYSTEM.md`
- **Instrucción:** añadir el §7.5 «Portal: navegación, filtros y formularios» con las reglas de este plan: grupos por tarea con un máximo de 5 ítems, un solo grupo plegable, `FilterBar` (como máximo búsqueda + 1 grupo de chips visible), tabla con hover/`rowHref`/acciones «⋯», `FormSection layout="split"` en ajustes y `SaveBar`. Añadir 3 casillas al §17.
- **Aceptación:** el §7.5 existe, no contradice §8.2/§8.5/§21 y el §17 tiene las 3 casillas.

### Tarea 2: Menú lateral reagrupado y plegable
- **Modelo:** Sonnet · **Agente:** `frontend`
- **Archivos:** `features/portal/lib/sections.ts`, `features/portal/layout/portal-nav.tsx`, `features/portal/components/portal-layout.tsx`
- **Contexto:** contratos de `sections.ts` en este plan. Los permisos y las rutas no cambian. La paleta de comandos (`command-palette.tsx`) usa `PORTAL_SECTION_GROUPS` y tiene que seguir funcionando.
- **Aceptación:** en 1440×900 caben todos los ítems sin scroll, con «Mi almacén» plegado. El estado plegado sobrevive a una recarga. Pedidos y Citas muestran un contador de pendientes cuando hay. El grupo que contiene la ruta activa se abre solo. `SectionLabel` muestra el nuevo grupo. `npm run lint` y `npm run build` pasan.

### Tarea 3: `SelectField` con Base UI Select
- **Modelo:** Sonnet · **Agente:** `frontend`
- **Archivos:** `features/portal/components/form-controls.tsx`, `components/ui/select.tsx` (si hace falta un ajuste de estilo)
- **Contexto:** la API no cambia (`id`, `label`, `hint`, `error`, `optional`, `placeholder`, `options`, `value`, `onChange`, `disabled`). `onChange` tiene que seguir recibiendo un evento compatible o adaptar las llamadas: revisar las 76 instancias con `grep -rn "<SelectField" src/features`. Se conservan `aria-invalid`, `aria-describedby` y la navegación por teclado.
- **Aceptación:** ninguna página del portal muestra un `<select>` nativo (`document.querySelectorAll('select').length === 0` en Productos, Pedidos, Nuevo producto y Configuración). Los formularios guardan los mismos valores que antes. Lint y build pasan.

### Tarea 4: `FilterBar` y su uso en las listas
- **Modelo:** Sonnet · **Agente:** `frontend`
- **Archivos:** `components/common/filter-bar.tsx` (nuevo), las páginas del portal con filtros sobre `DataTable` (`grep -rln "<DataTable" src/features/portal`)
- **Contexto:** contrato `FilterBarProps`. El filtro de estado principal de cada página pasa a chips (`segmentClass` de `segmented.ts`), con conteo cuando el dato ya existe en el cliente. Los demás filtros van en «Más filtros» (`components/ui/popover.tsx`). Los filtros activos se muestran como chips que se pueden quitar.
- **Aceptación:** Productos muestra búsqueda + chips de estado + «Más filtros (n)». La rejilla de 6 selects desaparece. Los filtros que estén en la URL siguen funcionando. En 375 px la barra no se desborda. Lint y build pasan.

### Tarea 5: `DataTable` pulida
- **Modelo:** Sonnet · **Agente:** `frontend`
- **Archivos:** `components/common/data-table.tsx`, `lib/format*` (fecha corta), páginas que hoy usan `onRowClick` para navegar (pasan a `rowHref`)
- **Contexto:** contrato `DataTableProps`. Hover con `bg-ap-paper`. Encabezado fijo dentro del área con scroll. Menú «⋯» con `dropdown-menu`. Fechas con `formatShortDateTime`. Pie con «Mostrando x–y de n». No se rompen `defaultHidden`, `columnsStorageKey` ni el orden.
- **Aceptación:** en Pedidos, la fila es un enlace al detalle (clic central abre pestaña nueva), la fecha se ve como «4 dic, 15:00» y el encabezado queda fijo al hacer scroll. En móvil se mantiene el scroll horizontal controlado (§8.5). Lint y build pasan.

### Tarea 6: Formularios de ajustes con `split` y `SaveBar`
- **Modelo:** Sonnet · **Agente:** `frontend`
- **Archivos:** `components/common/form-section.tsx`, `components/common/save-bar.tsx` (nuevo), `pages/store-settings-page.tsx`, `pages/store-profile-page.tsx`, `pages/branches-page.tsx` y `components/branch-sheet.tsx` solo si usan `FormSection`, `pages/product-form-page.tsx` (solo las ayudas)
- **Contexto:** contratos `FormSectionProps.layout` y `SaveBarProps`. La ayuda de más de 60 caracteres pasa a `HelpHint` (§21). `SaveBar` reutiliza `unsaved-changes-dialog.tsx` para no perder cambios al salir.
- **Aceptación:** Configuración y Tienda usan el ancho útil con la sección partida en `lg`. La barra de guardar aparece solo con cambios, «Descartar» restaura los valores y el error de guardado se muestra en la barra. En Nuevo producto ningún campo tiene más de una línea de ayuda visible. Lint y build pasan.

### Tarea 7: QA sobre el diff
- **Modelo:** Sonnet · **Agente:** `qa-seguridad`
- **Instrucción:** revisar solo el diff de las tareas 2 a 6 contra §7.5, §8.2, §8.5, §17 y §21. Comprobar teclado y lector en el menú, `SelectField`, `FilterBar` y la fila-enlace. Verificar en 1440×900 y 375×812 con `frontend-mock`.
- **Aceptación:** un informe de hallazgos con severidad. Ninguno crítico abierto.

Secuencia: 1 → (2, 3 en paralelo) → 4 → 5 → 6 → 7. Las tareas 4 y 5 tocan las mismas páginas, por eso no van en paralelo.

## Riesgos y puntos a verificar

- **Cambio de `SelectField`:** si alguna llamada lee `event.target.value`, Base UI no entrega un evento nativo. Hay que adaptar o envolver para no romper los formularios. Probar Nuevo producto completo.
- **Formularios en móvil:** el `Select` de Base UI en móvil no abre la rueda nativa. Hay que verificar que las listas largas (Categoría, Fabricante) sean usables en 375 px.
- **Paleta de comandos y `SectionLabel`:** dependen de `PORTAL_SECTION_GROUPS`. Hay que probar las dos.
- **Enlaces directos:** quitar «Alertas» del menú no puede romper `/alertas`. La campana tiene que enlazar a esa ruta.

---

## Estado tras v2.17.0 y fase 2 (revisión general de menús, 2026-12-07)

### Lo hecho

| Tarea | Estado | Versión | Corrección necesaria |
|---|---|---|---|
| 1. Reglas §7.5 / §17 | Hecha | v2.16.0 | Ninguna |
| 2. Menú del portal por tareas | Hecha | v2.16.0 | Ninguna. Faltan las mismas reglas en `/admin` (tarea 11) |
| 3. `SelectField` con Base UI | Hecha | v2.16.0 | Quedan 2 `<select>` nativos fuera del portal (tarea 9) |
| 4. `FilterBar` | Hecha | v2.17.0 | Ninguna (los chips van en su propia fila desde la verificación) |
| 5. `DataTable` pulida | Hecha | v2.17.0 | Solo Sucursales usa `rowActions`. Los demás «⋯» siguen hechos a mano (tarea 9) |
| 6. Formularios split + `SaveBar` | Hecha | v2.17.0 | Ninguna |
| 7. QA del diff | Pendiente | — | Entra en la tarea 15 |

### Hallazgos de la revisión

Se revisaron el sitio público, la cuenta, el checkout, el portal y `/admin`, en 1280 px y 375 px. El sitio público y el portal se vieron en producción; `/admin`, en modo simulado. Además, un inventario del código encontró 61 menús y desplegables.

**Claridad y elementos sin función**
1. La ficha de producto muestra datos internos en «Especificaciones»: «Foto fuente» con la URL, «Demanda peso», «Catalog batch», «Stock inicial» y «Unidades recomendadas». La descripción incluye los créditos y la URL de la foto.
2. El botón de cámara del buscador principal es decorativo: sus 2 opciones dicen «Próximamente» (`marketplace/components/photo-search.tsx`).
3. Hay conceptos sin explicar: «Sin compatibilidad publicada», «Recomendado (patrocinado)», «Compra verificada», la insignia del plan («Negocio · 39 días»), la severidad de las alertas y la diferencia entre estado del pedido y estado del pago.
4. Algunas páginas se orientan dos veces: migas de pan más índice (`CATÁLOGO / BÚSQUEDA`, `FICHA TÉCNICA / FRENOS`). En `/admin` hay texto técnico en monoespaciada («Orden: fecha de envío…»).

**Menús**
5. El menú de cuenta tiene 12–15 ítems sin descripción. Repite «Carrito» (botón de la cabecera), «Notificaciones» (la campana) y los accesos de la tienda (Panel, Pedidos, Productos, Plan). Dentro de `/admin` vuelve a ofrecer «Administración». Usa el mismo icono para «Mis pedidos» y «Productos».
6. La cabecera del portal tiene dos campanas iguales: alertas en un panel lateral y notificaciones en un desplegable.
7. En el menú móvil público, la navegación principal no lleva iconos y la de la cuenta sí. Es una lista larga sin jerarquía.
8. `/admin` tiene 21 ítems planos, sin grupos plegables ni paleta de comandos. Ya existen descripciones por sección que no se muestran.
9. Hay tres implementaciones distintas del menú «⋯». Varios tienen 1–2 opciones, y algunos no separan la acción destructiva.
10. «Ordenar» tiene 8 opciones planas y mezcla criterios de tienda y de producto.
11. En «Compartir», TikTok e Instagram hacen lo mismo que «Copiar enlace», y ninguna opción lleva icono.
12. Quedan `<select>` nativos (sedes en la ficha de tienda y orden de reseñas). Las listas largas no tienen búsqueda (marcas de vehículo, ciudades).
13. Hay cuatro comboboxes escritos a mano (buscador, ubicación, paleta, fabricante con Tom Select) y ninguno en `components/ui`.

**Rendimiento**
14. Portal: la carga va en cadena (refresh → perfil → tiendas/permisos → datos), unos 5,6 s. En un caso `auth/refresh` tardó 20 s. Además:
    - `me/stores` se pide dos veces.
    - Las notificaciones se piden al montar la cabecera, en cada página.
    - La paleta descarga todos los productos y pedidos al abrirse.
    - Los contadores del menú suman 4 consultas.

    La latencia de base (unos 70 ms por viaje Boston↔Oregón) está documentada aparte y no entra en este plan.
15. Las sugerencias del buscador tardan unos 3 s.

**Visual**
16. El panel de filtros de la búsqueda pública tiene su propio scroll dentro de la página.
17. El buscador muestra un doble borde de foco (el campo y su contenedor).
18. Cada resultado repite un botón «Ver producto» aunque toda la tarjeta podría ser el enlace.
19. La galería con una sola foto deja mucho espacio vacío.
20. Algunas tablas de Inteligencia tienen scroll interno (`max-h-96`) y cortan filas.

### Tareas de la fase 2

Secuencia: 8 → 9 → (10, 11, 14 en secuencia: tocan cabeceras y componentes compartidos) → 12 → 13 → 15. La tarea 8 necesita el backend solo si se decide filtrar los atributos en el servidor.

#### Tarea 8: Especificaciones públicas de la ficha
- **Modelo:** Sonnet · **Agente:** `backend` y después `frontend`
- **Archivos:** endpoint de detalle de producto del marketplace y `features/marketplace/pages/product-page.tsx` (o el componente de especificaciones)
- **Instrucción:** exponer solo una lista blanca de atributos públicos (condición, unidad de venta, medidas, garantía, posición…). Ocultar los metadatos de carga (`photo_source`, `demand_weight`, `catalog_batch`, `initial_stock`, `recommended_units` o sus equivalentes). Los créditos de la foto van como pie pequeño de la imagen, no en la descripción.
- **Aceptación:** la ficha de prueba (Brembo P 85 020) no muestra ninguno de esos campos y conserva los atributos útiles. Hay un test del filtro.

#### Tarea 9: Componentes base de menús
- **Modelo:** Sonnet · **Agente:** `frontend`
- **Archivos:** `components/ui/combobox.tsx` (nuevo, Base UI Combobox), `components/common/row-actions.tsx` (nuevo, unifica `data-table` `rowActions` con `admin-kit` `RowActions`), páginas con «⋯» hechos a mano, `store-page.tsx:39`, `review-list.tsx:137` y `vehicle-picker.tsx`
- **Instrucción:** aplicar §22. `RowActions` muestra 1–2 acciones como botones visibles y 3 o más en el menú «⋯», con separador antes de la destructiva. Los `<select>` nativos pasan a `Select`. Las listas de más de 12 opciones usan `Combobox` con búsqueda (marcas de vehículo, ciudades, sedes).
- **Aceptación:** no queda ningún `<select>` en `src` (salvo el interno de Tom Select si sigue). Ningún menú «⋯» tiene menos de 3 opciones. La marca del vehículo se puede buscar escribiendo.

#### Tarea 10: Cabeceras y menús de cuenta
- **Modelo:** Sonnet · **Agente:** `frontend`
- **Archivos:** `features/auth/lib/account-menu-items.ts`, `account-menu.tsx`, `app/site-header.tsx`, `portal/layout/alerts-bell.tsx`, `notifications/notifications-menu.tsx`
- **Instrucción:**
  - El menú de cuenta queda en 6–8 ítems en 2–3 grupos, sin repetir lo que ya está en la cabecera. Los accesos de la tienda se reducen a «Ir a mi almacén», con su nombre como descripción. «Administración» no aparece dentro de `/admin`. Cada ítem lleva su propio icono.
  - En el portal, un solo centro de avisos con pestañas «Alertas del almacén» y «Notificaciones», que carga al abrirse.
  - El menú móvil público usa iconos coherentes en todas las secciones y pliega la cuenta.
- **Aceptación:** el menú de cuenta tiene como máximo 8 ítems. La cabecera del portal tiene una sola campana. Al cargar una página no se piden notificaciones hasta abrir el panel (solo el contador).

#### Tarea 11: Navegación de `/admin`
- **Modelo:** Sonnet · **Agente:** `frontend`
- **Archivos:** `features/admin/lib/sections.ts`, `admin-root.tsx` y la paleta de comandos (reutilizar la del portal)
- **Instrucción:** grupos por tarea con máximo 5 ítems por grupo y la configuración plegable, igual que en el portal. La descripción de cada sección se muestra en la paleta, no en el menú. Paleta con Ctrl K. Quitar el menú móvil duplicado (componente compartido con el portal).
- **Aceptación:** en 1280×800 el menú de `/admin` cabe sin scroll y Ctrl K abre la paleta.

#### Tarea 12: Explicaciones breves de conceptos
- **Modelo:** Haiku · **Agente:** `frontend`
- **Archivos:** los componentes donde aparecen los términos del hallazgo 3
- **Instrucción:** aplicar §22.4. Un `HelpHint` o tooltip en el término mismo, con un máximo de 140 caracteres y sin párrafos nuevos visibles. Lista: compatibilidad, patrocinado, compra verificada, insignia de plan, severidad de alerta, estado de pedido frente a estado de pago.
- **Aceptación:** cada término tiene su explicación al alcance de un toque o del foco, y no se añade texto visible permanente.

#### Tarea 13: Rendimiento percibido del frontend
- **Modelo:** Opus (diagnóstico) + Sonnet (implementación) · **Agente:** `frontend`
- **Archivos:** `lib/use-async.ts`, `portal-layout.tsx`, `command-palette.tsx`, `notifications-menu.tsx`, servicios del portal
- **Instrucción:**
  - Deduplicar peticiones idénticas en vuelo (`me/stores`).
  - Lanzar en paralelo las que no dependen entre sí.
  - Cargar notificaciones y alertas al abrir.
  - Hacer que la paleta busque en el servidor con límite (`?q=&size=6`) en vez de descargar todo.
  - Precargar la ruta y los datos al pasar el cursor por un ítem del menú.
  - Mostrar el esqueleto solo pasados 300 ms.
- **Aceptación:** en producción, Pedidos del portal con caché fría pasa de unos 5,6 s a 3,5 s o menos (sin tocar backend). Ninguna petición sale duplicada en la carga.

#### Tarea 14: Búsqueda pública
- **Modelo:** Sonnet · **Agente:** `frontend`
- **Archivos:** `search-box.tsx`, `photo-search.tsx`, `sort-select.tsx`, `filters-panel.tsx`, tarjeta de resultado, galería de la ficha
- **Instrucción:**
  - Ocultar la búsqueda por foto hasta que exista.
  - «Ordenar» contextual por pestaña, con un máximo de 5 opciones.
  - Filtros sin scroll anidado (`sticky` con la página).
  - Un solo borde de foco en el buscador.
  - Tarjeta de resultado como enlace completo, sin botón «Ver producto».
  - Galería de una foto con el espacio ajustado a la imagen.
  - Sugerencias con miniatura, y debounce o caché para que lleguen en 1 s o menos con resultados repetidos.
- **Aceptación:** en 1280 y 375 px no hay scroll anidado ni botones sin función, y el foco del buscador muestra un solo contorno.

#### Tarea 15: QA de la fase
- **Modelo:** Sonnet · **Agente:** `qa-seguridad`
- **Instrucción:** revisar solo el diff de las tareas 8 a 14 contra §7.5, §8 y §22. Teclado y lector en `Combobox`, `RowActions` y el centro de avisos. Medir la tarea 13 en producción.
- **Aceptación:** un informe sin hallazgos críticos abiertos.

### Riesgos
- **`Combobox` de Base UI:** hay que verificar la versión instalada antes de usarlo. Si no existe, se compone con Popover y listbox, sin dependencia nueva salvo autorización.
- **Unificar las campanas** cambia una ruta de atención diaria del gerente. Las alertas críticas tienen que seguir visibles sin abrir nada (contador rojo).
- **Atributos de la ficha (tarea 8):** filtrarlos solo en el frontend deja los metadatos en la API pública. Por eso se recomienda filtrar en el backend.
