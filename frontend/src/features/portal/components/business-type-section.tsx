import { useState } from 'react'
import { toast } from 'sonner'
import { FormSection } from '@/components/common/form-section'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { pluralize } from '@/lib/format'
import { getPortalService } from '../api/portal-service'
import type { BusinessType, BusinessTypeImpact, StoreProfile } from '../api/types'
import { usePortal } from '../context'
import { actionErrorMessage } from '@/lib/errors'
import { ConfirmDialog } from '@/components/common/confirm-dialog'

const OPTION_CLASS =
  'flex min-h-14 cursor-pointer items-start gap-3 rounded-md border border-ap-line-strong bg-ap-white p-3 transition-colors hover:bg-ap-paper has-data-checked:border-ap-red has-data-checked:bg-ap-red-tint has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-(--focus) has-disabled:cursor-default has-disabled:hover:bg-ap-white'

const BUSINESS_TYPE_OPTIONS: { value: BusinessType; label: string; description: string }[] = [
  { value: 'PARTS', label: 'Repuestos', description: 'Vendes repuestos con envío o recogida.' },
  { value: 'SERVICES', label: 'Servicios', description: 'Eres un taller: ofreces servicios y recibes citas.' },
  { value: 'BOTH', label: 'Repuestos y servicios', description: 'Vendes repuestos y también atiendes en taller.' },
]

const labelOf = (type: BusinessType) => BUSINESS_TYPE_OPTIONS.find((option) => option.value === type)?.label ?? type

/** Cifras y avisos del diálogo. Solo `span`: la descripción del diálogo es un párrafo. */
function ImpactSummary({ impact }: { impact: BusinessTypeImpact }) {
  const counts = [
    pluralize(impact.publishedProducts, 'producto publicado', 'productos publicados'),
    pluralize(impact.activeServices, 'servicio activo', 'servicios activos'),
    pluralize(impact.upcomingBookings, 'cita por atender', 'citas por atender'),
  ]
  return (
    <span className="flex flex-col gap-3">
      <span>Tu menú y tu perfil se ajustan al nuevo enfoque. No borramos ni despublicamos nada.</span>
      <span className="font-medium text-ap-ink">Hoy tienes {counts.join(', ')}.</span>
      {impact.recommendBoth ? (
        <span className="border-l-2 border-ap-warning pl-3 text-ap-ink">Tienes productos y servicios activos: te conviene «Repuestos y servicios».</span>
      ) : null}
      {impact.profileIncomplete ? (
        <span className="border-l-2 border-ap-warning pl-3 text-ap-ink">Tu perfil quedará incompleto hasta que publiques al menos un producto.</span>
      ) : null}
    </span>
  )
}

/**
 * «Enfoque del negocio» en «Tienda»: repuestos, servicios o ambos. Con `STORE_UPDATE`, elegir otra opción carga el
 * impacto y pide confirmación; sin el permiso solo se muestra.
 */
export function BusinessTypeSection({ profile }: { profile: StoreProfile }) {
  const { storeId, can, invalidateStore } = usePortal()
  const editable = can('STORE_UPDATE')
  const current = profile.businessType ?? 'PARTS'
  const [loading, setLoading] = useState<BusinessType>()
  const [impact, setImpact] = useState<BusinessTypeImpact>()
  // El diálogo se cierra con su animación: el impacto se conserva para no vaciar el título mientras sale.
  const [open, setOpen] = useState(false)

  async function choose(next: BusinessType) {
    if (!editable || next === current || loading) return
    setLoading(next)
    try {
      setImpact(await (await getPortalService()).businessTypeImpact(storeId, next))
      setOpen(true)
    } catch (error) {
      toast.error(actionErrorMessage(error, 'No pudimos revisar el cambio de enfoque. Inténtalo de nuevo.'))
    } finally {
      setLoading(undefined)
    }
  }

  return (
    <FormSection
      layout="split"
      title="Enfoque del negocio"
      description="Ordena tu menú y lo que te pedimos para completar el perfil. Puedes cambiarlo cuando quieras."
      className="border-t border-ap-line-strong pt-4"
    >
      <RadioGroup
        aria-label="Enfoque del negocio"
        value={current}
        disabled={!editable}
        aria-busy={loading ? true : undefined}
        onValueChange={(next) => void choose(next as BusinessType)}
      >
        {BUSINESS_TYPE_OPTIONS.map((option) => (
          <label key={option.value} className={OPTION_CLASS}>
            <RadioGroupItem value={option.value} className="mt-0.5" />
            <span className="flex min-w-0 flex-col">
              <span className="font-medium text-ap-ink">
                {option.label}
                {loading === option.value ? <span className="ml-2 text-sm font-normal text-ap-muted">Revisando…</span> : null}
              </span>
              <span className="text-sm text-ap-muted">{option.description}</span>
            </span>
          </label>
        ))}
      </RadioGroup>
      {!editable ? <p className="text-sm text-ap-muted">Solo el propietario o un administrador puede cambiar el enfoque.</p> : null}
      <ConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={impact ? `¿Cambiar el enfoque a «${labelOf(impact.to)}»?` : ''}
        description={impact ? <ImpactSummary impact={impact} /> : null}
        confirmLabel="Cambiar enfoque"
        loadingText="Cambiando…"
        errorMessage={(error) => actionErrorMessage(error, 'No pudimos cambiar el enfoque. Inténtalo de nuevo.')}
        onConfirm={async () => {
          if (!impact) return
          await (await getPortalService()).changeBusinessType(storeId, impact.to)
          invalidateStore()
          toast.success(`Tu enfoque ahora es «${labelOf(impact.to)}».`)
        }}
      />
    </FormSection>
  )
}
