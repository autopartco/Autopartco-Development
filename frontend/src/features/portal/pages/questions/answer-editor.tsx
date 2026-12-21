import { useId, useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { useSubmitOnce } from '@/lib/use-submit-once'
import { getQuestionPortalService } from '../../api/question-service'
import type { PortalQuestion } from '../../api/question-types'
import { TextAreaField } from '@/components/common/form-controls'
import { usePortal } from '../../context'
import { actionErrorMessage } from '@/lib/errors'
import { invalidatePortalQuestions } from '../../lib/questions'

import { ANSWER_MAX } from './model'

/** Responder en línea: texto de hasta 1000 caracteres sin datos de contacto (el servidor valida). */
export function AnswerEditor({ question, initial, onClose, onSaved }: { question: PortalQuestion; initial: string; onClose: () => void; onSaved: () => void }) {
  const { storeId } = usePortal()
  const fieldId = useId()
  const [text, setText] = useState(initial)
  const [error, setError] = useState<string>()
  const save = useSubmitOnce(async () => (await getQuestionPortalService()).answer(storeId, question.id, text.trim()))

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (text.trim().length === 0) {
      setError('Escribe la respuesta antes de publicarla.')
      return
    }
    setError(undefined)
    const result = await save.run()
    if (result.status === 'ok') {
      invalidatePortalQuestions(storeId)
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
        maxLength={ANSWER_MAX}
        value={text}
        autoFocus
        disabled={save.pending}
        error={error}
        onChange={(event) => setText(event.target.value)}
        placeholder="Responde con datos concretos: compatibilidad, medidas, disponibilidad."
        hint={
          <span aria-live="polite">
            {text.length} de {ANSWER_MAX} caracteres. Sin teléfonos, correos ni enlaces; la respuesta la verá cualquier visitante.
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
