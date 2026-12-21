import { useEffect, useRef, useState, type FormEvent } from 'react'
import type { StepStatus } from '@/components/common/stepper'
import type { DraftForm, FieldErrors } from '@/lib/use-draft-form'
import { focusById } from '../../lib/forms'
import type { StepId } from '../../lib/publish-checklist'
import { STEPS, focusIdOf, stepIndex, type Field, type StepDef, type Values } from './model'

/** Asistente por pasos: paso actual, pasos recorridos y foco al cambiar de paso. */
export function useProductSteps(mode: 'create' | 'edit', draft: DraftForm<Values>, validateValues: (values: Values) => FieldErrors) {
  const { values } = draft
  const [step, setStep] = useState<StepId>('producto')
  const [left, setLeft] = useState<StepId[]>(() => (mode === 'edit' ? STEPS.filter((item) => item.id !== 'revision').map((item) => item.id) : []))
  const [focusReq, setFocusReq] = useState<{ step: StepId; field?: string; n: number }>()
  const focusSeq = useRef(0)

  // Foco al cambiar de paso: primer error o el encabezado del paso.
  useEffect(() => {
    if (!focusReq) return
    if (focusReq.field) focusById(focusIdOf(focusReq.field))
    else document.getElementById(`paso-${focusReq.step}-titulo`)?.focus()
  }, [focusReq])

  function goTo(target: StepId, field?: string) {
    setStep(target)
    setFocusReq({ step: target, field, n: (focusSeq.current += 1) })
  }

  function markLeft(ids: StepId[]) {
    setLeft((current) => [...new Set([...current, ...ids])])
  }

  /** Muestra los errores del paso y devuelve su primer campo inválido. */
  function checkStep(def: StepDef, errors: FieldErrors): Field | undefined {
    for (const field of def.fields) draft.touch(field)
    return def.fields.find((field) => errors[field])
  }

  function requestStep(target: StepId) {
    const from = stepIndex(step)
    const to = stepIndex(target)
    if (to === from) return
    if (mode === 'create' && to > from) {
      const errors = validateValues(values)
      for (const def of STEPS.slice(from, to)) {
        const bad = checkStep(def, errors)
        markLeft([def.id])
        if (bad) {
          goTo(def.id, bad)
          return
        }
      }
    } else if (to < from) {
      markLeft([step])
    }
    goTo(target)
  }

  const goNext = () => {
    const next = STEPS[stepIndex(step) + 1]
    if (next) requestStep(next.id)
  }
  const goPrevious = () => {
    const previous = STEPS[stepIndex(step) - 1]
    if (previous) requestStep(previous.id)
  }

  function onFormSubmit(event: FormEvent<HTMLFormElement>) {
    // Enter dentro de un campo avanza de paso; nunca envía el formulario (eso es solo de los botones finales).
    event.preventDefault()
    if (step !== 'revision') goNext()
  }

  function stepStatus(def: StepDef): StepStatus {
    if (def.fields.some((field) => draft.errorFor(field))) return 'error'
    if (!left.includes(def.id)) return 'idle'
    if (def.fields.some((field) => draft.errors[field])) return 'error'
    if (def.id === 'vehiculos' && !values.universal && values.vehicleRules.length === 0) return 'idle'
    if (def.id === 'imagenes' && values.gallery.length === 0) return 'idle'
    return 'complete'
  }

  return { step, goTo, markLeft, requestStep, goNext, goPrevious, onFormSubmit, stepStatus }
}
