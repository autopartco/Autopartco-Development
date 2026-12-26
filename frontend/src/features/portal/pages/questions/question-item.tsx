import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { CornerDownRightIcon, EyeOffIcon, MessageSquareTextIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { productPath } from '@/features/marketplace/lib/paths'
import { relativeDate } from '@/features/marketplace/lib/review-labels'
import { cn } from '@/lib/utils'
import { getQuestionPortalService } from '../../api/question-service'
import type { PortalQuestion } from '../../api/question-types'
import { ConfirmDialog } from '@/components/common/confirm-dialog'
import { StatusBadge } from '@/components/common/status-badge'
import { usePortal } from '../../context'
import { focusMain } from '../../hooks'
import { formatDateTime } from '../../lib/labels'
import { invalidatePortalQuestions } from '../../lib/questions'

import { AnswerEditor } from './answer-editor'
import type { Status } from './model'

export function QuestionItem({ question, highlighted, statusFilter }: { question: PortalQuestion; highlighted: boolean; statusFilter: Status }) {
  const { storeId, can } = usePortal()
  const canAnswer = can('QUESTION_ANSWER')
  // El enlace de la notificación (`?pregunta=`) abre el editor si la pregunta sigue sin responder.
  const [editing, setEditing] = useState(canAnswer && highlighted && !question.answer)
  const [confirmingRemoval, setConfirmingRemoval] = useState(false)
  const ref = useRef<HTMLLIElement>(null)

  // ...y la enfoca y la deja a la vista. Con el editor abierto el foco pasa al campo de respuesta.
  useEffect(() => {
    if (!highlighted) return
    ref.current?.scrollIntoView({ block: 'center', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
    if (!editing) ref.current?.focus({ preventScroll: true })
    // Solo al llegar a la pregunta: abrir o cerrar el editor después no debe volver a moverla.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlighted])

  // Con el filtro «Sin responder» la pregunta sale de la lista al responderla: el foco vuelve al contenido.
  const saved = () => {
    setEditing(false)
    if (statusFilter === 'sin-responder') focusMain()
  }

  return (
    <li
      ref={ref}
      tabIndex={-1}
      aria-label={`Pregunta de ${question.author} sobre ${question.productName}`}
      className={cn('flex flex-col gap-3 py-5 outline-none', highlighted && 'rounded-md bg-ap-paper px-3 ring-2 ring-ap-graphite focus-visible:ring-2')}
    >
      <div className="flex flex-col gap-1.5">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
          <Link to={productPath(question.productId)} className="font-semibold break-words text-ap-ink underline-offset-4 hover:text-ap-red hover:underline">
            {question.productName}
          </Link>
          {question.hidden ? (
            <StatusBadge tone="warning">
              <EyeOffIcon aria-hidden className="mr-1 size-3.5" />
              Oculta por Autopartco
            </StatusBadge>
          ) : null}
        </p>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ap-muted">
          <span className="font-semibold text-ap-ink">{question.author}</span>
          <time dateTime={question.createdAt} title={formatDateTime(question.createdAt)}>
            {relativeDate(question.createdAt)}
          </time>
        </p>
        <p className="max-w-prose break-words whitespace-pre-line text-ap-ink">{question.question}</p>
      </div>

      {editing && canAnswer ? (
        <AnswerEditor question={question} initial={question.answer?.text ?? ''} onClose={() => setEditing(false)} onSaved={saved} />
      ) : question.answer ? (
        <div className="flex max-w-prose flex-col gap-2 rounded-md border border-ap-line border-l-4 border-l-ap-graphite bg-ap-paper p-3">
          <p className="flex flex-wrap items-center gap-x-2 text-xs font-semibold text-ap-ink">
            <CornerDownRightIcon aria-hidden className="size-3.5" />
            Tu respuesta
            <time dateTime={question.answer.answeredAt} className="font-normal text-ap-muted">
              {relativeDate(question.answer.answeredAt)}
            </time>
          </p>
          <p className="text-sm break-words whitespace-pre-line text-ap-ink">{question.answer.text}</p>
          {canAnswer ? (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" className="h-11 px-3" aria-label={`Editar tu respuesta a ${question.author}`} onClick={() => setEditing(true)}>
              Editar
            </Button>
            <Button variant="ghost" className="h-11 px-3 text-ap-danger" aria-label={`Borrar tu respuesta a ${question.author}`} onClick={() => setConfirmingRemoval(true)}>
              Borrar
            </Button>
          </div>
          ) : null}
        </div>
      ) : canAnswer ? (
        <div>
          <Button className="h-11 px-4" aria-label={`Responder a ${question.author}`} onClick={() => setEditing(true)}>
            <MessageSquareTextIcon aria-hidden />
            Responder
          </Button>
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmingRemoval}
        onOpenChange={setConfirmingRemoval}
        title="¿Borrar tu respuesta?"
        description="La pregunta volverá a quedar sin responder. Podrás escribir otra respuesta cuando quieras."
        confirmLabel="Borrar respuesta"
        destructive
        onConfirm={async () => {
          try {
            await (await getQuestionPortalService()).removeAnswer(storeId, question.id)
          } finally {
            invalidatePortalQuestions(storeId)
          }
        }}
      />
    </li>
  )
}
