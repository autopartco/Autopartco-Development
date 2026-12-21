import { useState } from 'react'
import { SearchIcon } from 'lucide-react'
import { SmartImage } from '@/components/common/smart-image'
import { formatCOP, initials } from '@/lib/format'
import { cn } from '@/lib/utils'
import { serviceCategoryIcon, serviceCategoryLabel } from '@/features/services/lib/categories'
import { groupDelay, KIND_LABEL, type Option } from './search-box-options'

/** Logo del almacén en la sugerencia, o su inicial si no hay logo o no carga. */
function StoreLogo({ name, logoUrl }: { name: string; logoUrl?: string }) {
  const [failed, setFailed] = useState(false)
  if (logoUrl && !failed) {
    return (
      <img
        src={logoUrl}
        alt=""
        width={28}
        height={28}
        loading="lazy"
        className="size-7 shrink-0 rounded border border-ap-line bg-ap-white object-contain"
        onError={() => setFailed(true)}
      />
    )
  }
  return (
    <span className="grid size-7 shrink-0 place-items-center rounded bg-ap-graphite text-xs font-semibold text-ap-white" aria-hidden>
      {initials(name) || name.charAt(0)}
    </span>
  )
}

interface SuggestionListProps {
  listId: string
  visible: boolean
  options: Option[]
  activeIndex: number
  optionId: (index: number) => string
  onChoose: (option: Option) => void
}

/** Lista desplegable de sugerencias (rol `listbox`) agrupada por tipo. */
export function SuggestionList({ listId, visible, options, activeIndex, optionId, onChoose }: SuggestionListProps) {
  const termOptions = options.filter((option) => option.type === 'term')
  const productOptions = options.filter((option) => option.type === 'product')
  const serviceOptions = options.filter((option) => option.type === 'serviceCategory' || option.type === 'service')
  const storeOptions = options.filter((option) => option.type === 'store')
  const optionClass = (index: number) =>
    cn(
      'flex min-h-11 cursor-pointer items-center gap-3 px-4 py-2 text-sm text-ap-ink',
      index === activeIndex ? 'bg-ap-paper outline-2 -outline-offset-2 outline-ap-graphite' : 'hover:bg-ap-paper',
    )

  return (
      <div
        id={listId}
        role="listbox"
        aria-label="Sugerencias de búsqueda"
        hidden={!visible}
        className="absolute inset-x-0 top-full z-50 mt-1 max-h-[min(24rem,70svh)] overflow-y-auto overscroll-contain rounded-md border border-ap-line-strong bg-ap-white py-1 text-ap-ink shadow-overlay"
      >
        {termOptions.length > 0 ? (
          <div role="group" aria-label="Búsquedas sugeridas" className="ap-suggest-in" style={groupDelay(0)}>
            {termOptions.map((option) => {
              const index = options.indexOf(option)
              return (
                <div
                  key={option.id}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === activeIndex}
                  className={optionClass(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => onChoose(option)}
                >
                  <SearchIcon className="size-4 shrink-0 text-ap-muted" aria-hidden />
                  <span className="min-w-0 flex-1 truncate">{option.type === 'term' ? option.term : ''}</span>
                  {option.type === 'term' ? <span className="shrink-0 text-xs text-ap-muted">{KIND_LABEL[option.kind]}</span> : null}
                </div>
              )
            })}
          </div>
        ) : null}
        {productOptions.length > 0 ? (
          <div role="group" aria-label="Repuestos" className="ap-suggest-in" style={groupDelay(1)}>
            {productOptions.map((option) => {
              const index = options.indexOf(option)
              if (option.type !== 'product') return null
              return (
                <div
                  key={option.id}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === activeIndex}
                  className={optionClass(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => onChoose(option)}
                >
                  <SmartImage
                    src={option.imageUrl}
                    alt=""
                    width={40}
                    height={40}
                    loading="lazy"
                    frameClassName="size-10 shrink-0 rounded border border-ap-line"
                    className="p-0.5"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{option.name}</span>
                    {option.partNumber ? <span className="ap-ref block truncate text-xs text-ap-muted">REF. {option.partNumber}</span> : null}
                  </span>
                  <span className="shrink-0 text-sm font-semibold tabular-nums">{formatCOP(option.price)}</span>
                </div>
              )
            })}
          </div>
        ) : null}
        {serviceOptions.length > 0 ? (
          <div role="group" aria-label="Servicios" className="ap-suggest-in" style={groupDelay(2)}>
            {serviceOptions.map((option) => {
              const index = options.indexOf(option)
              if (option.type !== 'service' && option.type !== 'serviceCategory') return null
              const Icon = serviceCategoryIcon(option.category)
              return (
                <div
                  key={option.id}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === activeIndex}
                  className={optionClass(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => onChoose(option)}
                >
                  <Icon className="size-4 shrink-0 text-ap-muted" aria-hidden />
                  {option.type === 'service' ? (
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{option.name}</span>
                      <span className="block truncate text-xs text-ap-muted">{option.storeName}</span>
                    </span>
                  ) : (
                    <span className="min-w-0 flex-1 truncate">Servicios de {serviceCategoryLabel(option.category).toLowerCase()}</span>
                  )}
                  <span className="shrink-0 text-xs text-ap-muted">{option.type === 'service' ? 'Servicio' : 'Categoría de servicio'}</span>
                </div>
              )
            })}
          </div>
        ) : null}
        {storeOptions.length > 0 ? (
          <div role="group" aria-label="Tiendas" className="ap-suggest-in" style={groupDelay(3)}>
            {storeOptions.map((option) => {
              const index = options.indexOf(option)
              if (option.type !== 'store') return null
              return (
                <div
                  key={option.id}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === activeIndex}
                  className={optionClass(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => onChoose(option)}
                >
                  <StoreLogo name={option.name} logoUrl={option.logoUrl} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{option.name}</span>
                    {option.city ? <span className="block truncate text-xs text-ap-muted">{option.city}</span> : null}
                  </span>
                  <span className="shrink-0 text-xs text-ap-muted">Tienda</span>
                </div>
              )
            })}
          </div>
        ) : null}
      </div>
  )
}
