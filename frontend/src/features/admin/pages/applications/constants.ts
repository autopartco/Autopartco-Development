import type { StoreApplicationStatus } from '@/features/seller/api/types'
import type { StoreApplication } from '../../api/types'
import { DAY_MS, startOfDay, timeOf } from '../../lib/labels'

export const PAGE_SIZE = 20

export type StatusView = 'pendientes' | 'por-configurar' | 'activas' | 'rechazadas' | 'todas'

/** Vistas del control segmentado, en el orden del flujo de verificación. El valor va en la URL (`?estado=`). */
export const STATUS_VIEWS: { value: StatusView; label: string; status?: StoreApplicationStatus; caption: string; empty: string }[] = [
  { value: 'pendientes', label: 'Pendientes', status: 'PENDING_REVIEW', caption: 'Solicitudes pendientes de revisión', empty: 'No hay solicitudes por revisar' },
  {
    value: 'por-configurar',
    label: 'Aprobadas por configurar',
    status: 'CONFIGURATION_PENDING',
    caption: 'Solicitudes aprobadas pendientes de configuración',
    empty: 'Ninguna solicitud aprobada espera configuración',
  },
  { value: 'activas', label: 'Activas', status: 'ACTIVE', caption: 'Solicitudes de almacenes activos', empty: 'Aún no hay almacenes activos' },
  { value: 'rechazadas', label: 'Rechazadas', status: 'REJECTED', caption: 'Solicitudes rechazadas', empty: 'No hay solicitudes rechazadas' },
  { value: 'todas', label: 'Todas', caption: 'Todas las solicitudes de almacenes', empty: 'Aún no hay solicitudes de almacenes' },
]

export const isStatusView = (value: string | null): value is StatusView => STATUS_VIEWS.some((view) => view.value === value)

export type LegalFilter = 'ALL' | StoreApplication['legalType']

export const LEGAL_OPTIONS: { value: LegalFilter; label: string }[] = [
  { value: 'ALL', label: 'Todos' },
  { value: 'NATURAL_PERSON', label: 'Persona natural' },
  { value: 'LEGAL_ENTITY', label: 'Persona jurídica' },
]

export const FOCUS_RING = 'relative has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ap-red'

/** Normaliza para buscar sin tildes ni mayúsculas ("medellin" encuentra "Medellín"). */
export const normalize = (value: string): string => value.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Días completos desde el envío (0 = hoy). */
export const daysWaiting = (createdAt: string) => Math.max(0, Math.round((startOfDay(Date.now()) - startOfDay(timeOf(createdAt))) / DAY_MS))

export const isReviewed = (row: StoreApplication) => row.status !== 'PENDING_REVIEW'
