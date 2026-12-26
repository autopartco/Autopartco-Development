import { useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { ArrowLeftRightIcon, ArrowRightIcon } from 'lucide-react'
import { FormAlert, TextField } from '@/components/common/form-fields'
import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { pluralize } from '@/lib/format'
import { normalizeText } from '@/lib/fuzzy'
import { getInventoryService } from '../../api/inventory-service'
import { getProductService } from '../../api/product-service'
import type { TransferInput } from '../../api/types'
import { ConfirmDialog } from '@/components/common/confirm-dialog'
import { SelectField, TextAreaField } from '@/components/common/form-controls'
import { QueryError } from '../../components/query-boundary'
import { usePortal } from '../../context'
import { focusMain, useStoreQuery } from '../../hooks'
import { inventoryErrorMessage } from '../../lib/inventory'
import { MODE_OPTIONS, parseQuantity, type UiMode } from './model'
import { TransferSelectionList } from './transfer-selection-list'

export function NewTransfer({ branches }: { branches: { id: string; name: string }[] }) {
  const { storeId, invalidateStore, branchId: activeBranchId } = usePortal()
  const [params] = useSearchParams()
  const products = useStoreQuery('products', async (id) => (await getProductService()).list(id))
  // Origen: el del enlace (`?origen=`) o, si no hay, la sucursal activa de la barra de contexto.
  const preselected = params.get('origen') ?? activeBranchId ?? ''
  const [from, setFrom] = useState(branches.some((branch) => branch.id === preselected) ? preselected : '')
  const [to, setTo] = useState('')
  const [mode, setMode] = useState<UiMode>('ALL')
  const [selected, setSelected] = useState<Record<string, string>>({})
  const [oneId, setOneId] = useState('')
  const [oneQty, setOneQty] = useState('')
  const [notes, setNotes] = useState('')
  const [q, setQ] = useState('')
  const [touched, setTouched] = useState(false)
  const [confirming, setConfirming] = useState(false)
  // Una clave por intento: se reutiliza mientras la solicitud sea la misma y no haya terminado bien.
  const attempt = useRef<{ signature: string; key: string }>(undefined)

  const originRows = useMemo(
    () => (products.data ?? []).filter((row) => row.branchId === from && row.quantity > 0).toSorted((a, b) => a.name.localeCompare(b.name, 'es')),
    [products.data, from],
  )
  const byId = useMemo(() => new Map(originRows.map((row) => [row.id, row])), [originRows])
  const names = useMemo(() => new Map((products.data ?? []).map((row) => [row.id, row.name])), [products.data])
  const term = normalizeText(q)
  const visible = originRows.filter((row) => !term || normalizeText(`${row.name} ${row.sku ?? ''} ${row.partNumber ?? ''}`).includes(term))

  const items: { productId: string; quantity: number }[] =
    mode === 'SELECTION'
      ? Object.entries(selected).flatMap(([productId, text]) => {
          const row = byId.get(productId)
          const quantity = row ? parseQuantity(text, row.quantity) : undefined
          return quantity === undefined ? [] : [{ productId, quantity }]
        })
      : mode === 'ONE'
        ? (() => {
            const row = byId.get(oneId)
            const quantity = row ? parseQuantity(oneQty, row.quantity) : undefined
            return row && quantity !== undefined ? [{ productId: row.id, quantity }] : []
          })()
        : []
  const selectedCount = Object.keys(selected).length
  const units = mode === 'ALL' ? originRows.reduce((sum, row) => sum + row.quantity, 0) : items.reduce((sum, item) => sum + item.quantity, 0)
  const productCount = mode === 'ALL' ? originRows.length : items.length

  function problem(): string | undefined {
    if (!from) return 'Elige la sucursal de origen.'
    if (!to) return 'Elige la sucursal de destino.'
    if (from === to) return 'La sucursal de origen y la de destino deben ser distintas.'
    if (products.status !== 'success') return 'Espera a que carguen los productos de la sucursal.'
    if (mode === 'ALL' && originRows.length === 0) return 'La sucursal de origen no tiene existencias para transferir.'
    if (mode === 'SELECTION' && selectedCount === 0) return 'Marca al menos un producto.'
    if (mode === 'SELECTION' && items.length !== selectedCount) return 'Revisa las cantidades marcadas: cada una debe ser un entero de 1 hasta las existencias del producto.'
    if (mode === 'ONE' && !oneId) return 'Elige el producto.'
    if (mode === 'ONE' && items.length === 0) return 'Escribe una cantidad válida: un entero de 1 hasta las existencias del producto.'
    return undefined
  }
  const error = touched ? problem() : undefined
  const fromName = branches.find((branch) => branch.id === from)?.name ?? ''
  const toName = branches.find((branch) => branch.id === to)?.name ?? ''

  function changeFrom(value: string) {
    setFrom(value)
    setSelected({})
    setOneId('')
    setOneQty('')
    if (value === to) setTo('')
  }

  async function send() {
    const body: Omit<TransferInput, 'idempotencyKey'> = {
      fromBranchId: from,
      toBranchId: to,
      mode: mode === 'ALL' ? 'ALL' : 'ITEMS',
      ...(mode === 'ALL' ? {} : { items }),
      ...(notes.trim() ? { notes: notes.trim() } : {}),
    }
    const signature = JSON.stringify(body)
    if (attempt.current?.signature !== signature) attempt.current = { signature, key: crypto.randomUUID() }
    try {
      const transfer = await (await getInventoryService()).transfer(storeId, { ...body, idempotencyKey: attempt.current.key })
      attempt.current = undefined
      invalidateStore()
      toast.success(`Transferiste ${pluralize(transfer.totalUnits, 'unidad', 'unidades')} de ${transfer.fromBranchName} a ${transfer.toBranchName}.`)
      setSelected({})
      setOneId('')
      setOneQty('')
      setNotes('')
      setTouched(false)
      focusMain()
    } catch (failure) {
      // Se queda en el diálogo con el motivo; reintentar reutiliza la misma clave.
      const status = failure instanceof ApiError ? failure.status : undefined
      const message = inventoryErrorMessage(failure, 'No pudimos transferir el inventario. Inténtalo de nuevo.', names)
      throw new ApiError(message, { status: status !== undefined && status >= 500 ? status : 409, cause: failure })
    }
  }

  return (
    <section aria-labelledby="nueva-transferencia" className="flex flex-col gap-5 border-t border-ap-line-strong pt-4">
      <h2 id="nueva-transferencia" className="text-block-title text-ap-ink">
        Nueva transferencia
      </h2>
      <form
        noValidate
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault()
          setTouched(true)
          if (!problem()) setConfirming(true)
        }}
      >
        <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr]">
          <SelectField id="transf-origen" label="Sucursal de origen" placeholder="Elige el origen" options={branches.map((branch) => ({ value: branch.id, label: branch.name }))} value={from} onChange={(event) => changeFrom(event.target.value)} />
          <ArrowRightIcon className="mb-3 hidden size-5 text-ap-muted sm:block" aria-hidden />
          <SelectField
            id="transf-destino"
            label="Sucursal de destino"
            placeholder="Elige el destino"
            options={branches.filter((branch) => branch.id !== from).map((branch) => ({ value: branch.id, label: branch.name }))}
            value={to}
            onChange={(event) => setTo(event.target.value)}
          />
        </div>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1 text-sm font-semibold text-ap-ink">Qué quieres mover</legend>
          {MODE_OPTIONS.map((option) => (
            <label key={option.value} className="flex min-h-11 cursor-pointer items-start gap-3 rounded-md border border-ap-line-strong p-3 transition-colors hover:bg-ap-paper has-checked:border-ap-graphite has-checked:bg-ap-paper has-checked:shadow-[inset_3px_0_0_var(--ap-red)]">
              <input type="radio" name="transf-modo" value={option.value} checked={mode === option.value} onChange={() => setMode(option.value)} className="mt-1 size-4 accent-ap-red" />
              <span className="flex flex-col">
                <span className="text-sm font-semibold text-ap-ink">{option.label}</span>
                <span className="text-xs text-ap-muted">{option.hint}</span>
              </span>
            </label>
          ))}
        </fieldset>

        {from && products.status === 'loading' && !products.data ? <p role="status" className="text-sm text-ap-muted">Cargando los productos de la sucursal…</p> : null}
        {products.status === 'error' ? <QueryError error={products.error} what="los productos" onRetry={products.retry} /> : null}

        {from && mode === 'SELECTION' && products.data ? (
          <TransferSelectionList originRows={originRows} visible={visible} selected={selected} setSelected={setSelected} q={q} setQ={setQ} />
        ) : null}

        {from && mode === 'ONE' && products.data ? (
          <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <SelectField
              id="transf-producto"
              label="Producto"
              placeholder="Elige el producto"
              options={originRows.map((row) => ({ value: row.id, label: `${row.name} (${row.quantity} disponibles)` }))}
              value={oneId}
              onChange={(event) => setOneId(event.target.value)}
            />
            <TextField id="transf-cantidad" label="Cantidad" inputMode="numeric" autoComplete="off" value={oneQty} onChange={(event) => setOneQty(event.target.value.replace(/\D/g, '').slice(0, 7))} />
          </div>
        ) : null}

        <TextAreaField id="transf-notas" label="Notas" optional rows={2} maxLength={255} value={notes} onChange={(event) => setNotes(event.target.value)} />

        {from && to && productCount > 0 ? (
          <p role="status" className="rounded-md border border-ap-line bg-ap-paper p-3 text-sm text-ap-ink">
            Moverás <strong className="font-semibold">{pluralize(units, 'unidad', 'unidades')}</strong> de {pluralize(productCount, 'producto', 'productos')} desde <strong className="font-semibold">{fromName}</strong> hacia <strong className="font-semibold">{toName}</strong>.
          </p>
        ) : null}
        {error ? <FormAlert title="Revisa la transferencia">{error}</FormAlert> : null}
        <div>
          <Button type="submit" className="h-11 px-5">
            <ArrowLeftRightIcon aria-hidden />
            Revisar y transferir
          </Button>
        </div>
      </form>

      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title="¿Transferir inventario?"
        description={
          <>
            Se moverán <strong>{pluralize(units, 'unidad', 'unidades')}</strong> ({pluralize(productCount, 'producto', 'productos')}) de <strong>{fromName}</strong> a <strong>{toName}</strong>. Las existencias cambian de inmediato en las dos sucursales y el movimiento queda registrado.
          </>
        }
        confirmLabel="Transferir ahora"
        onConfirm={send}
      />
    </section>
  )
}
