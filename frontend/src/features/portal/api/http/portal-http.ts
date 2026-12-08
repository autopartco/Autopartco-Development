/** Ruta base de los recursos de un almacén. Las peticiones autenticadas usan `authRequest` (`@/lib/auth-request`). */
export const storePath = (storeId: string, suffix = '') => `/stores/${encodeURIComponent(storeId)}${suffix}`
