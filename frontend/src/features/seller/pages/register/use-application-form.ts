import { createElement, useRef, useState, type FormEvent } from 'react'
import { ACCOUNT_FIELDS, readAccount, readPasswordConfirm, validateAccount } from '@/features/auth/lib/account'
import { compact, emailError, requiredText, type FieldErrors } from '@/features/auth/lib/validation'
import { ApiError } from '@/lib/api'
import { useFormTouched } from '@/lib/use-form-touched'
import { useSubmitOnce } from '@/lib/use-submit-once'
import { useUnsavedChanges } from '@/lib/use-unsaved-changes'
import { getSellerApplicationService } from '../../api/seller-service'
import {
  DOCUMENT_LABELS,
  DOCUMENT_MAX_BYTES,
  REQUEST_MAX_BYTES,
  REQUIRED_DOCUMENTS,
  type LegalType,
  type SellerDocumentKey,
  type StoreRegistration,
} from '../../api/types'
import { ACCOUNT_FIELD_BY_CODE, ACCOUNT_PREFIX, documentId, OPEN_APPLICATION_CODE, parseBusinessType, STORE_FIELDS, storeId } from './constants'
import { CustomerOnlyBody, VerifyEmailBody } from './form-errors'
import { megabytes, splitServerErrors } from './helpers'
import type { FormError, FormMode } from './types'

/** Estado, validación y envío del formulario de solicitud de almacén (público o con sesión). */
export function useApplicationForm(mode: FormMode) {
  const withAccount = mode.kind === 'public'
  const [legalType, setLegalType] = useState<LegalType>('NATURAL_PERSON')
  const [accountErrors, setAccountErrors] = useState<FieldErrors>({})
  const [storeErrors, setStoreErrors] = useState<FieldErrors>({})
  const [documentErrors, setDocumentErrors] = useState<Partial<Record<SellerDocumentKey, string>>>({})
  const [legalTypeError, setLegalTypeError] = useState<string>()
  const [formError, setFormError] = useState<FormError>()
  const send = useSubmitOnce(
    async ({ account, store, documents }: { account: ReturnType<typeof readAccount> | undefined; store: StoreRegistration; documents: Partial<Record<SellerDocumentKey, File>> }) => {
      const service = await getSellerApplicationService()
      if (mode.kind === 'public' && account) {
        return { kind: 'public' as const, result: await service.submit({ account, store, legalType, documents }) }
      }
      return { kind: 'current-user' as const, result: await service.applyAsCurrentUser({ store, legalType, documents }) }
    },
  )
  const submitting = send.pending
  // Guardia de cambios sin guardar: formulario no controlado (y archivos elegidos solo en local).
  const form = useFormTouched()
  const blocker = useUnsavedChanges(form.touched && !submitting)
  const alertRef = useRef<HTMLDivElement>(null)
  const required = REQUIRED_DOCUMENTS[legalType]

  /** Enfoca el primer campo con error en el orden visual: almacén, documentos, cuenta. */
  function focusFirst(store: FieldErrors, documents: Partial<Record<SellerDocumentKey, string>>, account: FieldErrors) {
    const ids = [
      ...STORE_FIELDS.filter((field) => store[field]).map(storeId),
      ...required.filter((key) => documents[key]).map(documentId),
      ...ACCOUNT_FIELDS.filter((field) => account[field]).map((field) => `${ACCOUNT_PREFIX}${field}`),
    ]
    if (ids[0]) document.getElementById(ids[0])?.focus()
  }

  function showFormError(error: FormError) {
    setFormError(error)
    requestAnimationFrame(() => alertRef.current?.focus())
  }

  /** Errores propios de la solicitud con sesión. Devuelve `true` si lo manejó. */
  function handleCurrentUserError(error: ApiError, email: string): boolean {
    switch (error.code) {
      case 'SELLER_EMAIL_NOT_VERIFIED':
        showFormError({
          title: 'Verifica tu correo antes de solicitar el almacén.',
          body: createElement(VerifyEmailBody, { email }),
        })
        return true
      case 'SELLER_APPLICATION_CUSTOMER_ONLY':
        showFormError({
          title: 'Solo una cuenta de cliente puede solicitar un almacén.',
          body: createElement(CustomerOnlyBody),
        })
        return true
      case OPEN_APPLICATION_CODE:
        if (mode.kind === 'current-user') mode.onAlreadyOpen()
        return true
      default:
        return false
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const store: StoreRegistration = {
      businessName: String(data.get(storeId('businessName')) ?? '').trim(),
      nit: String(data.get(storeId('nit')) ?? '').trim(),
      businessEmail: String(data.get(storeId('businessEmail')) ?? '').trim(),
      businessType: parseBusinessType(String(data.get(storeId('businessType')) ?? '')),
    }
    const account = withAccount ? readAccount(data, ACCOUNT_PREFIX) : undefined
    const documents: Partial<Record<SellerDocumentKey, File>> = {}
    const nextDocumentErrors: Partial<Record<SellerDocumentKey, string>> = {}
    let total = 0
    for (const key of required) {
      const file = data.get(documentId(key))
      if (!(file instanceof File) || file.size === 0) {
        nextDocumentErrors[key] = `Adjunta: ${DOCUMENT_LABELS[key]}.`
      } else if (file.size > DOCUMENT_MAX_BYTES) {
        nextDocumentErrors[key] = `El archivo pesa ${megabytes(file.size)}; el máximo es 10 MB.`
      } else {
        documents[key] = file
        total += file.size
      }
    }
    const nextStoreErrors = compact({
      businessName: requiredText(store.businessName, 'El nombre del almacén', 255),
      nit: requiredText(store.nit, 'El NIT', 20),
      businessEmail: emailError(store.businessEmail, 200, 'El correo del almacén'),
    })
    const nextAccountErrors = account ? validateAccount(account, readPasswordConfirm(data, ACCOUNT_PREFIX)) : {}

    setStoreErrors(nextStoreErrors)
    setDocumentErrors(nextDocumentErrors)
    setAccountErrors(nextAccountErrors)
    setLegalTypeError(undefined)
    setFormError(undefined)
    if (
      Object.keys(nextStoreErrors).length > 0 ||
      Object.keys(nextDocumentErrors).length > 0 ||
      Object.keys(nextAccountErrors).length > 0
    ) {
      focusFirst(nextStoreErrors, nextDocumentErrors, nextAccountErrors)
      return
    }
    if (total > REQUEST_MAX_BYTES) {
      showFormError({ title: `Los documentos suman ${megabytes(total)}; entre todos no pueden pasar de 35 MB.` })
      return
    }

    // ÚNICA escritura: un solo multipart (datos + documentos) al pulsar «Enviar solicitud».
    // Los archivos se eligieron y validaron en local; no se subió nada al elegirlos.
    const outcome = await send.run({ account, store, documents })
    if (outcome.status === 'ok') {
      form.clear()
      const done = outcome.value
      if (done.kind === 'public' && mode.kind === 'public') mode.onResult(done.result)
      else if (done.kind === 'current-user' && mode.kind === 'current-user') mode.onResult(done.result, store.businessName)
    } else if (outcome.status === 'error') {
      const error = outcome.error
      if (!(error instanceof ApiError)) {
        showFormError({ title: 'No pudimos enviar la solicitud. Revisa tu conexión e inténtalo de nuevo.' })
        return
      }
      if (mode.kind === 'current-user' && handleCurrentUserError(error, mode.email)) return
      const accountField = withAccount && error.code ? ACCOUNT_FIELD_BY_CODE[error.code] : undefined
      if (accountField) {
        const next = { [accountField]: error.message }
        setAccountErrors(next)
        focusFirst({}, {}, next)
        return
      }
      const split = splitServerErrors(error.fieldErrors)
      if (Object.keys(split.account).length > 0 || Object.keys(split.store).length > 0 || split.legalType) {
        setAccountErrors(split.account)
        setStoreErrors(split.store)
        setLegalTypeError(split.legalType)
        focusFirst(split.store, {}, split.account)
        if (split.legalType && Object.keys(split.account).length === 0 && Object.keys(split.store).length === 0) {
          document.getElementById(`tipo-${legalType}`)?.focus()
        }
        return
      }
      // SELLER_DOCUMENTS_INCOMPLETE, UNSUPPORTED_FILE_TYPE, tamaño excedido u otros: mensaje del servidor.
      showFormError({ title: error.message })
    }
  }

  return {
    withAccount,
    legalType,
    setLegalType,
    accountErrors,
    storeErrors,
    documentErrors,
    setDocumentErrors,
    legalTypeError,
    formError,
    submitting,
    form,
    blocker,
    alertRef,
    required,
    handleSubmit,
  }
}
