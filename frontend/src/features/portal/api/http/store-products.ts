import type { ProductRow } from '../types'
import { authRequest } from '@/lib/auth-request'
import { storePath } from './portal-http'

/** Máximo por página del backend (`Paging.MAX_SIZE`). */
export const PRODUCT_PAGE_SIZE = 100
/** Tope de páginas: 5000 listados (el inventario completo de un almacén grande). */
const MAX_PAGES = 50

/**
 * `GET /stores/{id}/products` siempre pagina (B10); el portal filtra en el cliente, así que trae todas las páginas
 * de `PRODUCT_PAGE_SIZE` hasta la primera incompleta.
 */
export async function allStoreProducts(storeId: string): Promise<ProductRow[]> {
  const all: ProductRow[] = []
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const rows = await authRequest<ProductRow[]>(storePath(storeId, `/products?page=${page}&size=${PRODUCT_PAGE_SIZE}`))
    all.push(...rows)
    if (rows.length < PRODUCT_PAGE_SIZE) break
  }
  return all
}
