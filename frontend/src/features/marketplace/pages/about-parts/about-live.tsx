import { Link } from 'react-router'
import { Container } from '@/components/common/page-header'
import { SectionHeader } from '@/components/common/section-header'
import { Skeleton } from '@/components/ui/skeleton'
import { formatNumber } from '@/lib/format'
import { useHome } from '../../hooks'
import { categoryIcon } from '../../home/category-icons'
import { categoryPath } from '../../lib/paths'
import { humanizeCode } from '../../lib/humanize-code'

/** Cifras reales de la plataforma; en error no se muestra nada y mientras carga, un esqueleto. */
export function LiveStats() {
  const home = useHome({})
  if (home.status === 'error') return null
  const stats = home.data?.stats
  const figures = stats
    ? [
        { label: stats.stores === 1 ? 'almacén verificado' : 'almacenes verificados', value: stats.stores },
        { label: stats.cities === 1 ? 'ciudad' : 'ciudades', value: stats.cities },
        { label: stats.products === 1 ? 'repuesto publicado' : 'repuestos publicados', value: stats.products },
      ]
    : undefined
  return (
    <dl className="grid grid-cols-3 border-t border-ap-line-on-dark lg:grid-cols-1">
      {figures
        ? figures.map((figure) => (
            <div key={figure.label} className="flex flex-col gap-1 border-b border-ap-line-on-dark py-4 pr-3 lg:py-5">
              <dd className="order-1 ap-price text-3xl tabular-nums text-ap-white sm:text-4xl lg:text-5xl">
                {formatNumber(figure.value)}
              </dd>
              <dt className="order-2 text-xs text-ap-on-dark-muted sm:text-sm">{figure.label}</dt>
            </div>
          ))
        : Array.from({ length: 3 }, (_, index) => (
            <div key={index} className="flex flex-col gap-2 border-b border-ap-line-on-dark py-5" aria-hidden>
              <Skeleton className="h-10 w-24 opacity-20" />
              <Skeleton className="h-3 w-32 opacity-20" />
            </div>
          ))}
    </dl>
  )
}

/** Categorías reales con producto publicado: prueba de lo que hay hoy. */
export function LiveCategories() {
  const home = useHome({})
  const categories = home.data?.categories?.filter((category) => category.productCount > 0).slice(0, 10)
  if (home.status === 'error' || (categories && categories.length === 0)) return null
  return (
    <section className="border-y border-ap-line bg-ap-white py-10 sm:py-12">
      <Container className="flex flex-col gap-5">
        <SectionHeader title="Lo que ya encuentras" action={{ label: 'Ver todas las categorías', to: '/categorias' }} className="mb-0 sm:mb-0" />
        <ul className="flex flex-wrap gap-2">
          {categories
            ? categories.map((category) => {
                const Icon = categoryIcon(category.code)
                return (
                  <li key={category.id}>
                    <Link
                      to={categoryPath(category.code.toLowerCase())}
                      className="group inline-flex min-h-11 items-center gap-2 rounded-md border border-ap-line-strong bg-ap-white px-3 text-sm text-ap-ink transition-colors hover:border-ap-graphite hover:bg-ap-paper"
                    >
                      <Icon className="size-4 text-ap-steel group-hover:text-ap-red" aria-hidden />
                      <span className="font-medium">{humanizeCode(category.code)}</span>
                      <span className="ap-ref text-ap-muted">{category.productCount}</span>
                    </Link>
                  </li>
                )
              })
            : Array.from({ length: 6 }, (_, index) => (
                <li key={index} aria-hidden>
                  <Skeleton className="h-11 w-36" />
                </li>
              ))}
        </ul>
      </Container>
    </section>
  )
}
