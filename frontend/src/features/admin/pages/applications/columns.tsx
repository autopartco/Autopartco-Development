import type { DataColumn } from '@/components/common/data-table'
import { Button } from '@/components/ui/button'
import { pluralize } from '@/lib/format'
import { StatusBadge } from '@/components/common/status-badge'
import { formatDate, formatDateTime } from '@/features/portal/lib/labels'
import type { StoreApplication } from '../../api/types'
import { APPLICATION_STATUS, LEGAL_TYPE_LABEL, timeOf } from '../../lib/labels'
import { daysWaiting, isReviewed } from './constants'

/** Columnas de la tabla de solicitudes; `pendingView` simplifica la tabla de la cola de revisión. */
export function applicationColumns(pendingView: boolean, onSelect: (applicationId: string) => void): DataColumn<StoreApplication>[] {
const columns: DataColumn<StoreApplication>[] = [
  {
    id: 'store',
    header: 'Almacén',
    rowHeader: true,
    sortValue: (row) => row.businessName,
    cell: (row) => (
      <div className="min-w-0">
        <p className="font-semibold text-ap-ink">{row.businessName}</p>
        <p className="ap-ref text-ap-muted">NIT {row.nit}</p>
        {pendingView ? null : <p className="text-xs text-ap-muted">{LEGAL_TYPE_LABEL[row.legalType]}</p>}
      </div>
    ),
  },
  // Fuera de "Pendientes" el tipo va bajo el NIT para dejar sitio a la revisión.
  ...(pendingView
    ? [
        {
          id: 'type',
          header: 'Tipo',
          sortValue: (row) => LEGAL_TYPE_LABEL[row.legalType],
          cell: (row) => LEGAL_TYPE_LABEL[row.legalType],
          className: 'hidden md:table-cell',
        } satisfies DataColumn<StoreApplication>,
      ]
    : []),
  {
    id: 'applicant',
    header: 'Solicitante',
    cell: (row) => (row.applicantEmail ? <span className="break-all">{row.applicantEmail}</span> : <span className="text-ap-muted">Cuenta eliminada</span>),
    className: pendingView ? 'hidden lg:table-cell' : 'hidden 2xl:table-cell',
  },
  ...(pendingView
    ? [
        {
          id: 'docs',
          header: 'Documentos',
          align: 'end',
          sortValue: (row) => row.documents.length,
          cell: (row) =>
            row.documents.length === 0 ? <StatusBadge tone="warning">Sin documentos</StatusBadge> : <span className="ap-num">{row.documents.length}</span>,
          className: 'hidden sm:table-cell',
        } satisfies DataColumn<StoreApplication>,
      ]
    : []),
  {
    id: 'date',
    header: 'Enviada',
    sortValue: (row) => timeOf(row.createdAt),
    cell: (row) => {
      const waiting = daysWaiting(row.createdAt)
      return (
        <div className="whitespace-nowrap">
          <time dateTime={row.createdAt} className="ap-ref text-ap-ink">
            {formatDate(row.createdAt)}
          </time>
          {isReviewed(row) ? null : (
            <p className={waiting >= 3 ? 'text-xs font-medium text-ap-warning' : 'text-xs text-ap-muted'}>
              {waiting === 0 ? 'Hoy' : `Hace ${pluralize(waiting, 'día', 'días')}`}
            </p>
          )}
        </div>
      )
    },
    className: pendingView ? undefined : 'hidden md:table-cell',
  },
  {
    id: 'status',
    header: 'Estado',
    cell: (row) => <StatusBadge tone={APPLICATION_STATUS[row.status].tone}>{APPLICATION_STATUS[row.status].label}</StatusBadge>,
  },
  ...(pendingView
    ? []
    : [
        {
          id: 'reviewer',
          header: 'Revisada por',
          sortValue: (row) => row.reviewer?.name ?? '',
          cell: (row) =>
            !isReviewed(row) ? (
              <span className="text-ap-muted">Sin revisar</span>
            ) : row.reviewer ? (
              <div className="min-w-0">
                <p className="text-ap-ink">{row.reviewer.name}</p>
                <p className="truncate text-xs text-ap-muted" title={row.reviewer.email}>
                  {row.reviewer.email}
                </p>
              </div>
            ) : (
              <span className="text-ap-muted">Revisor no disponible</span>
            ),
          className: 'hidden lg:table-cell',
        } satisfies DataColumn<StoreApplication>,
        {
          id: 'reviewedAt',
          defaultHidden: true,
          header: 'Fecha de revisión',
          sortValue: (row) => (row.reviewedAt ? timeOf(row.reviewedAt) : 0),
          cell: (row) =>
            !isReviewed(row) ? (
              <span className="text-ap-muted">—</span>
            ) : row.reviewedAt ? (
              <time dateTime={row.reviewedAt} className="ap-ref whitespace-nowrap text-ap-ink">
                {formatDateTime(row.reviewedAt)}
              </time>
            ) : (
              <span className="text-ap-muted">Fecha no registrada</span>
            ),
        } satisfies DataColumn<StoreApplication>,
      ]),
  {
    id: 'actions',
    header: 'Acciones',
    actions: true,
    align: 'end',
    cell: (row) =>
      isReviewed(row) ? (
        <Button variant="outline" className="h-11 px-4" aria-label={`Ver la solicitud de ${row.businessName}`} onClick={() => onSelect(row.applicationId)}>
          Ver
        </Button>
      ) : (
        <Button variant="outline" className="h-11 px-4" aria-label={`Revisar la solicitud de ${row.businessName}`} onClick={() => onSelect(row.applicationId)}>
          Revisar
        </Button>
      ),
  },
]
  return columns
}
