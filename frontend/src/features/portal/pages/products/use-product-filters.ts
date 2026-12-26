import { useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { useAsync } from '@/lib/use-async'
import { getProductService } from '../../api/product-service'
import type { ProductRow } from '../../api/types'
import { useBranchSearchParam } from '../../hooks'
import { humanizeCode } from '../../lib/labels'
import { matchesStock, normalize } from './model'

/** Filtros de la tabla de productos guardados en la URL. */
export function useProductFilters(rows: ProductRow[]) {
  const [params, setParams] = useSearchParams()
  const options = useAsync('portal:product-options', async () => (await getProductService()).options())

  const q = params.get('q') ?? ''
  const estado = params.get('estado') ?? ''
  const stock = params.get('stock') ?? ''
  // Sin `?sucursal=` sigue a la sucursal activa de la barra; «Todas» se guarda como `sucursal=todas`.
  const sucursal = useBranchSearchParam()
  const categoria = params.get('categoria') ?? ''
  const fabricante = params.get('fabricante') ?? ''
  const imagenes = params.get('imagenes') ?? ''

  function setFilter(name: string, value: string) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(name, value)
        else next.delete(name)
        return next
      },
      { replace: true },
    )
  }

  function clearFilters() {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        // Sin `sucursal` vuelve a la sucursal activa de la barra de contexto, como «Quitar filtros».
        for (const name of ['q', 'estado', 'stock', 'sucursal', 'categoria', 'fabricante', 'imagenes']) next.delete(name)
        return next
      },
      { replace: true },
    )
  }

  const stateCounts = useMemo(
    () => ({ ACTIVE: rows.filter((row) => row.state === 'ACTIVE').length, INACTIVE: rows.filter((row) => row.state === 'INACTIVE').length }),
    [rows],
  )

  const branches = useMemo(() => [...new Map(rows.map((row) => [row.branchId, row.branchName])).entries()], [rows])
  const manufacturers = useMemo(
    () => [...new Map(rows.map((row) => [row.manufacturerId, row.manufacturerName])).entries()].toSorted((a, b) => a[1].localeCompare(b[1], 'es')),
    [rows],
  )
  const categoryOptions = useMemo(() => {
    const used = new Set(rows.map((row) => row.categoryId))
    const known = (options.data?.categories ?? []).filter((item) => used.has(item.id)).map((item) => ({ value: item.id, label: humanizeCode(item.code) }))
    return known.toSorted((a, b) => a.label.localeCompare(b.label, 'es'))
  }, [rows, options.data])

  const filtered = useMemo(() => {
    const term = normalize(q.trim())
    return rows.filter((row) => {
      if (term && !normalize(`${row.name} ${row.sku ?? ''} ${row.partNumber ?? ''}`).includes(term)) return false
      if (estado === 'publicados' && row.state !== 'ACTIVE') return false
      if (estado === 'borradores' && row.state !== 'INACTIVE') return false
      if (sucursal && row.branchId !== sucursal) return false
      if (categoria && row.categoryId !== categoria) return false
      if (fabricante && row.manufacturerId !== fabricante) return false
      if (imagenes === 'sin' && row.images.length > 0) return false
      if (imagenes === 'con' && row.images.length === 0) return false
      return matchesStock(row, stock)
    })
  }, [rows, q, estado, stock, sucursal, categoria, fabricante, imagenes])

  return {
    params, setParams, options, q, estado, stock, sucursal, categoria, fabricante, imagenes,
    setFilter, clearFilters, stateCounts, branches, manufacturers, categoryOptions, filtered,
  }
}
