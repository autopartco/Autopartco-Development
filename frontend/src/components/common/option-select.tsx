import { Combobox } from '@/components/ui/combobox'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'

/** Con más opciones que estas (§22.3) la lista pasa a ser un `Combobox` con búsqueda escribiendo. */
export const COMBOBOX_THRESHOLD = 12

export interface SelectOption {
  value: string
  label: string
}

interface OptionSelectProps {
  id: string
  label: string
  /** Valor vacío (`''`) significa "sin selección" y muestra `emptyLabel`. */
  value: string
  emptyLabel: string
  options: SelectOption[]
  onValueChange: (value: string) => void
  disabled?: boolean
  hideLabel?: boolean
  /** Fuerza (o impide) el buscador; por defecto se activa con más de 12 opciones. */
  searchable?: boolean
  className?: string
  triggerClassName?: string
}

/**
 * Lista desplegable accesible (Base UI) con etiqueta visible y opción "cualquiera". Hasta 12 opciones es un
 * `Select`; con más, un `Combobox` con búsqueda escribiendo (§22.3).
 */
export function OptionSelect({
  id,
  label,
  value,
  emptyLabel,
  options,
  onValueChange,
  disabled,
  hideLabel,
  searchable,
  className,
  triggerClassName,
}: OptionSelectProps) {
  const items = [{ value: '', label: emptyLabel }, ...options]
  const useSearch = searchable ?? options.length > COMBOBOX_THRESHOLD
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <Label htmlFor={id} className={cn('text-sm font-medium', hideLabel && 'sr-only')}>
        {label}
      </Label>
      {useSearch ? (
        <Combobox
          id={id}
          options={options}
          value={value}
          onValueChange={onValueChange}
          allLabel={emptyLabel}
          placeholder={emptyLabel}
          disabled={disabled}
          className={triggerClassName}
        />
      ) : (
        <Select
          items={items}
          value={value}
          disabled={disabled}
          onValueChange={(next) => onValueChange(typeof next === 'string' ? next : '')}
        >
          <SelectTrigger id={id} className={cn('h-10 w-full bg-card pointer-coarse:h-11', triggerClassName)}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {items.map((item) => (
              <SelectItem key={item.value || '__empty'} value={item.value}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
    </div>
  )
}
