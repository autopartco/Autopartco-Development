import { useId, useState, type ComponentProps, type ComponentType, type ReactNode } from 'react'
import { NavLink } from 'react-router'
import { ChevronDownIcon, type LucideProps } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface SectionNavItem {
  /** Segmento de ruta de la sección. */
  to: string
  label: string
  icon: ComponentType<LucideProps>
  /** Coincide también con las rutas hijas. */
  end?: boolean
}

export interface SectionNavGroup<T extends SectionNavItem = SectionNavItem> {
  label: string
  items: T[]
  /** El grupo se puede plegar (solo la configuración, §7.5). */
  collapsible?: boolean
}

function readCollapsed(storageKey: string, fallback: readonly string[]): string[] {
  try {
    const raw = window.localStorage.getItem(storageKey)
    if (raw === null) return [...fallback]
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [...fallback]
  } catch {
    return [...fallback]
  }
}

function writeCollapsed(storageKey: string, labels: string[]): void {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(labels))
  } catch {
    // Sin almacenamiento (modo privado o cuota llena): el menú funciona igual, solo no recuerda la elección.
  }
}

function Items<T extends SectionNavItem>({
  items,
  hrefOf,
  onNavigate,
  renderCount,
  onItemIntent,
  dense,
  ...props
}: {
  items: T[]
  hrefOf: (item: T) => string
  onNavigate?: () => void
  renderCount?: (item: T) => ReactNode
  onItemIntent?: (item: T) => void
  dense?: boolean
} & ComponentProps<'ul'>) {
  return (
    <ul className="flex flex-col" {...props}>
      {items.map((item) => (
        <li key={item.to}>
          <NavLink
            to={hrefOf(item)}
            end={item.end}
            onClick={onNavigate}
            onPointerEnter={onItemIntent ? () => onItemIntent(item) : undefined}
            onFocus={onItemIntent ? () => onItemIntent(item) : undefined}
            className={({ isActive }) =>
              cn(
                'relative flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-medium transition-colors duration-150 hover:bg-sidebar-accent hover:text-ap-white',
                dense ? 'lg:min-h-9' : 'lg:min-h-10',
                'before:absolute before:inset-y-1.5 before:left-0 before:w-0.5 before:bg-ap-red-on-dark before:opacity-0',
                isActive ? 'bg-sidebar-accent text-ap-white before:opacity-100' : 'text-ap-on-dark-muted',
              )
            }
          >
            <item.icon className="size-4 shrink-0" aria-hidden />
            {item.label}
            {renderCount?.(item)}
          </NavLink>
        </li>
      ))}
    </ul>
  )
}

interface SectionNavProps<T extends SectionNavItem> {
  /** Nombre accesible de la navegación. */
  label: string
  groups: SectionNavGroup<T>[]
  hrefOf: (item: T) => string
  /** Segmento de la sección abierta: su grupo plegable se muestra abierto. */
  activeTo: string
  /** Clave de `localStorage` donde se recuerdan los grupos plegados. */
  storageKey: string
  /** Grupos plegados mientras la persona no haya elegido otra cosa. */
  defaultCollapsed: readonly string[]
  onNavigate?: () => void
  /** Contador de pendientes junto a un ítem (solo si hay acción pendiente del usuario). */
  renderCount?: (item: T) => ReactNode
  /** Al pasar el cursor o enfocar un ítem: precarga su pantalla y sus datos (§22.5). */
  onItemIntent?: (item: T) => void
  /** Ítems de 36 px en escritorio, para menús largos que deben caber en 1280×800. */
  dense?: boolean
}

/**
 * Menú lateral sobre grafito, común al portal y a `/admin` (§7.5, §22.2): grupos por tarea con índice mono, ítem
 * activo con fondo tenue, línea de acento y `aria-current`. Los grupos `collapsible` se pliegan; la elección se
 * recuerda y el grupo de la sección abierta nunca queda escondido.
 */
export function SectionNav<T extends SectionNavItem>({
  label,
  groups,
  hrefOf,
  activeTo,
  storageKey,
  defaultCollapsed,
  onNavigate,
  renderCount,
  onItemIntent,
  dense,
}: SectionNavProps<T>) {
  const idPrefix = useId()
  const [collapsed, setCollapsed] = useState(() => readCollapsed(storageKey, defaultCollapsed))
  const toggle = (group: string) => {
    const next = collapsed.includes(group) ? collapsed.filter((candidate) => candidate !== group) : [...collapsed, group]
    setCollapsed(next)
    writeCollapsed(storageKey, next)
  }

  return (
    <nav aria-label={label} className={cn('flex flex-col px-3', dense ? 'gap-5 lg:gap-3.5' : 'gap-5')}>
      {groups.map((group, index) => {
        if (group.items.length === 0) return null
        const headingId = `${idPrefix}-grupo-${index}`
        const listId = `${idPrefix}-lista-${index}`

        if (!group.collapsible) {
          return (
            <div key={group.label} className="flex flex-col gap-1">
              <p id={headingId} className="ap-index px-3 pb-1">
                {group.label}
              </p>
              <Items items={group.items} hrefOf={hrefOf} onNavigate={onNavigate} renderCount={renderCount} onItemIntent={onItemIntent} dense={dense} aria-labelledby={headingId} />
            </div>
          )
        }

        const containsActive = group.items.some((item) => item.to === activeTo)
        const open = containsActive || !collapsed.includes(group.label)
        return (
          <div key={group.label} className="flex flex-col gap-1">
            <button
              type="button"
              id={headingId}
              aria-expanded={open}
              aria-controls={listId}
              aria-disabled={containsActive || undefined}
              title={containsActive ? 'Se muestra abierto porque estás en una de sus secciones' : undefined}
              onClick={() => {
                if (!containsActive) toggle(group.label)
              }}
              className="ap-index flex min-h-11 w-full items-center justify-between gap-2 rounded-md px-3 text-left transition-colors duration-150 hover:bg-sidebar-accent hover:text-ap-white aria-disabled:cursor-default aria-disabled:hover:bg-transparent lg:min-h-9"
            >
              {group.label}
              <ChevronDownIcon className={cn('size-4 shrink-0 transition-transform duration-150', open ? 'rotate-180' : '')} aria-hidden />
            </button>
            <Items items={group.items} hrefOf={hrefOf} onNavigate={onNavigate} renderCount={renderCount} onItemIntent={onItemIntent} dense={dense} id={listId} aria-labelledby={headingId} hidden={!open} />
          </div>
        )
      })}
    </nav>
  )
}
