import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { type VariantProps } from "class-variance-authority"
import { cn } from "cn"
import { badgeVariants } from "./badge-variants"

/**
 * Etiquetas compactas (§8.4): radio 4px, texto siempre explícito (el color nunca
 * es el único portador del estado). Variantes semánticas: success, warning,
 * danger, info y neutral. "Tienda verificada" y "Disponible" son etiquetas distintas.
 */

function Badge({
  className,
  variant = "default",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant }), className),
      },
      props
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  })
}

export { Badge }
