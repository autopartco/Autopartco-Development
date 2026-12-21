import { invalidateAsync } from '@/lib/use-async'
import type { NewStaffMember } from '../../api/console-types'
import { ADMIN_CACHE_PREFIX } from '../../hooks'

export const KEY = `${ADMIN_CACHE_PREFIX}staff`
export const EMPTY_MEMBER: NewStaffMember = { email: '', name: '', surname: '', identification: '', dateBirth: '', numberPhone: '', roleId: '' }

export function reload() {
  invalidateAsync(KEY)
}
