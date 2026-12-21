import { Progress as ProgressPrimitive } from "@base-ui/react/progress"
import { cn } from "cn"

/**
 * Barra de progreso. El indicador ocupa todo el carril y se escala en X: animar `transform` no recalcula el layout
 * en cada fotograma, como sí pasaría con el ancho que Base UI fija por defecto.
 */
function Progress({
  className,
  indicatorClassName,
  value,
  min = 0,
  max = 100,
  ...props
}: ProgressPrimitive.Root.Props & { indicatorClassName?: string }) {
  const ratio = value == null || max <= min ? 0 : Math.min(Math.max((value - min) / (max - min), 0), 1)
  return (
    <ProgressPrimitive.Root data-slot="progress" value={value} min={min} max={max} className={cn("w-full", className)} {...props}>
      <ProgressPrimitive.Track
        data-slot="progress-track"
        className="relative block h-2 w-full overflow-hidden rounded-full bg-ap-paper"
      >
        <ProgressPrimitive.Indicator
          data-slot="progress-indicator"
          style={{ width: "100%", transform: `scaleX(${ratio})` }}
          className={cn("block h-full origin-left bg-foreground transition-transform ap-dur-panel ease-ap-out", indicatorClassName)}
        />
      </ProgressPrimitive.Track>
    </ProgressPrimitive.Root>
  )
}

export { Progress }
