import type { components } from '@/lib/api-schema'

/**
 * DTO públicos de servicios, generados desde el contrato OpenAPI (`docs/api/openapi.json`).
 */
type Schemas = components['schemas']

export type ServiceCardDto = Schemas['ServiceCard']

/**
 * `ServiceDetail`: la tarjeta con sus campos al mismo nivel (`@JsonUnwrapped`) más lo propio del detalle.
 * El esquema generado solo trae los campos propios (la tarjeta sale opcional por el `@JsonUnwrapped`), así que se
 * compone con `ServiceCard` para que los de la tarjeta sean obligatorios.
 */
export type ServiceDetailDto = ServiceCardDto & Schemas['ServiceDetail']

export type ServiceCategoryItemDto = Schemas['ServiceBrowseControllerCategoryItem']

export type ServiceSearchResponseDto = Schemas['ServiceBrowseControllerSearchResponse']

/** `SearchResponse.services` (franja de la búsqueda unificada). */
export type ServicesStripDto = Schemas['SearchResponseServices']

/** `HomeResponse.services`. */
export type HomeServicesDto = Schemas['HomeResponseServices']

/** `core/search/Suggestions.ServiceSuggestion`. */
export type ServiceSuggestionDto = Schemas['SuggestionsServiceSuggestion']
