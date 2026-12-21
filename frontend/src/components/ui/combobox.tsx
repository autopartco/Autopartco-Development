"use client"

import * as React from "react"
import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox"
import { cn } from "cn"
import { CheckIcon, ChevronDownIcon } from "lucide-react"

export interface ComboboxOption {
  value: string
  label: string
  disabled?: boolean
}

export interface ComboboxProps {
  /** Id del campo de texto: enlázalo con `<Label htmlFor>`. */
  id?: string
  options: ComboboxOption[]
  /** Valor elegido; `''` = sin selección. */
  value: string
  onValueChange: (value: string) => void
  /** Texto del campo mientras no hay selección (p. ej. «Elige una marca»). */
  placeholder?: string
  /**
   * Con este texto se añade una primera opción de valor `''` («Todas las marcas») para poder quitar la
   * selección. Sin él, la selección solo se cambia, no se quita.
   */
  allLabel?: string
  /** Mensaje cuando la búsqueda no coincide con nada. */
  emptyLabel?: string
  disabled?: boolean
  required?: boolean
  /** Nombre en el formulario (`FormData`). */
  name?: string
  invalid?: boolean
  "aria-label"?: string
  "aria-describedby"?: string
  className?: string
  autoFocus?: boolean
  onBlur?: React.FocusEventHandler<HTMLInputElement>
}

/**
 * Lista con búsqueda escribiendo (Base UI Combobox) para más de 12 opciones (§22.3): marcas, ciudades, sedes.
 * Teclado completo (flechas, Inicio/Fin, Enter, Escape), filtro sin distinguir tildes ni mayúsculas, estado
 * vacío «Sin resultados» y objetivos de 44 px en pantallas táctiles. La misma API de valor que `Select`
 * (`''` = sin selección); el servidor valida siempre el valor que se envíe.
 */
const Combobox = React.forwardRef<HTMLInputElement, ComboboxProps>(function Combobox(
  {
    id,
    options,
    value,
    onValueChange,
    placeholder,
    allLabel,
    emptyLabel = "Sin resultados",
    disabled,
    required,
    name,
    invalid,
    className,
    autoFocus,
    onBlur,
    ...aria
  },
  ref
) {
  const items = React.useMemo<ComboboxOption[]>(
    () => (allLabel !== undefined ? [{ value: "", label: allLabel }, ...options] : options),
    [allLabel, options]
  )
  // `''` es «sin selección» aunque exista la opción «Todas…»: si fuera un item elegido, su etiqueta llenaría el campo
  // y, al borrar el texto para escribir otra marca, volvería a aparecer. Sin selección se ve como placeholder.
  const selected = value === "" ? null : (items.find((item) => item.value === value) ?? null)

  return (
    <ComboboxPrimitive.Root
      items={items}
      value={selected}
      onValueChange={(next) => onValueChange(next ? next.value : "")}
      isItemEqualToValue={(item, current) => item.value === current.value}
      itemToStringLabel={(item) => item.label}
      disabled={disabled}
      required={required}
      name={name}
      autoHighlight
    >
      <ComboboxPrimitive.InputGroup
        data-slot="combobox-input-group"
        className={cn("relative flex w-full items-center", className)}
      >
        <ComboboxPrimitive.Input
          ref={ref}
          id={id}
          data-slot="combobox-input"
          placeholder={placeholder ?? allLabel}
          autoFocus={autoFocus}
          onBlur={onBlur}
          aria-invalid={invalid || undefined}
          autoComplete="off"
          className="h-11 w-full min-w-0 truncate rounded-md border border-input bg-ap-white py-2 pr-10 pl-3 text-base text-ap-ink ap-transition-colors outline-none placeholder:text-ap-muted hover:border-ap-graphite focus-visible:border-ap-graphite disabled:cursor-not-allowed disabled:bg-ap-paper disabled:opacity-60 aria-invalid:border-ap-danger sm:text-sm"
          {...aria}
        />
        <ComboboxPrimitive.Trigger
          data-slot="combobox-trigger"
          aria-label="Mostrar opciones"
          tabIndex={-1}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-muted-foreground outline-none disabled:pointer-events-none"
        >
          <ChevronDownIcon className="size-4" aria-hidden />
        </ComboboxPrimitive.Trigger>
      </ComboboxPrimitive.InputGroup>
      <ComboboxPrimitive.Portal>
        <ComboboxPrimitive.Positioner sideOffset={4} align="start" className="isolate z-50">
          <ComboboxPrimitive.Popup
            data-slot="combobox-content"
            className="relative isolate z-50 flex max-h-(--available-height) w-(--anchor-width) min-w-36 origin-(--transform-origin) flex-col overflow-hidden rounded-xl border border-ap-line bg-popover p-1 text-popover-foreground shadow-overlay ap-popup"
          >
            <ComboboxPrimitive.Empty className="px-3 py-3 text-sm text-ap-muted empty:hidden">
              {emptyLabel}
            </ComboboxPrimitive.Empty>
            <ComboboxPrimitive.List className="max-h-72 min-h-0 overflow-y-auto overscroll-contain">
              {(item: ComboboxOption) => (
                <ComboboxPrimitive.Item
                  key={item.value || "__all"}
                  value={item}
                  disabled={item.disabled}
                  data-slot="combobox-item"
                  className="relative flex min-h-9 w-full cursor-default items-center gap-1.5 rounded-md py-1 pr-8 pl-2 text-sm outline-hidden select-none pointer-coarse:min-h-11 data-highlighted:bg-ap-paper data-selected:font-semibold data-disabled:pointer-events-none data-disabled:opacity-50"
                >
                  <span className="flex-1 truncate">{item.label}</span>
                  <ComboboxPrimitive.ItemIndicator
                    render={<span className="pointer-events-none absolute right-2 flex size-4 items-center justify-center" />}
                  >
                    <CheckIcon className="size-4" aria-hidden />
                  </ComboboxPrimitive.ItemIndicator>
                </ComboboxPrimitive.Item>
              )}
            </ComboboxPrimitive.List>
          </ComboboxPrimitive.Popup>
        </ComboboxPrimitive.Positioner>
      </ComboboxPrimitive.Portal>
    </ComboboxPrimitive.Root>
  )
})

export { Combobox }
