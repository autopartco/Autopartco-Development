import { Link } from 'react-router'
import { EmptyState } from '@/components/common/states'

interface StoresEmptyProps {
  onlyTypeHides: boolean
  q: string
  cityCode: string | undefined
  hasFilters: boolean
  onClear: () => void
}

/** Vacío para el directorio: distingue el filtro de tipo (solo la página actual) de una búsqueda sin coincidencias. */
export function StoresEmpty({ onlyTypeHides, q, cityCode, hasFilters, onClear }: StoresEmptyProps) {
  return (
      <EmptyState
        title={
          onlyTypeHides
            ? 'Ninguna tienda de esta página coincide con el tipo elegido'
            : q
              ? `No encontramos tiendas para “${q}”`
              : cityCode
                ? 'Ninguna tienda coincide con esta ciudad'
                : 'Aún no hay tiendas publicadas'
        }
        description={
          onlyTypeHides
            ? 'El tipo de negocio filtra solo las tiendas de la página actual. Prueba con «Todas» o ve a otra página.'
            : hasFilters
              ? 'Revisa la ortografía, usa menos palabras o quita filtros para ver tiendas de todo el país.'
              : 'Estamos sumando almacenes de todo el país. Si tienes uno, puedes registrarlo.'
        }
      >
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {hasFilters ? (
            <button
              type="button"
              onClick={onClear}
              className="inline-flex min-h-11 items-center text-sm font-semibold text-ap-red underline-offset-4 hover:underline"
            >
              Quitar filtros
            </button>
          ) : (
            <Link to="/vender" className="inline-flex min-h-11 items-center text-sm font-semibold text-ap-red underline-offset-4 hover:underline">
              Registrar mi almacén
            </Link>
          )}
          <Link to="/buscar" className="inline-flex min-h-11 items-center text-sm font-semibold text-ap-red underline-offset-4 hover:underline">
            Buscar repuestos
          </Link>
        </div>
      </EmptyState>
  )
}
