import { useId, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { useSubmitOnce } from '@/lib/use-submit-once'
import { getReviewPortalService } from '../../api/review-service'
import type { PortalReview } from '../../api/review-types'
import { TextAreaField } from '@/components/common/form-controls'
import { usePortal } from '../../context'
import { actionErrorMessage } from '@/lib/errors'
import { invalidatePortalReviews } from '../../lib/reviews'

import { REPLY_MAX, typeOf } from './model'

/** Responder en línea: texto de hasta 1000 caracteres sin enlaces (el servidor valida). */
export function ReplyEditor({ review, initial, onClose, onSaved }: { review: PortalReview; initial: string; onClose: () => void; onSaved: () => void }) {
  const { storeId } = usePortal()
  const fieldId = useId()
  const [text, setText] = useState(initial)
  const [error, setError] = useState<string>()
  const save = useSubmitOnce(async () => (await getReviewPortalService()).reply(storeId, typeOf(review), review.id, text.trim()))

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (text.trim().length === 0) {
      setError('Escribe la respuesta antes de publicarla.')
      return
    }
    setError(undefined)
    const result = await save.run()
    if (result.status === 'ok') {
      invalidatePortalReviews(storeId)
      onSaved()
    } else if (result.status === 'error') {
      setError(actionErrorMessage(result.error, 'No pudimos publicar tu respuesta. Inténtalo de nuevo.'))
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-3 rounded-md border border-ap-line bg-ap-paper p-3">
      <TextAreaField
        id={fieldId}
        label={initial ? 'Editar tu respuesta' : 'Tu respuesta'}
        rows={4}
        maxLength={REPLY_MAX}
        value={text}
        autoFocus
        disabled={save.pending}
        error={error}
        onChange={(event) => setText(event.target.value)}
        placeholder="Agradece, aclara o ofrece una solución. Sé breve y cordial."
        hint={
          <span aria-live="polite">
            {text.length} de {REPLY_MAX} caracteres. Sin enlaces; la respuesta la verá cualquier visitante.
          </span>
        }
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" className="h-11 px-4" loading={save.pending} loadingText="Publicando…">
          {initial ? 'Guardar respuesta' : 'Publicar respuesta'}
        </Button>
        <Button type="button" variant="outline" className="h-11 px-4" disabled={save.pending} onClick={onClose}>
          Cancelar
        </Button>
      </div>
    </form>
  )
}
