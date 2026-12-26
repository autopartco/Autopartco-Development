import { useEffect, useId } from 'react'
import { useSearchParams } from 'react-router'
import { MessageCircleQuestionIcon, SearchXIcon } from 'lucide-react'
import { EmptyState, ErrorState } from '@/components/common/states'
import { Button } from '@/components/ui/button'
import { ApiError } from '@/lib/api'
import { pluralize } from '@/lib/format'
import { useAsync } from '@/lib/use-async'
import { cn } from '@/lib/utils'
import { getQuestionPortalService } from '../api/question-service'
import { FilterBar } from '../components/filter-bar'
import { ListSkeleton } from '@/components/common/list-skeleton'
import { PageHeader } from '@/components/common/workspace-header'
import { QueryBoundary } from '../components/query-boundary'
import { ServerPager } from '@/components/common/server-pager'
import { StatusBadge } from '@/components/common/status-badge'
import { usePortal } from '../context'
import { useActiveBranches } from '../hooks'
import { usePortalQuestionPending } from '../lib/questions'

import { QuestionItem } from './questions/question-item'
import { STATUS_FILTERS, type Status } from './questions/model'

/**
 * `/portal/:storeId/preguntas`: preguntas de compradores sobre los productos del almacén. Los filtros viven en la
 * URL. `?pregunta={id}` abre y enfoca esa pregunta (enlace de la notificación): si no está en la página actual,
 * recorre las páginas hasta encontrarla.
 */
export default function PortalQuestionsPage() {
  const { storeId, can } = usePortal()
  const [params, setParams] = useSearchParams()
  const branchFieldId = useId()
  const { branches } = useActiveBranches()

  const target = params.get('pregunta') ?? ''
  const rawStatus = params.get('estado')
  const status: Status = rawStatus === 'respondidas' || rawStatus === 'todas' || rawStatus === 'sin-responder' ? rawStatus : target ? 'todas' : 'sin-responder'
  const branchId = params.get('sucursal') ?? ''
  const page = Math.max(1, Number(params.get('pagina')) || 1)
  const answered = status === 'respondidas' ? true : status === 'sin-responder' ? false : undefined

  const pending = usePortalQuestionPending()
  const list = useAsync(`portal:${storeId}:questions:list:${status}:${branchId}:${page}`, async () =>
    (await getQuestionPortalService()).list(storeId, { answered, branchId: branchId || undefined, page }),
  )

  function update(next: Record<string, string>, resetPage = true) {
    const merged = new URLSearchParams(params)
    for (const [name, value] of Object.entries(next)) {
      if (value) merged.set(name, value)
      else merged.delete(name)
    }
    if (resetPage) merged.delete('pagina')
    // Al elegir filtros a mano el enlace de la notificación ya no aplica.
    if (resetPage && !('pregunta' in next)) merged.delete('pregunta')
    setParams(merged, { replace: true })
  }

  const data = list.status === 'success' ? list.data : undefined
  const found = data?.items.some((item) => item.id === target) ?? false
  const lastPage = data ? data.page >= data.totalPages : false

  // Busca la pregunta del enlace en las páginas siguientes.
  useEffect(() => {
    if (target && data && !found && !lastPage) {
      const merged = new URLSearchParams(params)
      merged.set('pagina', String(data.page + 1))
      setParams(merged, { replace: true })
    }
  }, [target, data, found, lastPage, params, setParams])

  const forbidden = list.status === 'error' && list.error instanceof ApiError && list.error.status === 403
  const pendingCount = pending.data ?? 0
  const filtered = status !== 'sin-responder' || branchId !== ''
  const reset = () => setParams(new URLSearchParams(), { replace: true })

  return (
    <>
      <title>Preguntas | Autopartco</title>
      <PageHeader
        title="Preguntas"
        help={can('QUESTION_ANSWER') ? undefined : 'Tu rol puede ver las preguntas, pero no responderlas.'}
        meta={pendingCount > 0 ? <StatusBadge tone="warning">{pluralize(pendingCount, 'pregunta sin responder', 'preguntas sin responder')}</StatusBadge> : undefined}
      />

      {forbidden ? (
        <ErrorState title="No tienes acceso a las preguntas de esta tienda" description="Pídele al propietario del almacén que revise tus permisos o cambia de almacén desde el selector." />
      ) : (
        <section aria-labelledby="lista-preguntas" className="flex flex-col gap-4">
          <h2 id="lista-preguntas" className="sr-only">
            Lista de preguntas
          </h2>
          <FilterBar
            label="Filtrar preguntas"
            quick={{
              label: 'Filtrar por respuesta',
              value: status,
              defaultValue: 'sin-responder',
              onChange: (value) => update({ estado: value }),
              options: STATUS_FILTERS.map((option) => ({ ...option, count: option.value === 'sin-responder' && pending.data !== undefined ? pendingCount : undefined })),
            }}
            more={
              branches.length > 1
                ? [
                    {
                      id: branchFieldId,
                      label: 'Sucursal',
                      placeholder: 'Todas las sucursales',
                      value: branchId,
                      onChange: (value) => update({ sucursal: value }),
                      options: branches.map((branch) => ({ value: branch.id, label: branch.name })),
                    },
                  ]
                : []
            }
            onClearAll={reset}
          />

          {target && data && !found && lastPage ? (
            <p role="status" className="rounded-md border border-ap-line bg-ap-paper p-3 text-sm text-ap-ink">
              No encontramos la pregunta del aviso. Puede que ya la hayan respondido o que la hayan quitado.
            </p>
          ) : null}

          <QueryBoundary result={list} what="las preguntas" keepPrevious skeleton={<ListSkeleton rows={4} label="Cargando las preguntas" />}>
            {(result) =>
              result.total === 0 ? (
                filtered ? (
                  <EmptyState icon={<SearchXIcon />} title="Ninguna pregunta coincide" description="Prueba con otro estado o sucursal, o quita los filtros para ver todas.">
                    <Button variant="outline" className="h-11 px-4" onClick={reset}>
                      Quitar filtros
                    </Button>
                  </EmptyState>
                ) : (
                  <EmptyState
                    icon={<MessageCircleQuestionIcon />}
                    title="No tienes preguntas sin responder"
                    description="Cuando un comprador pregunte por uno de tus productos, aparecerá aquí y te avisaremos."
                  />
                )
              ) : (
                <div className="flex flex-col gap-4">
                  <ul className={cn('flex flex-col divide-y divide-ap-line border-y border-ap-line', list.isStale && 'opacity-60')} aria-busy={list.isStale || undefined}>
                    {result.items.map((question) => (
                      <QuestionItem key={question.id} question={question} highlighted={question.id === target} statusFilter={status} />
                    ))}
                  </ul>
                  <ServerPager
                    page={result.page}
                    totalPages={result.totalPages}
                    total={result.total}
                    singular="pregunta"
                    plural="preguntas"
                    busy={list.status === 'loading'}
                    onPageChange={(next) => update({ pagina: String(next) }, false)}
                  />
                </div>
              )
            }
          </QueryBoundary>
        </section>
      )}
    </>
  )
}
