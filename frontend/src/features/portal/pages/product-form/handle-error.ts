import type { Dispatch, SetStateAction } from 'react'
import { ApiError } from '@/lib/api'
import { actionErrorMessage, publishBlockers } from '@/lib/errors'
import type { DraftForm, FieldErrors } from '@/lib/use-draft-form'
import type { PublishBlocker } from '../../api/types'
import type { StepId } from '../../lib/publish-checklist'
import { STEPS, fieldForServerKey, readRuleErrors, readSuggestions, stepOfField, type Field, type Values } from './model'

export interface SubmitErrorContext {
  mode: 'create' | 'edit'
  draft: DraftForm<Values>
  promptUpgrade: (error: unknown) => boolean
  goTo: (target: StepId, field?: string) => void
  setBlockers: Dispatch<SetStateAction<PublishBlocker[]>>
  setRuleErrors: Dispatch<SetStateAction<Record<number, string>>>
  setSimilarServer: Dispatch<SetStateAction<{ name: string; suggestions: { id: string; name: string }[] } | undefined>>
  setFormError: Dispatch<SetStateAction<string | undefined>>
  bumpAlert: () => void
}

export function handleSubmitError(context: SubmitErrorContext, error: unknown, submitted: Values) {
  const { mode, draft, promptUpgrade, goTo, setBlockers, setRuleErrors, setSimilarServer, setFormError, bumpAlert } = context
  if (promptUpgrade(error)) return
  const notPublishable = publishBlockers(error)
  if (notPublishable) {
    setBlockers(notPublishable)
    goTo('revision')
    bumpAlert()
    return
  }
  if (error instanceof ApiError) {
    if (error.code === 'MANUFACTURER_SIMILAR') {
      setSimilarServer({ name: submitted.newManufacturerName, suggestions: readSuggestions(error.details) })
      goTo('producto', 'manufacturerId')
      return
    }
    if (error.code === 'VEHICLE_RULE_INVALID') {
      setRuleErrors(readRuleErrors(error.details))
      setFormError('Alguna regla de vehículo no es válida. Revisa las marcadas y corrígelas.')
      goTo('vehiculos')
      bumpAlert()
      return
    }
    const fieldCodes: Record<string, Field> = {
      MANUFACTURER_PENDING_LIMIT: 'manufacturerId',
      MANUFACTURER_NAME_UNAVAILABLE: 'manufacturerId',
      PRODUCT_IMAGE_LIMIT_REACHED: 'gallery',
      ...(mode === 'create' ? { BRANCH_NOT_FOUND: 'listings' as const } : {}),
    }
    const byCode = error.code ? fieldCodes[error.code] : undefined
    if (byCode) {
      draft.setServerErrors({ [byCode]: error.message })
      goTo(stepOfField(byCode), byCode)
      return
    }
    const mapped: FieldErrors = {}
    for (const [key, message] of Object.entries(error.fieldErrors)) {
      const field = fieldForServerKey(key, mode)
      if (field && !mapped[field]) mapped[field] = message
    }
    const firstField = STEPS.flatMap((def) => def.fields).find((field) => mapped[field])
    if (firstField) {
      draft.setServerErrors(mapped)
      goTo(stepOfField(firstField), firstField)
      setFormError('Hay datos por corregir. Los marcamos en el paso correspondiente.')
      return
    }
  }
  setFormError(actionErrorMessage(error, 'No pudimos guardar el producto. Inténtalo de nuevo.'))
  bumpAlert()
}
