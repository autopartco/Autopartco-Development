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
