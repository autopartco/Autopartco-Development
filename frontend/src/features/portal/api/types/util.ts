/**
 * Quita `null` de los campos de una petición: el contrato los admite (`campo?: T | null`) pero el cliente nunca
 * envía `null`, solo omite el campo.
 */
export type NoNull<T> = { [K in keyof T]: Exclude<T[K], null> }
