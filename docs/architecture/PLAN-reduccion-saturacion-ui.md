# PLAN — Reducción de saturación visual en las interfaces

## Objetivo y alcance

Las pantallas cumplen el design system pero acumulan texto, encabezados y avisos. Meta: menos carga visual con los mismos datos útiles.

- **Entra:** nueva sección §21 «Economía de contenido» en el design system, encabezados de sección y página, home, búsqueda/catálogo, microcopy de páginas públicas, cabeceras de portal y admin.
- **No entra:** cambios de marca, paleta o tipografía; backend; nuevas funcionalidades; contenido legal (`privacy-page`).

## Línea base (autopartco.co, 1440×900, 2026-12-04)

| Pantalla | Medida | Hoy | Meta |
|---|---|---|---|
| Home | Palabras en `main` | 1.346 | ≤ 750 |
| Home | Palabras sobre el pliegue | 162 | ≤ 70 |
| Home | Alto de página | 6.961 px (~7,7 pantallas) | ≤ 4.500 px |
| Home | Secciones bajo el hero | 9 | ≤ 5 |
| Búsqueda | Grupos de filtros abiertos | 10 | ≤ 4 |
| Portal/admin | Páginas con `description` en `PageHeader` | 53 | ≤ 10 |

Patrones que generan el ruido: cada sección con índice + título + subtítulo + enlace «Ver todo»; doble buscador en la home (cabecera + hero); el CTA «Registrar mi almacén» repetido; instrucciones obvias visibles («Usa Ctrl + rueda…», «Te pediremos permiso…», «cambia en cada visita»); bloques «Cómo funciona» y «Plataforma» con párrafos que repiten la propuesta del hero.

## Componentes y responsabilidades

- `docs/design/AUTOPARTCO_DESIGN_SYSTEM.md` §21: reglas medibles (texto abajo) y nuevas casillas en §17.
- `components/common/section-header.tsx` (nuevo): único encabezado de sección pública; aplica las reglas por contrato.
- `components/common/page-header.tsx` y `features/portal/components/page-header.tsx`: `description` limitada; ayuda larga sale a `HelpHint`.
- `components/common/help-hint.tsx` (nuevo): icono «?» con popover para ayuda no esencial.
- `features/marketplace/pages/home-page.tsx`, `search-results-view.tsx` y sus componentes.

## Contratos

```ts
// components/common/section-header.tsx
interface SectionHeaderProps {
  title: string                 // obligatorio, ≤ 6 palabras
  index?: string                // ap-index: solo si aporta dato (conteo, ciudad); nunca repite el título
  description?: string          // ≤ 90 caracteres, una línea; si no informa algo nuevo, se omite
  action?: { label: string; to: string } // un único enlace secundario
  as?: 'h2' | 'h3'
}
// En desarrollo, console.warn si description > 90 car. o title > 6 palabras.

// components/common/help-hint.tsx
interface HelpHintProps { label: string; children: ReactNode } // label = nombre accesible del botón
```

`PageHeader.description`: tipo `string`, ≤ 120 caracteres; contenido mayor va a `HelpHint` junto al título.

## Texto de §21 «Economía de contenido» (para pegar en el design system)

1. **Una acción por vista.** Máx. un botón primario visible por viewport; un mismo CTA aparece ≤ 2 veces por página.
2. **Encabezados mínimos.** Título obligatorio; índice (`ap-index`) solo si aporta un dato; subtítulo solo si informa algo no deducible del título, ≤ 90 caracteres.
3. **Sin instrucciones obvias.** Ayudas de uso («usa Ctrl + rueda», «te pediremos permiso») se muestran en el momento de la interacción o en `HelpHint`, no en reposo. Los datos esenciales siguen sin ocultarse (§7.2).
4. **Sin repetición.** Ningún bloque repite la propuesta de valor del hero. Un solo buscador visible a la vez.
5. **Filtros progresivos.** ≤ 4 grupos abiertos por defecto (vehículo, categoría, precio, disponibilidad); el resto bajo «Más filtros». Listas ≤ 5 opciones + «Ver todas».
6. **Texto en tarjetas.** ≤ 2 líneas (`line-clamp-2`); el detalle vive en la ficha.
7. **Respiro.** Entre secciones públicas `py-16` en escritorio y `py-10` en móvil; nunca dos secciones con el mismo layout seguidas.
8. **Portal y admin.** Cabecera = título + acción principal; tablas ≤ 7 columnas por defecto, el resto en selector de columnas.

Casillas nuevas en §17: «Cumple §21 (economía de contenido)» y «La pantalla se entiende leyendo solo títulos, datos y botones».

## Decisiones

- **Reglas cuantitativas en el design system**, no solo en esta iniciativa: §1.3 «Densidad controlada» no es verificable y por eso derivó en saturación. Descartado: revisión caso a caso sin reglas.
- **Componente `SectionHeader` con límites en el contrato** en vez de una guía de redacción: impide que el ruido vuelva. Descartado: lint de copy (costoso y frágil).
- **Home reducida a 5 bloques:** hero con buscador + vehículo; mapa/cobertura; categorías; destacados (repuestos y servicios en pestañas, promociones como filtro); franja de vendedores con un solo CTA. Se eliminan «Cómo funciona» y «Plataforma»; sus 3 garantías (Wompi, almacenes verificados, opiniones) pasan a una línea de iconos bajo el buscador. Descartado: solo acortar textos (mantiene 9 secciones y el alto).
- **Buscador de cabecera oculto en la home** hasta que el del hero sale del viewport (`IntersectionObserver`).

## Tareas

Secuencia: 1 → 2 → (3, 4, 5, 6 en paralelo, archivos disjuntos) → 7.

### 1. Añadir §21 al design system
- **Modelo:** Haiku (u OpenCode). **Agente:** redactor / sesión principal.
- **Archivos:** `docs/design/AUTOPARTCO_DESIGN_SYSTEM.md`.
- **Instrucción:** insertar la sección «Texto de §21» de `docs/architecture/PLAN-reduccion-saturacion-ui.md` como §21 antes de cualquier anexo final, y añadir las dos casillas a §17. No modificar otras secciones.
- **Aceptación:** existe `## 21. Economía de contenido` con las 8 reglas; §17 tiene las 2 casillas nuevas.

### 2. Crear `SectionHeader` y `HelpHint`; limitar `PageHeader`
- **Modelo:** Sonnet. **Agente:** frontend.
- **Archivos:** `frontend/src/components/common/section-header.tsx`, `help-hint.tsx` (nuevos), `components/common/page-header.tsx`, `features/portal/components/page-header.tsx`.
- **Contexto:** contratos de este plan; tokens y `ap-index` del design system §3.4 y §14; popover con el componente shadcn/Base UI ya instalado.
- **Aceptación:** `npm run build` y `npm run lint` pasan; `HelpHint` se abre con teclado y tiene foco visible; los avisos de desarrollo se disparan con textos sobre el límite.

### 3. Recomponer la home
- **Modelo:** Sonnet. **Agente:** frontend.
- **Archivos:** `features/marketplace/pages/home-page.tsx` y componentes de `features/marketplace/components/` que solo usa la home; cabecera pública para ocultar el buscador.
- **Contexto:** decisión «Home reducida a 5 bloques», reglas 1–4 y 7 de §21; usar `SectionHeader`.
- **Aceptación:** en 1440×900, `main` ≤ 750 palabras, ≤ 70 sobre el pliegue, alto ≤ 4.500 px, ≤ 5 secciones bajo el hero; un solo buscador visible al cargar; «Registrar mi almacén» ≤ 2 veces.

### 4. Filtros progresivos en búsqueda y categorías
- **Modelo:** Sonnet. **Agente:** frontend.
- **Archivos:** `features/marketplace/pages/search-results-view.tsx` y su panel de filtros.
- **Contexto:** regla 5 de §21; los filtros activos siguen visibles como chips aunque su grupo esté colapsado; el estado sigue en la URL.
- **Aceptación:** ≤ 4 grupos abiertos al cargar; «Más filtros» muestra el resto; un filtro aplicado desde un grupo colapsado aparece como chip y se conserva al recargar.

### 5. Pasada de microcopy en páginas públicas
- **Modelo:** Haiku (u OpenCode). **Agente:** frontend.
- **Archivos:** `features/marketplace/pages/{stores,store,category,categories,product,sell,about}-page.tsx` y `features/cart`, `features/checkout`, sin tocar la home ni la búsqueda.
- **Contexto:** reglas 2, 3 y 6 de §21; migrar encabezados de sección a `SectionHeader`; no cambiar datos ni lógica.
- **Aceptación:** ningún `SectionHeader` lanza avisos; no quedan instrucciones de uso visibles en reposo; `npm run build` pasa.

### 6. Cabeceras y tablas de portal y admin
- **Modelo:** Sonnet. **Agente:** frontend.
- **Archivos:** `features/portal/pages/**`, `features/admin/pages/**`, `components/common/data-table.tsx`.
- **Contexto:** regla 8 de §21; descripciones > 120 caracteres pasan a `HelpHint` o se eliminan si repiten el título; selector de columnas en `DataTable` con preferencia en `localStorage`.
- **Aceptación:** ≤ 10 páginas con `description`; ninguna tabla muestra > 7 columnas por defecto; `npm run build` pasa.

### 7. QA de densidad
- **Modelo:** Haiku. **Agente:** qa-seguridad.
- **Archivos:** ninguno (solo lectura).
- **Instrucción:** en 1440×900 y 375×812, medir las métricas de la tabla de línea base sobre home y búsqueda; revisar el diff de las tareas 2–6 contra §21 y §17; probar teclado en `HelpHint` y «Más filtros».
- **Aceptación:** informe con valor antes/después de cada métrica, todas dentro de la meta, y lista de incumplimientos con archivo y línea.

## Riesgos

- **SEO de la home:** quitar texto puede bajar contenido indexable. Mitigar con títulos descriptivos y metadatos; no reintroducir párrafos.
- **Filtros colapsados ocultan uno aplicado:** cubierto por los chips de la tarea 4.
- **Otra cuenta trabaja `frontend/`:** este plan es la fuente de contexto; las tareas 3–6 no deben solaparse con trabajo en curso en los mismos archivos.
