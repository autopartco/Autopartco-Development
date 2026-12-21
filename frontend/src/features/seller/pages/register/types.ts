import type { ReactNode } from 'react'
import type { CurrentUserApplicationResult, SellerApplicationResult } from '../../api/types'

export type FormError = { title: string; body?: ReactNode }

export type FormMode =
  | { kind: 'public'; onResult: (result: SellerApplicationResult) => void }
  | {
      kind: 'current-user'
      email: string
      onResult: (result: CurrentUserApplicationResult, businessName: string) => void
      /** El servidor respondió que ya hay una solicitud en curso. */
      onAlreadyOpen: () => void
    }
