import type { Benefit, BenefitsService } from '../types'
import { authRequest } from '@/lib/auth-request'

/** `MyBenefitsController`: `GET /marketplace/me/benefits` (solo del titular de la sesión). */
export function createHttpBenefitsService(): BenefitsService {
  return {
    async list() {
      return authRequest<Benefit[]>('/marketplace/me/benefits')
    },
  }
}
