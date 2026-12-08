import type { AddressService, PersonAddressDto, PersonAddressRequestDto } from '../types'
import { authRequest } from '@/lib/auth-request'

/** Direcciones del comprador (`core/identity/web/MeController`: `GET` y `POST /me/addresses`). */
export function createHttpAddressService(): AddressService {
  return {
    simulated: false,
    async list() {
      return authRequest<PersonAddressDto[]>('/me/addresses')
    },
    async create(input: PersonAddressRequestDto) {
      return authRequest<PersonAddressDto>('/me/addresses', { method: 'POST', body: input })
    },
  }
}
