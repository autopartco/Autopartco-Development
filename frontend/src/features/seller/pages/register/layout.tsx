import type { ReactNode } from 'react'
import { ClipboardCheckIcon } from 'lucide-react'
import { LoadingState } from '@/components/common/states'
import { AuthShell } from '@/features/auth/components/auth-shell'
import type { StoreApplicationStatus } from '../../api/types'
import { CRUMBS, STATUS_LABEL } from './constants'

export function Section({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-5 border-t border-ap-line pt-6 first:border-t-0 first:pt-0">
      <legend className="float-left mb-1 w-full">
        <span className="block text-block-title text-ap-ink">{title}</span>
      </legend>
      {description ? <div className="clear-both -mt-3 text-sm text-ap-muted">{description}</div> : null}
      <div className="clear-both">{children}</div>
    </fieldset>
  )
}

/** Recuadro con el nombre del almacén, el estado devuelto por el servidor y qué sigue. */
export function StatusPanel({ businessName, status, children }: { businessName: string; status: StoreApplicationStatus; children: ReactNode }) {
  return (
    <div className="flex w-full flex-col gap-3 rounded-r-md border-l-2 border-ap-graphite bg-ap-paper p-4 text-sm">
      <p className="flex items-center gap-2 font-semibold text-ap-ink">
        <ClipboardCheckIcon className="size-4 shrink-0 text-ap-muted" aria-hidden />
        <span>
          {businessName}: {STATUS_LABEL[status].toLowerCase()}
        </span>
      </p>
      <div className="text-ap-muted">{children}</div>
    </div>
  )
}

export function Loading({ message }: { message: string }) {
  return (
    <AuthShell width="wide" crumbs={CRUMBS} label="Para almacenes" title="Registra tu almacén">
      <title>Registrar almacén | Autopartco</title>
      <LoadingState label={message} rows={3} />
    </AuthShell>
  )
}
