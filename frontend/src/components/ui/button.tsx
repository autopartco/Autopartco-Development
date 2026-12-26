import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { type VariantProps } from "class-variance-authority"
import { CheckIcon, LoaderCircleIcon } from "lucide-react"
import { cn } from "cn"
import { buttonVariants } from "./button-variants"

/**
 * Botones (§8.1). Radio de control 6px, sin sombra, gradiente ni forma píldora.
 * - default: primario rojo. Una acción principal por región.
 * - outline / secondary: secundario, superficie blanca con borde y texto grafito.
 * - ghost: terciario, sin contenedor, para acciones contextuales.
 * - destructive: rojo semántico; acompañar de confirmación cuando corresponda.
 * - link: enlace en línea.
 * Tamaño `default` y `icon` de 44px (objetivo táctil); `sm`/`xs` solo en barras densas.
 * El foco lo dibuja la regla global `:focus-visible` (index.css).
 */

/**
 * `loading`: acción en curso. Deshabilita el botón, marca `aria-busy` y muestra un spinner siempre en movimiento
 * (con movimiento reducido pulsa la opacidad). Con `loadingText` el spinner va junto al texto de progreso
 * («Ingresando…»); el contenido original sigue ocupando su sitio (invisible) para que el ancho no salte.
 * `success`: check breve en lugar del contenido (el llamador lo apaga a los ~600 ms).
 */
function Button({
  className,
  variant = "default",
  size = "default",
  loading = false,
  loadingText,
  success = false,
  disabled,
  children,
  ...props
}: ButtonPrimitive.Props &
  VariantProps<typeof buttonVariants> & { loading?: boolean; loadingText?: string; success?: boolean }) {
  const covered = loading || success
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loadingText ? (
        // Contenido y texto de progreso apilados en la misma celda: el botón mide lo que mida el más ancho, así
        // «Ingresando…» con su spinner nunca se recorta ni el botón cambia de ancho al empezar la carga.
        <span className="grid place-items-center">
          <span
            className={cn("col-start-1 row-start-1 inline-flex items-center justify-center gap-2", covered && "invisible")}
          >
            {children}
          </span>
          <span
            className={cn("col-start-1 row-start-1 inline-flex items-center justify-center gap-2", !loading && "invisible")}
            role={loading ? "status" : undefined}
            aria-hidden={loading ? undefined : true}
          >
            <LoaderCircleIcon className="ap-spinner ap-live size-4 shrink-0" aria-hidden />
            {loadingText}
          </span>
          {success ? (
            <CheckIcon className="ap-check-in ap-live col-start-1 row-start-1 size-4" aria-hidden />
          ) : null}
        </span>
      ) : covered ? (
        <>
          <span className="contents invisible">{children}</span>
          {loading ? (
            <LoaderCircleIcon
              className="ap-spinner ap-live absolute top-1/2 left-1/2 size-4 -translate-x-1/2 -translate-y-1/2"
              aria-hidden
            />
          ) : (
            <CheckIcon
              className="ap-check-in ap-live absolute top-1/2 left-1/2 size-4 -translate-x-1/2 -translate-y-1/2"
              aria-hidden
            />
          )}
        </>
      ) : (
        children
      )}
    </ButtonPrimitive>
  )
}

export { Button }
