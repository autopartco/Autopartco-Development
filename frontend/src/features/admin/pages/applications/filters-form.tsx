import { SearchField } from '@/components/common/search-field'
import { SEGMENT_GROUP_CLASS, segmentClass } from '@/components/common/segmented'
import { FOCUS_RING, LEGAL_OPTIONS, STATUS_VIEWS, type LegalFilter, type StatusView } from './constants'

interface ApplicationsFiltersProps {
  viewValue: StatusView
  onViewChange: (view: StatusView) => void
  query: string
  onQueryChange: (query: string) => void
  legal: LegalFilter
  onLegalChange: (legal: LegalFilter) => void
}

export function ApplicationsFilters({ viewValue, onViewChange, query, onQueryChange, legal, onLegalChange }: ApplicationsFiltersProps) {
  return (
        <form role="search" aria-label="Filtrar solicitudes" className="flex flex-col gap-4" onSubmit={(event) => event.preventDefault()}>
          <fieldset className="flex flex-col">
            <legend className="mb-1.5 text-sm font-semibold text-ap-ink">Estado</legend>
            <div className={SEGMENT_GROUP_CLASS}>
              {STATUS_VIEWS.map((option) => (
                <label key={option.value} className={segmentClass(viewValue === option.value, FOCUS_RING)}>
                  <input
                    type="radio"
                    name="estado-solicitud"
                    value={option.value}
                    checked={viewValue === option.value}
                    onChange={() => onViewChange(option.value)}
                    className="sr-only"
                  />
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end">
            <SearchField label="Buscar en esta página" value={query} onChange={onQueryChange} placeholder="Almacén, NIT o correo" className="lg:max-w-sm lg:flex-1" />
            <fieldset className="flex flex-col">
              <legend className="mb-1.5 text-sm font-semibold text-ap-ink">Tipo de solicitante</legend>
              <div className={SEGMENT_GROUP_CLASS}>
                {LEGAL_OPTIONS.map((option) => (
                  <label key={option.value} className={segmentClass(legal === option.value, FOCUS_RING)}>
                    <input type="radio" name="tipo-solicitante" value={option.value} checked={legal === option.value} onChange={() => onLegalChange(option.value)} className="sr-only" />
                    {option.label}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </form>
  )
}
