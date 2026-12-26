import { useId, type FormEvent, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { formatCOP, formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
import type { SearchFacets } from '../../api/types'
import type { SearchState } from '../../lib/search-query'

type OnChange = (patch: Partial<SearchState>) => void

export function FilterSection({ title, children }: { title: string; children: ReactNode }) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3 border-b border-ap-line py-5 first:pt-0 last:border-b-0">
      <h3 id={id} className="text-sm font-semibold text-ap-ink">
        {title}
      </h3>
      {children}
    </section>
  )
}

export function CheckRow({
  checked,
  onCheckedChange,
  count,
  children,
}: {
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  count?: number
  children: ReactNode
}) {
  return (
    <label className="flex min-h-9 cursor-pointer items-center gap-3 rounded-md px-1 text-sm hover:bg-ap-paper pointer-coarse:min-h-11">
      <Checkbox checked={checked} onCheckedChange={(value) => onCheckedChange(value === true)} />
      <span className="min-w-0 flex-1">{children}</span>
      {count !== undefined ? (
        <span className="pl-2 text-xs text-ap-muted tabular-nums">
          <span className="sr-only">, </span>
          {formatNumber(count)}
          <span className="sr-only"> resultados</span>
        </span>
      ) : null}
    </label>
  )
}

export function PriceFilter({ state, range, onChange }: { state: SearchState; range: SearchFacets['price']; onChange: OnChange }) {
  const id = useId()

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const read = (name: string) => {
      const digits = String(data.get(name) ?? '').replace(/\D/g, '')
      return digits ? Number(digits) : undefined
    }
    let minPrice = read('min')
    let maxPrice = read('max')
    if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
      ;[minPrice, maxPrice] = [maxPrice, minPrice]
    }
    onChange({ minPrice, maxPrice })
  }

  return (
    <form
      key={`${state.minPrice ?? ''}-${state.maxPrice ?? ''}`}
      onSubmit={handleSubmit}
      className="flex flex-col gap-3"
      aria-describedby={range ? `${id}-hint` : undefined}
    >
      <div className="grid grid-cols-2 gap-2">
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={`${id}-min`} className="text-xs text-ap-muted">
            Desde (COP)
          </label>
          <Input
            id={`${id}-min`}
            name="min"
            inputMode="numeric"
            placeholder="0"
            defaultValue={state.minPrice ?? ''}
            className="h-10 tabular-nums pointer-coarse:h-11"
          />
        </div>
        <div className="flex min-w-0 flex-col gap-1.5">
          <label htmlFor={`${id}-max`} className="text-xs text-ap-muted">
            Hasta (COP)
          </label>
          <Input
            id={`${id}-max`}
            name="max"
            inputMode="numeric"
            placeholder="Sin tope"
            defaultValue={state.maxPrice ?? ''}
            className="h-10 tabular-nums pointer-coarse:h-11"
          />
        </div>
      </div>
      {range ? (
        <p id={`${id}-hint`} className="text-xs text-ap-muted tabular-nums">
          Precios entre {formatCOP(range.min)} y {formatCOP(range.max)}
        </p>
      ) : null}
      <Button type="submit" variant="outline" className="h-10 pointer-coarse:h-11">
        Aplicar precio
      </Button>
    </form>
  )
}

const MAX_YEAR = new Date().getFullYear() + 1
const MIN_YEAR = 1950

export function YearFilter({ year, onChange }: { year: number | undefined; onChange: OnChange }) {
  const id = useId()

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const digits = String(new FormData(event.currentTarget).get('year') ?? '').replace(/\D/g, '')
    const value = digits ? Number(digits) : undefined
    onChange({ year: value !== undefined && value >= MIN_YEAR && value <= MAX_YEAR ? value : undefined })
  }

  return (
    <form key={year ?? 'none'} onSubmit={handleSubmit} className="flex items-end gap-2">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <label htmlFor={id} className="text-sm font-medium">
          Año del vehículo
        </label>
        <Input
          id={id}
          name="year"
          inputMode="numeric"
          maxLength={4}
          placeholder="Ej. 2015"
          defaultValue={year ?? ''}
          className="h-10 tabular-nums pointer-coarse:h-11"
        />
      </div>
      <Button type="submit" variant="outline" className="h-10 pointer-coarse:h-11">
        Aplicar
      </Button>
    </form>
  )
}

const PRODUCT_RATING_OPTIONS = [
  { value: 4, label: '4★ o más' },
  { value: 3, label: '3★ o más' },
] as const

/** Calificación mínima del repuesto: botones que se activan y desactivan (`aria-pressed`). */
export function ProductRatingFilter({ value, onChange }: { value: number | undefined; onChange: (value: number | undefined) => void }) {
  return (
    <div role="group" aria-label="Calificación del repuesto" className="flex flex-col gap-1.5">
      <p className="text-sm font-medium text-ap-ink">Calificación del repuesto</p>
      <div className="flex flex-wrap gap-2">
        {PRODUCT_RATING_OPTIONS.map((option) => {
          const pressed = value === option.value
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={pressed}
              onClick={() => onChange(pressed ? undefined : option.value)}
              className={cn(
                'inline-flex min-h-11 items-center rounded-md border px-3 text-sm font-medium transition-colors',
                pressed ? 'border-ap-graphite bg-ap-graphite text-ap-white' : 'border-input bg-ap-white text-ap-ink hover:border-ap-graphite hover:bg-ap-paper',
              )}
            >
              {option.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
