import { useId, useState } from 'react'
import { ChevronDownIcon, ChevronUpIcon } from 'lucide-react'
import { OptionSelect } from '@/components/common/option-select'
import { Button } from '@/components/ui/button'
import type { FilterOptions, SearchFacets } from '../../api/types'
import type { SearchState } from '../../lib/search-query'
import { VehiclePicker } from '../vehicle-picker'
import { CheckRow, FilterSection, PriceFilter, ProductRatingFilter, YearFilter } from './filter-controls'
import { MultiFacetList, SingleFacetList, type FacetItem } from './facet-list'
import { NearMeFilter } from './radius-filter'
import type { NearMe } from './use-near-me'

export { CheckRow, FilterSection } from './filter-controls'

export interface SearchFiltersProps {
  state: SearchState
  /** Conteos del servidor para la consulta actual; sin ellos se listan las opciones del catálogo sin conteo. */
  facets: SearchFacets | undefined
  options: FilterOptions | undefined
  nearMe: NearMe
  onChange: (patch: Partial<SearchState>) => void
  /** La categoría viene de la ruta y no se puede cambiar desde aquí. */
  fixedCategory?: boolean
}


const RATING_OPTIONS = [
  { value: '4', label: '4 estrellas o más' },
  { value: '3', label: '3 estrellas o más' },
  { value: '2', label: '2 estrellas o más' },
]

/** Panel de filtros del motor v2: facetas con conteo, cercanía y radio, vehículo, precio y disponibilidad. */
export function SearchFilters({ state, facets, options, nearMe, onChange, fixedCategory }: SearchFiltersProps) {
  const ratingId = useId()
  const moreId = useId()
  const [moreOpen, setMoreOpen] = useState(false)

  const categories: FacetItem[] =
    facets?.categories ?? options?.categories.map((category) => ({ id: category.id, name: category.name })) ?? []
  const manufacturers: FacetItem[] =
    facets?.manufacturers ?? options?.brands.map((brand) => ({ id: brand.id, name: brand.name })) ?? []
  const cities: FacetItem[] = facets?.cities.map((city) => ({ id: city.code, name: city.name, count: city.count })) ?? []
  // La categoría puede venir como slug (enlaces antiguos): se busca la opción por id o slug.
  const selectedCategory = options?.categories.find((item) => item.id === state.category || item.slug === state.category)?.id ?? state.category

  const hiddenActive =
    (state.near ? 1 : 0) +
    state.manufacturers.length +
    (state.cityCode ? 1 : 0) +
    (state.universal ? 1 : 0) +
    (state.minProductRating !== undefined ? 1 : 0) +
    (state.minRating !== undefined ? 1 : 0)
  const showCities = cities.length > 0 || Boolean(state.cityCode)

  return (
    <div className="flex flex-col">
      <FilterSection title="Tu vehículo">
        <VehiclePicker
          value={{ makeId: state.makeId, modelId: state.modelId, versionId: state.versionId }}
          onChange={(vehicle) => onChange(vehicle)}
        />
        <YearFilter year={state.year} onChange={onChange} />
      </FilterSection>

      {!fixedCategory && categories.length > 0 ? (
        <FilterSection title="Categoría">
          <SingleFacetList
            label="Categoría"
            allLabel="Todas las categorías"
            items={categories}
            selected={selectedCategory}
            onChange={(category) => onChange({ category })}
          />
        </FilterSection>
      ) : null}

      <FilterSection title="Precio">
        <PriceFilter state={state} range={facets?.price} onChange={onChange} />
      </FilterSection>

      <FilterSection title="Disponibilidad">
        <div className="flex flex-col">
          <CheckRow checked={state.inStock} onCheckedChange={(inStock) => onChange({ inStock })} count={facets?.inStock}>
            Solo con existencias
          </CheckRow>
          <CheckRow checked={state.onSale} onCheckedChange={(onSale) => onChange({ onSale })} count={facets?.onSale}>
            En oferta
          </CheckRow>
        </div>
      </FilterSection>

      <div className="flex flex-col pt-2">
        <Button
          type="button"
          variant="link"
          className="h-10 w-fit gap-1.5 px-1 pointer-coarse:h-11"
          aria-expanded={moreOpen}
          aria-controls={moreId}
          onClick={() => setMoreOpen((value) => !value)}
        >
          {moreOpen ? <ChevronUpIcon aria-hidden /> : <ChevronDownIcon aria-hidden />}
          <span className="tabular-nums">{hiddenActive > 0 ? `Más filtros (${hiddenActive})` : 'Más filtros'}</span>
        </Button>
        <div id={moreId} hidden={!moreOpen} className="flex flex-col">
          {moreOpen ? (
            <>
              <FilterSection title="Cerca de ti">
                <NearMeFilter state={state} nearMe={nearMe} onChange={onChange} />
              </FilterSection>

              {manufacturers.length > 0 ? (
                <FilterSection title="Fabricante">
                  <MultiFacetList
                    label="Fabricante"
                    items={manufacturers}
                    selected={state.manufacturers}
                    onChange={(next) => onChange({ manufacturers: next })}
                  />
                </FilterSection>
              ) : null}

              {showCities ? (
                <FilterSection title="Ciudad">
                  <SingleFacetList
                    label="Ciudad"
                    allLabel="Todas las ciudades"
                    items={cities}
                    selected={state.cityCode}
                    onChange={(cityCode) => onChange({ cityCode })}
                  />
                </FilterSection>
              ) : null}

              <FilterSection title="Más opciones">
                <CheckRow checked={state.universal} onCheckedChange={(universal) => onChange({ universal })}>
                  Solo repuestos universales
                </CheckRow>
                <ProductRatingFilter value={state.minProductRating} onChange={(minProductRating) => onChange({ minProductRating })} />
                <OptionSelect
                  id={ratingId}
                  label="Calificación de la tienda"
                  emptyLabel="Cualquiera"
                  value={state.minRating ? String(state.minRating) : ''}
                  options={RATING_OPTIONS}
                  onValueChange={(value) => onChange({ minRating: value ? Number(value) : undefined })}
                />
              </FilterSection>
            </>
          ) : null}
        </div>
      </div>
    </div>
  )
}
