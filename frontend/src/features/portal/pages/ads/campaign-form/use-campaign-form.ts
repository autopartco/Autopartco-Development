import { useMemo, useRef, useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { actionErrorMessage } from '@/lib/errors'
import { invalidateAsync, useAsync } from '@/lib/use-async'
import { useSubmitOnce } from '@/lib/use-submit-once'
import { adsApi, type AdCampaign, type AdCampaignInput, type AdPlacement, type AdPlacementPrice } from '../../../api/ads-api'
import { getProductService } from '../../../api/product-service'
import { startAdCheckout } from '../../../components/ads/start-ad-checkout'
import { adErrorMessage, daysBetween, EMPTY_TARGETING, estimateTotal, isStoreOnly, PLACEMENT_ORDER, toDayString } from '../../../lib/ads'
import { MAX_DAYS, MAX_PRODUCTS, MAX_START_AHEAD_DAYS, type PickItem } from './model'

interface FormProps {
  storeId: string
  campaign?: AdCampaign
  prices: AdPlacementPrice[]
}

export function useCampaignForm({ storeId, campaign, prices }: FormProps) {
  const navigate = useNavigate()
  const listPath = `/portal/${encodeURIComponent(storeId)}/publicidad`
  const products = useAsync(`portal:${storeId}:ads:products`, async () => (await getProductService()).list(storeId))
  const options = useAsync('portal:ads:product-options', async () => (await getProductService()).options())
  const makes = useAsync('portal:vehicles:makes', async () => (await getProductService()).listMakes())

  const [today] = useState(() => new Date())
  const minStart = toDayString(today)
  const maxStart = toDayString(new Date(today.getFullYear(), today.getMonth(), today.getDate() + MAX_START_AHEAD_DAYS))

  const [name, setName] = useState(campaign?.name ?? '')
  const [productIds, setProductIds] = useState<string[]>(campaign?.productIds ?? [])
  const [placements, setPlacements] = useState<AdPlacement[]>(campaign?.placements ?? [])
  const [startsOn, setStartsOn] = useState(campaign?.startsOn ?? minStart)
  const [endsOn, setEndsOn] = useState(campaign?.endsOn ?? '')
  const [keywords, setKeywords] = useState((campaign?.targeting.keywords ?? []).join(', '))
  const [categoryIds, setCategoryIds] = useState(campaign?.targeting.categoryIds ?? [])
  const [makeIds, setMakeIds] = useState(campaign?.targeting.makeIds ?? [])
  const [productFilter, setProductFilter] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string>()
  const alertRef = useRef<HTMLDivElement>(null)

  // Un producto aparece una vez aunque esté en varias sucursales; solo se ofrecen los publicados (activos).
  const publishable = useMemo(() => {
    const unique = new Map<string, PickItem>()
    for (const row of products.data ?? []) {
      if (row.state === 'ACTIVE' && !unique.has(row.id)) unique.set(row.id, { id: row.id, label: row.name, detail: row.sku ?? row.partNumber ?? undefined })
    }
    return [...unique.values()].toSorted((a, b) => a.label.localeCompare(b.label, 'es-CO'))
  }, [products.data])
  const visibleProducts = useMemo(() => {
    const needle = productFilter.trim().toLocaleLowerCase('es-CO')
    return needle ? publishable.filter((item) => `${item.label} ${item.detail ?? ''}`.toLocaleLowerCase('es-CO').includes(needle)) : publishable
  }, [publishable, productFilter])

  const days = daysBetween(startsOn, endsOn)
  const total = estimateTotal(placements, prices, days)
  const activePrices = prices.filter((price) => price.active)
  const editable = !campaign || campaign.status === 'DRAFT'
  // Solo «Mapa del inicio»: se anuncia el almacén; productos y segmentación no aplican.
  const storeOnly = isStoreOnly(placements)

  function buildInput(): AdCampaignInput | undefined {
    const next: Record<string, string> = {}
    if (!name.trim()) next.name = 'Ponle un nombre a la campaña para reconocerla.'
    else if (name.trim().length > 80) next.name = 'Usa máximo 80 caracteres.'
    if (!storeOnly && productIds.length === 0) next.products = 'Elige al menos un producto publicado.'
    else if (!storeOnly && productIds.length > MAX_PRODUCTS) next.products = `Una campaña admite hasta ${MAX_PRODUCTS} productos.`
    if (placements.length === 0) next.placements = 'Elige al menos una ubicación.'
    if (!startsOn) next.startsOn = 'Indica cuándo empieza.'
    else if (startsOn < minStart || startsOn > maxStart) next.startsOn = 'Debe empezar desde hoy y hasta dentro de 60 días.'
    if (!endsOn) next.endsOn = 'Indica cuándo termina.'
    else if (days === 0) next.endsOn = 'La fecha final no puede ser anterior a la inicial.'
    else if (days > MAX_DAYS) next.endsOn = `Una campaña dura máximo ${MAX_DAYS} días.`
    setErrors(next)
    if (Object.keys(next).length > 0) {
      setFormError('Revisa los campos marcados antes de continuar.')
      requestAnimationFrame(() => alertRef.current?.focus())
      return undefined
    }
    return {
      name: name.trim(),
      productIds: storeOnly ? [] : productIds,
      placements,
      startsOn,
      endsOn,
      targeting: storeOnly
        ? EMPTY_TARGETING
        : {
        ...(campaign?.targeting ?? EMPTY_TARGETING),
        keywords: [...new Set(keywords.split(/[,\n]/).map((word) => word.trim()).filter(Boolean))],
        categoryIds,
        makeIds,
      },
    }
  }

  const save = useSubmitOnce(async (pay: boolean) => {
    const input = buildInput()
    if (!input) return
    setFormError(undefined)
    const saved = campaign ? await adsApi.update(storeId, campaign.id, input) : await adsApi.create(storeId, input)
    invalidateAsync(`portal:${storeId}:ads:`)
    if (pay) {
      try {
        await startAdCheckout(storeId, saved)
      } catch (error) {
        toast.error(adErrorMessage(error, actionErrorMessage(error, 'Guardamos el borrador, pero no pudimos abrir el pago. Págalo desde la lista.')))
        void navigate(listPath)
      }
      return
    }
    toast.success('Guardaste el borrador de la campaña.')
    void navigate(listPath)
  })

  async function submit(pay: boolean) {
    const result = await save.run(pay)
    if (result.status === 'error') {
      setFormError(adErrorMessage(result.error, actionErrorMessage(result.error, 'No pudimos guardar la campaña. Inténtalo de nuevo.')))
      requestAnimationFrame(() => alertRef.current?.focus())
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    void submit(false)
  }

  const pending = save.pending
  const perPlacement = placements
    .map((placement) => ({ placement, price: prices.find((candidate) => candidate.placement === placement)?.dailyPrice ?? 0 }))
    .toSorted((a, b) => PLACEMENT_ORDER.indexOf(a.placement) - PLACEMENT_ORDER.indexOf(b.placement))

  return {
    listPath, products, options, makes, minStart, maxStart,
    name, setName, productIds, setProductIds, placements, setPlacements, startsOn, setStartsOn, endsOn, setEndsOn,
    keywords, setKeywords, categoryIds, setCategoryIds, makeIds, setMakeIds, productFilter, setProductFilter,
    errors, formError, alertRef, publishable, visibleProducts, days, total, activePrices, editable, storeOnly,
    submit, onSubmit, pending, perPlacement,
  }
}
