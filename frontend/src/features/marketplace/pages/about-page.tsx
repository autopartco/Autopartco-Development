import { Link } from 'react-router'
import { GiftIcon, SearchIcon, StoreIcon } from 'lucide-react'
import { Container } from '@/components/common/page-header'
import { SectionHeader } from '@/components/common/section-header'
import { Reveal } from '@/components/common/reveal'
import { Button } from '@/components/ui/button'
import { useSellerCta } from '@/features/seller/hooks'
import { BUSINESS_BENEFITS, DRIVER_BENEFITS } from './about-parts/benefits'
import { LiveCategories, LiveStats } from './about-parts/about-live'
import { AudienceLink, IconMark } from './about-parts/about-ui'

export default function AboutPage() {
  const seller = useSellerCta()
  const sellerCta =
    seller.state === 'loading' || seller.state === 'learn' || seller.state === 'register'
      ? { to: '/vender', label: 'Registrar mi negocio' }
      : { to: seller.to, label: seller.label }

  return (
    <>
      <title>Somos Autopartco | Autopartco</title>
      <meta
        name="description"
        content="Autopartco reúne repuestos, talleres y almacenes de tu ciudad en un solo lugar. Compara, compra y agenda con confianza."
      />

      {/* 1. Presentación */}
      <section aria-labelledby="somos-titulo" className="ap-surface-dark">
        <Container className="grid gap-10 pt-10 pb-24 sm:pt-14 sm:pb-28 lg:grid-cols-[minmax(0,8fr)_minmax(0,4fr)] lg:gap-16 lg:pt-20 lg:pb-32">
          <div className="flex flex-col gap-6">
            <nav aria-label="Ruta" className="text-sm text-ap-on-dark-muted">
              <Link to="/" className="underline-offset-4 hover:text-ap-white hover:underline">
                Inicio
              </Link>
              <span aria-hidden> / </span>
              <span aria-current="page" className="text-ap-white">
                Somos
              </span>
            </nav>
            <h1
              id="somos-titulo"
              className="max-w-3xl text-[clamp(2.5rem,1.6rem+3.6vw,4.25rem)] leading-[1.02] font-bold tracking-[-0.03em] text-ap-white"
            >
              Todo lo que tu carro necesita,{' '}
              <span className="relative whitespace-nowrap">
                en un solo lugar
                <span aria-hidden className="absolute inset-x-0 -bottom-1 h-1.5 bg-ap-red sm:-bottom-2 sm:h-2" />
              </span>
              .
            </h1>
            <p className="max-w-2xl text-lg text-ap-on-dark-muted sm:text-xl">
              Conectamos a quienes cuidan su carro con los almacenes y talleres de Colombia.
            </p>
            <div className="mt-2 flex flex-wrap gap-3">
              <Button size="lg" nativeButton={false} render={<Link to="/buscar" />}>
                Buscar repuestos y servicios
              </Button>
            </div>
          </div>
          <div className="flex flex-col justify-end">
            <LiveStats />
          </div>
        </Container>
      </section>

      {/* 2. Accesos por público, montados sobre el borde de la presentación */}
      <Container className="-mt-14 sm:-mt-16">
        <div className="grid gap-px overflow-hidden rounded-lg border border-ap-line bg-ap-line shadow-[0_12px_32px_-16px_rgb(0_0_0/0.35)] md:grid-cols-2">
          <AudienceLink
            href="#somos-conductores"
            kicker="Para ti / 01"
            title="Busco repuestos o un taller"
            body="Conductores y mecánicos."
          />
          <AudienceLink
            href="#somos-empresas"
            kicker="Para tu negocio / 02"
            title="Tengo un almacén o un taller"
            body="Más clientes y una forma simple de vender."
          />
        </div>
      </Container>

      {/* 3. Propósito */}
      <section className="py-16 sm:py-24">
        <Container className="grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
          <SectionHeader title="Por qué existimos" className="mb-0 sm:mb-0" />
          <div className="flex flex-col gap-6">
            <p className="text-[clamp(1.375rem,1.05rem+1.3vw,2rem)] leading-snug font-semibold tracking-[-0.015em] text-ap-ink">
              Conseguir un repuesto no debería significar recorrer media ciudad, hacer diez llamadas o comprar sin saber
              si le sirve a tu carro. <span className="text-ap-red">Y un buen almacén no debería depender solo de quien pasa
              por la puerta.</span>
            </p>
            <p className="max-w-2xl text-lg text-ap-muted">
              Por eso creamos Autopartco: la oferta de cada ciudad completa, con precios comparables.
            </p>
          </div>
        </Container>
      </section>

      <LiveCategories />

      {/* 4. Conductores y mecánicos */}
      <section id="somos-conductores" className="scroll-mt-24 py-16 sm:py-24">
        <Container className="flex flex-col gap-10">
          <SectionHeader title="Menos vueltas. Mejores decisiones." className="mb-0 sm:mb-0" />
          <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
            {DRIVER_BENEFITS.map((benefit) => (
              <Reveal as="li" key={benefit.title} className="flex gap-4 border-t-2 border-ap-graphite py-6">
                <IconMark icon={benefit.icon} />
                <div className="flex flex-col gap-1.5">
                  <h3 className="text-base font-semibold text-ap-ink">{benefit.title}</h3>
                  <p className="text-sm text-ap-muted">{benefit.body}</p>
                </div>
              </Reveal>
            ))}
          </ul>
        </Container>
      </section>

      {/* 5. Almacenes y talleres */}
      <section id="somos-empresas" className="scroll-mt-24 border-t border-ap-line bg-ap-paper py-16 sm:py-24">
        <Container className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
          <div className="flex flex-col gap-5 lg:sticky lg:top-[calc(var(--header-h)+2rem)] lg:self-start">
            <SectionHeader title="Más clientes, más ventas" className="mb-0 sm:mb-0" />
            <div className="flex items-start gap-4 rounded-lg border border-ap-line border-l-4 border-l-ap-red bg-ap-white p-5">
              <IconMark icon={GiftIcon} tone="red" />
              <div className="flex flex-col gap-1">
                <p className="font-semibold text-ap-ink">Tu primer mes es gratis</p>
                <p className="text-sm text-ap-muted">Publica y elige plan después.</p>
              </div>
            </div>
            <div>
              <Button size="lg" nativeButton={false} render={<Link to={sellerCta.to} />}>
                {sellerCta.label}
              </Button>
            </div>
          </div>
          <ul className="grid gap-px overflow-hidden rounded-lg border border-ap-line bg-ap-line sm:grid-cols-2">
            {BUSINESS_BENEFITS.map((benefit, index) => (
              <Reveal
                as="li"
                key={benefit.title}
                className={`flex flex-col gap-4 bg-ap-white p-6 ${index === BUSINESS_BENEFITS.length - 1 ? 'sm:col-span-2' : ''}`}
              >
                <IconMark icon={benefit.icon} />
                <div className="flex flex-col gap-1.5">
                  <h3 className="text-base font-semibold text-ap-ink">{benefit.title}</h3>
                  <p className="text-sm text-ap-muted">{benefit.body}</p>
                </div>
              </Reveal>
            ))}
          </ul>
        </Container>
      </section>

      {/* 6. Invitación (pegada al pie) */}
      <section aria-labelledby="somos-invitacion" className="ap-surface-dark -mb-16 sm:-mb-20">
        <Container className="flex flex-col gap-12 py-16 sm:py-24">
          <div className="flex max-w-3xl flex-col gap-4">
            <h2
              id="somos-invitacion"
              className="text-[clamp(2rem,1.4rem+2.6vw,3.25rem)] leading-[1.05] font-bold tracking-[-0.025em] text-ap-white"
            >
              Bienvenido a <span className="text-ap-red-on-dark">autopartco.co</span>
            </h2>
            <p className="text-lg text-ap-on-dark-muted">Seas quien busca o quien vende, aquí hay un lugar para ti.</p>
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="flex flex-col items-start gap-4 rounded-lg border border-ap-line-on-dark p-6 sm:p-8">
              <IconMark icon={SearchIcon} tone="red" />
              <h3 className="text-block-title text-ap-white">Si buscas repuestos o servicios</h3>
              <p className="text-ap-on-dark-muted">Crea tu cuenta gratis, compra o agenda con confianza.</p>
              <div className="mt-auto flex flex-wrap gap-2 pt-2">
                <Button size="lg" nativeButton={false} render={<Link to="/registro/cliente" />}>
                  Crear mi cuenta gratis
                </Button>
              </div>
            </div>
            <div className="flex flex-col items-start gap-4 rounded-lg border border-ap-line-on-dark p-6 sm:p-8">
              <IconMark icon={StoreIcon} tone="red" />
              <h3 className="text-block-title text-ap-white">Si tienes un almacén o un taller</h3>
              <p className="text-ap-on-dark-muted">Registra tu negocio y publica tus productos y servicios.</p>
              <div className="mt-auto flex flex-wrap gap-2 pt-2">
                <Button size="lg" nativeButton={false} render={<Link to={sellerCta.to} />}>
                  {sellerCta.label}
                </Button>
              </div>
            </div>
          </div>
        </Container>
      </section>
    </>
  )
}
