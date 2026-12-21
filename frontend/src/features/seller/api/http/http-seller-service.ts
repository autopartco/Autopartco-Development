import { apiRequest } from '@/lib/api'
import type { components } from '@/lib/api-schema'
import { authRequest } from '@/lib/auth-request'
import type { SellerApplicationService, SellerDocumentKey, StoreApplicationStatus, StoreRegistration } from '../types'

type Schemas = components['schemas']

/** `SellerSignupResponse` (storesuite/onboarding). */
type SellerSignupResponseDto = Schemas['SellerSignupResponse']

/** `StoreApplicationCreatedResponse`. */
type StoreApplicationCreatedDto = Schemas['StoreApplicationCreatedResponse']

/** `storesuite.onboarding.StoreApplicationResponse`. */
type StoreApplicationDto = Schemas['OnboardingStoreApplicationResponse']

/** `StoreSetupResponse` (storesuite/onboarding). El esquema tipa `status` como `string`; el servidor emite un `StoreApplicationStatus`. */
type StoreSetupDto = Omit<Schemas['StoreSetupResponse'], 'status'> & { status: StoreApplicationStatus }

/**
 * Cuerpo multipart: la parte `request` va como JSON con su propio Content-Type para que
 * Spring la lea con `@RequestPart`; cada documento, en su parte con nombre.
 */
function multipart(request: unknown, documents: Partial<Record<SellerDocumentKey, File>>): FormData {
  const form = new FormData()
  form.append('request', new Blob([JSON.stringify(request)], { type: 'application/json' }))
  for (const [key, file] of Object.entries(documents)) {
    if (file) form.append(key, file, file.name)
  }
  return form
}

function setupForm(input: { businessDescription?: string; logo?: File; banner?: File }): FormData {
  const form = new FormData()
  if (input.businessDescription?.trim()) form.append('businessDescription', input.businessDescription.trim())
  if (input.logo) form.append('logo', input.logo, input.logo.name)
  if (input.banner) form.append('banner', input.banner, input.banner.name)
  return form
}

const trimStore = (store: StoreRegistration): StoreRegistration => ({ ...store, businessEmail: store.businessEmail.trim() })

/**
 * `POST /store-applications` (público en `WebSecurityConfig.PUBLIC_ROUTES`) crea la cuenta y la
 * solicitud; `/me/store-applications` (con token) usa la cuenta con sesión. Los errores de
 * validación llegan con claves como `account.email` o `store.nit`.
 */
export function createHttpSellerApplicationService(): SellerApplicationService {
  return {
    simulated: false,

    async submit(input) {
      const request = {
        account: { ...input.account, email: input.account.email.trim() },
        store: trimStore(input.store),
        legalType: input.legalType,
      }
      const dto = await apiRequest<SellerSignupResponseDto>('/store-applications', {
        method: 'POST',
        body: multipart(request, input.documents),
      })
      return {
        email: dto.account.email,
        businessName: dto.store.businessName,
        verificationEmailSent: dto.account.verificationEmailSent,
        status: dto.applicationStatus,
        planCode: dto.planCode,
      }
    },

    async applyAsCurrentUser(input) {
      const request = { store: trimStore(input.store), legalType: input.legalType }
      return authRequest<StoreApplicationCreatedDto>('/me/store-applications', {
        method: 'POST',
        body: multipart(request, input.documents),
      })
    },

    async completeSetupAuthenticated(applicationId, input) {
      const dto = await authRequest<StoreSetupDto>(`/me/store-applications/${encodeURIComponent(applicationId)}/setup`, {
        method: 'POST',
        body: setupForm(input),
      })
      return { storeId: dto.storeId, status: dto.status, trialEndsAt: dto.trialEndsAt }
    },

    async requestSetupLink(applicationId) {
      await authRequest<void>(`/me/store-applications/${encodeURIComponent(applicationId)}/setup-link`, { method: 'POST' })
    },

    async myApplications() {
      const list = await authRequest<StoreApplicationDto[]>('/me/store-applications')
      return list.map((dto) => ({
        applicationId: dto.applicationId,
        storeId: dto.storeId,
        businessName: dto.businessName,
        status: dto.status,
        reviewNotes: dto.reviewNotes ?? undefined,
        createdAt: dto.createdAt,
        reviewedAt: dto.reviewedAt ?? undefined,
      }))
    },
  }
}
