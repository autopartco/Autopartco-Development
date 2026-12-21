import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { useDraftForm } from '@/lib/use-draft-form'
import { useSubmitOnce } from '@/lib/use-submit-once'
import { useUnsavedChanges } from '@/lib/use-unsaved-changes'
import { getProductService } from '../../api/product-service'
import type { ProductOptions, ProductRow, PublishBlocker, StoreManufacturer } from '../../api/types'
import type { ManufacturerChoice } from '../../components/manufacturer-combobox'
import { usePortal } from '../../context'
import { humanizeCode } from '../../lib/labels'
import { releasePreviews, resolveMainKey } from '../../lib/product-gallery'
import { buildChecklist } from '../../lib/publish-checklist'
import { buildJob } from './build-job'
import { handleSubmitError } from './handle-error'
import { STEPS, stepIndex, validatorFor, valuesFrom, type Intent, type Job, type StepDef, type Values } from './model'
import { useProductSteps } from './use-product-steps'

export interface ProductFormProps {
  mode: 'create' | 'edit'
  rows: ProductRow[]
  options: ProductOptions
  manufacturers: StoreManufacturer[]
  /** Alta: sucursales activas. Edición: sucursales donde está el producto. */
  branches: { value: string; label: string }[]
  /** Sucursales activas para agregar el producto a otra en la edición. */
  storeBranches: { value: string; label: string }[]
}

/** Estado y envío (alta y edición). */
export function useProductForm({ mode, rows, options, manufacturers: initialManufacturers, branches }: ProductFormProps) {
  const { storeId, can, promptUpgrade, invalidateStore } = usePortal()
  const navigate = useNavigate()
  const base = `/portal/${encodeURIComponent(storeId)}`
  const first = rows[0]
  const [initial] = useState(() => valuesFrom(first, branches[0]?.value ?? ''))
  const [validateValues] = useState(() => validatorFor(mode))
  const draft = useDraftForm<Values>({ initial, validate: validateValues })
  const { values } = draft

  const steps = useProductSteps(mode, draft, validateValues)
  const { step, goTo, markLeft } = steps

  const [blockers, setBlockers] = useState<PublishBlocker[]>([])
  const [ruleErrors, setRuleErrors] = useState<Record<number, string>>({})
  const [similarServer, setSimilarServer] = useState<{ name: string; suggestions: { id: string; name: string }[] }>()
  const [formError, setFormError] = useState<string>()
  const [alertNonce, setAlertNonce] = useState(0)
  const [pendingIntent, setPendingIntent] = useState<Intent>()
  const alertRef = useRef<HTMLDivElement>(null)
  const lastIntent = useRef<Intent>('draft')

  const manufacturers = useMemo(() => {
    if (first && !initialManufacturers.some((item) => item.id === first.manufacturerId)) {
      return [...initialManufacturers, { id: first.manufacturerId, name: first.manufacturerName, approved: first.manufacturerApproved }]
    }
    return initialManufacturers
  }, [initialManufacturers, first])

  const submitOnce = useSubmitOnce(async (job: Job) => {
    const service = await getProductService()
    return job.mode === 'create'
      ? service.create(storeId, job.input, job.files)
      : service.update(storeId, job.branchId, job.productId, job.input, job.files)
  })
  const pending = submitOnce.pending
  const savedRef = useRef(false)
  const blocker = useUnsavedChanges(() => draft.isDirty && !savedRef.current)

  // Libera las URL de previsualización al salir del formulario (los pasos se montan y desmontan).
  const galleryRef = useRef(values.gallery)
  useEffect(() => {
    galleryRef.current = values.gallery
  })
  useEffect(() => () => releasePreviews(galleryRef.current), [])

  useEffect(() => {
    if (alertNonce > 0) alertRef.current?.focus()
  }, [alertNonce])

  function clearServerFeedback() {
    setBlockers([])
    setRuleErrors({})
    setSimilarServer(undefined)
    setFormError(undefined)
  }

  async function submit(intent: Intent, overrides?: Partial<Values>) {
    clearServerFeedback()
    lastIntent.current = intent
    const current = { ...values, ...overrides }
    const check = draft.validateAll()
    if (!check.valid) {
      markLeft(STEPS.map((def) => def.id))
      const badStep = STEPS.find((def) => def.fields.some((field) => check.errors[field]))
      const badField = badStep?.fields.find((field) => check.errors[field])
      if (badStep) goTo(badStep.id, badField)
      setFormError(`Falta completar datos del paso “${badStep?.label ?? 'Producto'}”. No se guardó nada.`)
      return
    }
    const job = buildJob(mode, intent, current, rows, first)
    if (job === 'missing') return
    if (job === 'unchanged') {
      toast.info('No hay cambios para guardar.')
      return
    }
    setPendingIntent(intent)
    const result = await submitOnce.run(job)
    setPendingIntent(undefined)
    if (result.status === 'busy') return
    if (result.status === 'error') {
      handleSubmitError(
        { mode, draft, promptUpgrade, goTo, setBlockers, setRuleErrors, setSimilarServer, setFormError, bumpAlert: () => setAlertNonce((n) => n + 1) },
        result.error,
        current,
      )
      return
    }
    // Se marca como guardado con una referencia: el guardia se evalúa al navegar, antes del siguiente render.
    savedRef.current = true
    draft.markSaved()
    if (mode === 'create') {
      toast.success(intent === 'publish' ? `“${result.value.name}” se creó y ya está publicado.` : 'Borrador guardado. Completa lo que falte y publícalo cuando esté listo.')
      navigate(intent === 'publish' ? `${base}/productos` : `${base}/productos/${encodeURIComponent(result.value.id)}`, { replace: true })
    } else {
      toast.success(intent === 'publish' ? 'Cambios guardados y producto publicado.' : intent === 'unpublish' ? 'Cambios guardados y producto retirado del marketplace.' : 'Cambios guardados.')
      navigate(`${base}/productos`, { replace: true })
    }
    invalidateStore()
  }

  function changeBranch(branchId: string) {
    const row = rows.find((candidate) => candidate.branchId === branchId)
    draft.patch({ branchId, ...(row ? { price: String(Math.round(row.price)), quantity: String(row.quantity) } : {}) })
  }

  function setManufacturer(choice: ManufacturerChoice) {
    setSimilarServer(undefined)
    draft.patch({ manufacturerId: choice.id, newManufacturerName: choice.newName, confirmNewManufacturer: choice.confirmed })
  }

  function pickSuggestion(id: string) {
    setSimilarServer(undefined)
    draft.patch({ manufacturerId: id, newManufacturerName: '', confirmNewManufacturer: false })
  }

  function confirmSimilar() {
    setSimilarServer(undefined)
    draft.patch({ confirmNewManufacturer: true })
    void submit(lastIntent.current, { confirmNewManufacturer: true })
  }

  /** Alta: unidades totales entre sucursales, o `undefined` mientras falte alguna. */
  const createdUnits = values.listings.length > 0 && values.listings.every((listing) => listing.quantity) ? values.listings.reduce((sum, listing) => sum + Number(listing.quantity), 0) : undefined

  /** Si se quitó la sucursal que se está editando, pasa a otra donde siga el producto. */
  function handleListingRemoved(branchId: string) {
    if (values.branchId !== branchId) return
    const other = rows.find((row) => row.branchId !== branchId)
    if (other) changeBranch(other.branchId)
  }

  const checklist = buildChecklist({
    images: values.gallery.length,
    rules: values.vehicleRules.length,
    universal: values.universal,
    hasManufacturer: Boolean(values.manufacturerId || values.newManufacturerName.trim()),
    price: values.price ? Number(values.price) : undefined,
    description: values.description,
    quantity: mode === 'create' ? createdUnits : values.quantity ? Number(values.quantity) : undefined,
    subscriptionInactive: blockers.some((item) => item.code === 'SUBSCRIPTION_INACTIVE'),
  })

  const categoryOptions = options.categories.map((item) => ({ value: item.id, label: humanizeCode(item.code) }))
  const manufacturerName = values.manufacturerId ? (manufacturers.find((item) => item.id === values.manufacturerId)?.name ?? '') : values.newManufacturerName.trim()
  const published = first?.state === 'ACTIVE'
  const canPublish = can('PRODUCT_PUBLISH')
  const stepDef = STEPS[stepIndex(step)] as StepDef
  const mainItem = values.gallery.find((item) => item.key === resolveMainKey(values.gallery, values.mainKey))
  const busy = pending
  const label = (intent: Intent, idle: string) => (pendingIntent === intent ? 'Guardando…' : idle)

  return {
    base,
    storeId,
    values,
    draft,
    ...steps,
    stepDef,
    blockers,
    ruleErrors,
    setRuleErrors,
    similarServer,
    formError,
    alertRef,
    pending,
    blocker,
    busy,
    label,
    submit,
    manufacturers,
    categoryOptions,
    manufacturerName,
    setManufacturer,
    pickSuggestion,
    confirmSimilar,
    changeBranch,
    handleListingRemoved,
    checklist,
    published,
    canPublish,
    mainItem,
    first,
  }
}
