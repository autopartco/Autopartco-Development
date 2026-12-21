import { authRequest } from '@/lib/auth-request'

export type NotificationKind =
  | 'ORDER_STATUS'
  | 'QUESTION'
  | 'ANSWER'
  | 'REVIEW_REQUEST'
  | 'REVIEW_REPLY'
  | 'STORE_ALERT'
  | 'ACCOUNT_SECURITY'
  | 'SYSTEM'

/** `NotificationResponse`: `link` es una ruta interna del frontend (`/…`) o `null`. */
export interface AppNotification {
  id: string
  kind: NotificationKind
  title: string
  message: string
  link: string | null
  read: boolean
  archived: boolean
  createdAt: string
}

/** `PageResponse` del backend (páginas desde 1). */
export interface NotificationPage {
  items: AppNotification[]
  page: number
  size: number
  total: number
  totalPages: number
}

export type NotificationStatus = 'active' | 'archived'


/** `GET /me/notifications?status=&page=&size=`. */
export async function listNotifications(status: NotificationStatus = 'active', page = 1, size = 20): Promise<NotificationPage> {
  const params = new URLSearchParams({ status, page: String(page), size: String(size) })
  return authRequest<NotificationPage>(`/me/notifications?${params}`)
}

/** `GET /me/notifications/unread-count` (solo la bandeja activa). */
export async function unreadNotificationCount(): Promise<number> {
  return (await authRequest<{ count: number }>('/me/notifications/unread-count')).count
}

/** `PATCH /me/notifications/{id}/read`. */
export async function markNotificationRead(id: string): Promise<void> {
  await authRequest<void>(`/me/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' })
}

/** `POST /me/notifications/read-all`. */
export async function markAllNotificationsRead(): Promise<void> {
  await authRequest<void>('/me/notifications/read-all', { method: 'POST' })
}

/** `POST /me/notifications/{id}/archive`: pasa al histórico. */
export async function archiveNotification(id: string): Promise<void> {
  await authRequest<void>(`/me/notifications/${encodeURIComponent(id)}/archive`, { method: 'POST' })
}

/** `POST /me/notifications/archive-read`: «Limpiar» las leídas. */
export async function archiveReadNotifications(): Promise<void> {
  await authRequest<void>('/me/notifications/archive-read', { method: 'POST' })
}
