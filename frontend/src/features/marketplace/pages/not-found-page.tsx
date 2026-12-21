import { lazy, Suspense } from 'react'
import { Link } from 'react-router'
import { Container } from '@/components/common/page-header'
import { Button } from '@/components/ui/button'

// Diferido: la página de error de la raíz (`app/shared/route-error`) usa este contenido y no debe meter el buscador en
// la entrada inicial de todas las apps.
const SearchBox = lazy(() => import('../components/search/search-box').then((module) => ({ default: module.SearchBox })))

interface NotFoundContentProps {
  title?: string
  description?: string
}

/** Contenido 404 reutilizable (ruta inexistente, producto o categoría que no existe). */
export function NotFoundContent({
  title = 'No encontramos esta página',
  description = 'El enlace puede estar mal escrito o la página ya no existe. Busca el repuesto o el servicio que necesitas, o vuelve al inicio.',
}: NotFoundContentProps) {
  return (
    <Container className="flex flex-col items-start gap-5 py-14 sm:gap-6 sm:py-24">
      <title>{`${title} | Autopartco`}</title>
      <p className="ap-index">Error / 404</p>
      <h1 className="max-w-3xl text-page-title text-ap-ink">{title}</h1>
      <p className="max-w-prose text-ap-muted sm:text-lg">{description}</p>
      <Suspense fallback={<div className="h-12 w-full max-w-xl" aria-hidden />}>
        <SearchBox className="max-w-xl" />
      </Suspense>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" className="px-5" nativeButton={false} render={<Link to="/" />}>
          Ir al inicio
        </Button>
        <Button variant="ghost" className="px-5" nativeButton={false} render={<Link to="/categorias" />}>
          Ver categorías
        </Button>
      </div>
    </Container>
  )
}

export default function NotFoundPage() {
  return <NotFoundContent />
}
