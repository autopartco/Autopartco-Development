import { useId, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { CheckCircle2Icon } from 'lucide-react'
import { FormAlert, TextField } from '@/components/common/form-fields'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { actionErrorMessage } from '@/lib/errors'
import { useSubmitOnce } from '@/lib/use-submit-once'
import { getCoverageService, WAITLIST_CONSENT_VERSION } from '../api/coverage-service'
import type { GeoPoint } from '../api/types'

const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/

interface WaitlistDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Lugar tal como lo eligió el comprador; no se edita. */
  placeLabel: string
  point: GeoPoint
}

/** «Avísame cuando lleguen»: correo + consentimiento; un solo aviso y luego se borra el correo. */
export function WaitlistDialog({ open, onOpenChange, placeLabel, point }: WaitlistDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>{open ? <WaitlistForm placeLabel={placeLabel} point={point} onClose={() => onOpenChange(false)} /> : null}</DialogContent>
    </Dialog>
  )
}

function WaitlistForm({ placeLabel, point, onClose }: { placeLabel: string; point: GeoPoint; onClose: () => void }) {
  const id = useId()
  const [email, setEmail] = useState('')
  const [consent, setConsent] = useState(false)
  const [errors, setErrors] = useState<{ email?: string; consent?: string }>({})
  const [done, setDone] = useState(false)
  const submit = useSubmitOnce(async (address: string) =>
    (await getCoverageService()).joinWaitlist({
      email: address,
      placeLabel: placeLabel.slice(0, 120),
      latitude: Math.round(point.lat * 100) / 100,
      longitude: Math.round(point.lng * 100) / 100,
      consent: true,
      consentVersion: WAITLIST_CONSENT_VERSION,
    }),
  )

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const address = email.trim()
    const next = {
      email: EMAIL.test(address) ? undefined : 'Escribe un correo válido, por ejemplo nombre@correo.com.',
      consent: consent ? undefined : 'Marca la casilla para poder avisarte.',
    }
    setErrors(next)
    if (next.email || next.consent) return
    const result = await submit.run(address)
    if (result.status === 'ok') setDone(true)
  }

  if (done) {
    return (
      <div role="status" className="flex flex-col items-start gap-4">
        <DialogTitle className="flex items-start gap-2">
          <CheckCircle2Icon className="mt-1 size-5 shrink-0 text-ap-success" aria-hidden />
          Listo. Te escribiremos cuando haya almacenes cerca.
        </DialogTitle>
        <DialogDescription>Es un solo correo; después borramos tu dirección.</DialogDescription>
        <Button className="h-11 px-4" onClick={onClose}>
          Entendido
        </Button>
      </div>
    )
  }

  return (
    <form noValidate onSubmit={(event) => void onSubmit(event)} className="flex flex-col gap-4" aria-busy={submit.pending || undefined}>
      <DialogHeader>
        <DialogTitle>Avísame cuando lleguen</DialogTitle>
        <DialogDescription>
          Te escribimos una vez cuando haya un almacén cerca de <strong className="text-ap-ink">{placeLabel}</strong>.
        </DialogDescription>
      </DialogHeader>
      {submit.error ? (
        <FormAlert title="No pudimos guardar tu solicitud">
          {actionErrorMessage(submit.error, 'Inténtalo de nuevo en unos minutos.')}
        </FormAlert>
      ) : null}
      <TextField
        id={`${id}-email`}
        label="Correo"
        type="email"
        autoComplete="email"
        inputMode="email"
        maxLength={254}
        placeholder="nombre@correo.com"
        value={email}
        error={errors.email}
        disabled={submit.pending}
        onChange={(event) => setEmail(event.target.value)}
      />
      <div className="flex flex-col gap-1.5">
        <label className="flex cursor-pointer items-start gap-3 text-sm text-ap-ink">
          <Checkbox
            className="mt-0.5"
            checked={consent}
            disabled={submit.pending}
            aria-invalid={errors.consent ? true : undefined}
            aria-describedby={errors.consent ? `${id}-consent-error` : undefined}
            onCheckedChange={(checked) => setConsent(checked === true)}
          />
          <span>
            Autorizo a Autopartco a usar mi correo solo para este aviso, según la{' '}
            <Link to="/privacidad#avisos-cobertura" target="_blank" className="font-semibold text-ap-red underline-offset-4 hover:underline">
              política de datos
            </Link>
            .
          </span>
        </label>
        {errors.consent ? (
          <p id={`${id}-consent-error`} className="text-sm font-medium text-ap-danger">
            {errors.consent}
          </p>
        ) : null}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" className="h-11 px-4" disabled={submit.pending} onClick={onClose}>
          Cancelar
        </Button>
        <Button type="submit" className="h-11 px-4" loading={submit.pending} loadingText="Guardando…">
          Avisarme
        </Button>
      </DialogFooter>
    </form>
  )
}
