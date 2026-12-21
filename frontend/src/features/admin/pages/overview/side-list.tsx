import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Skeleton } from '@/components/ui/skeleton'
import type { AsyncResult } from '@/lib/use-async'
import { AdminQueryError, AdminSection } from '../../components/admin-kit'

/** Bloque de contexto lateral: lista corta con su estado de carga y error. */
export function SideList<T>({ id, title, result, what, empty, to, linkLabel, children }: { id: string; title: string; result: AsyncResult<T[]>; what: string; empty: string; to: string; linkLabel: string; children: (rows: T[]) => ReactNode }) {
  return (
    <AdminSection id={id} title={title}>
      {result.data === undefined ? (
        result.status === 'error' ? (
          <AdminQueryError error={result.error} what={what} onRetry={result.retry} className="p-4" />
        ) : (
          <Skeleton className="h-20">
            <span className="sr-only">Cargando {what}…</span>
          </Skeleton>
        )
      ) : result.data.length === 0 ? (
        <p className="text-sm text-ap-muted">{empty}</p>
      ) : (
        children(result.data)
      )}
      <Link to={to} className="inline-flex min-h-11 w-fit items-center text-sm font-semibold text-ap-red underline-offset-4 hover:underline">
        {linkLabel}
      </Link>
    </AdminSection>
  )
}
