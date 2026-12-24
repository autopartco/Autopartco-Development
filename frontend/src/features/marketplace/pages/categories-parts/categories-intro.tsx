import { PageIntro } from '@/components/common/page-header'
import { Skeleton } from '@/components/ui/skeleton'
import { pluralize } from '@/lib/format'

export const CATEGORIES_DOCUMENT_TITLE = 'Categorías de repuestos | Autopartco'

/**
 * Encabezado de `/categorias`. Sin datos (carcasa del build o primera carga) muestra el índice genérico y la entrada sin
 * conteo; la página y la carcasa (`src/shell/views.tsx`) lo comparten para que el `<h1>` (elemento LCP) mida igual.
 */
export function CategoriesIntro({ count, total }: { count?: number; total?: number }) {
  return (
    <PageIntro
      crumbs={[{ label: 'Inicio', to: '/' }, { label: 'Categorías' }]}
      label={count !== undefined ? `Catálogo / ${pluralize(count, 'categoría', 'categorías')}` : 'Catálogo / Categorías'}
      title="Categorías de repuestos"
      description={
        <p>
          Elige el sistema que vas a reparar.
          {total ? ` Hay ${pluralize(total, 'repuesto publicado', 'repuestos publicados')} por almacenes verificados.` : null}
        </p>
      }
    />
  )
}

export function CategoriesSkeleton() {
  return (
    <div>
      <span className="sr-only" role="status">
        Cargando categorías
      </span>
      <ul className="grid grid-cols-2 gap-x-4 lg:grid-cols-4" aria-hidden>
        {Array.from({ length: 4 }, (_, index) => (
          <li key={index} className="flex min-h-36 flex-col justify-between border-t-2 border-ap-graphite p-3 sm:p-4">
            <Skeleton className="size-7" />
            <span className="flex flex-col gap-2">
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-4 w-1/2" />
            </span>
          </li>
        ))}
      </ul>
      <ul className="mt-10 grid grid-cols-2 gap-x-4 lg:grid-cols-4" aria-hidden>
        {Array.from({ length: 8 }, (_, index) => (
          <li key={index} className="flex flex-col gap-2 border-t border-ap-line py-4">
            <Skeleton className="h-5 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
          </li>
        ))}
      </ul>
    </div>
  )
}
