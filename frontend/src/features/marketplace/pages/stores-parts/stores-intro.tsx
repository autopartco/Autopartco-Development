import type { ComponentProps } from 'react'
import { SearchIcon } from 'lucide-react'
import { PageIntro } from '@/components/common/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { pluralize } from '@/lib/format'
import { SEARCH_PARAMS } from '../../lib/search-query'
import { StoreRowSkeleton } from '../../components/store-card'

export const STORES_DOCUMENT_TITLE = 'Almacenes y talleres | Autopartco'

/**
 * Encabezado de `/tiendas`. Su entrada («Almacenes y talleres cerca de…») es el elemento LCP de la ruta: la página y
 * la carcasa del build (`src/shell/views.tsx`) lo comparten para que mida igual. Sin datos, índice genérico.
 */
export function StoresIntro({ total }: { total?: number }) {
  return (
    <PageIntro
      crumbs={[{ label: 'Inicio', to: '/' }, { label: 'Tiendas' }]}
      label={total !== undefined ? `Tiendas / ${pluralize(total, 'almacén', 'almacenes')}` : 'Tiendas / Directorio'}
      title="Almacenes y talleres"
      description={<p>Almacenes y talleres cerca de ti, con sus repuestos, servicios y sedes.</p>}
      className="mb-6"
    />
  )
}

interface StoresSearchFormProps {
  /** Envío controlado en la app; en la carcasa, `action="/tiendas"` (GET normal, sin JavaScript). */
  formProps?: Omit<ComponentProps<'form'>, 'className' | 'role' | 'children'>
  inputProps?: Omit<ComponentProps<'input'>, 'id' | 'name' | 'type' | 'className'>
}

/** Buscador de tiendas por nombre o ciudad (`?q=`). */
export function StoresSearchForm({ formProps, inputProps }: StoresSearchFormProps) {
  return (
    <form {...formProps} role="search" aria-label="Buscar tiendas" className="mb-4 flex flex-col gap-1.5">
      <Label htmlFor="buscar-tienda" className="text-sm font-semibold text-ap-ink">
        Buscar tienda por nombre o ciudad
      </Label>
      <div className="flex gap-2">
        <Input
          {...inputProps}
          id="buscar-tienda"
          name={SEARCH_PARAMS.q}
          type="search"
          placeholder="Ej. Taller del Caribe, Cartagena"
          autoComplete="off"
          className="flex-1"
        />
        <Button type="submit" className="h-11 gap-2 px-4">
          <SearchIcon aria-hidden />
          Buscar
        </Button>
      </div>
    </form>
  )
}

export function StoresListSkeleton() {
  return (
    <>
      <span className="sr-only" role="status">
        Cargando tiendas
      </span>
      <div className="flex flex-col divide-y divide-ap-line border-y border-ap-graphite">
        {Array.from({ length: 6 }, (_, index) => (
          <StoreRowSkeleton key={index} />
        ))}
      </div>
    </>
  )
}
