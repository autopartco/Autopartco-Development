import { useEffect, useState } from 'react'
import { CheckIcon, CopyIcon } from 'lucide-react'
import { SmartImage } from '@/components/common/smart-image'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { Product } from '../../api/types'

/** Galería: imagen grande con `contain` sobre fondo papel y miniaturas seleccionables. */
export function Gallery({ product }: { product: Product }) {
  const [index, setIndex] = useState(0)
  const images = product.images
  const current = images[index] ?? images[0]
  return (
    <div className="flex flex-col gap-3">
      <SmartImage
        key={current?.url ?? 'sin-imagen'}
        src={current?.url}
        alt={images.length > 0 ? `${product.name}, imagen ${index + 1} de ${images.length}` : product.name}
        width={800}
        height={600}
        loading="eager"
        fetchPriority="high"
        // Con una sola foto el marco es cuadrado y acotado: sin miniaturas ni hueco sobrante.
        frameClassName={cn('w-full rounded-xl border border-ap-line', images.length > 1 ? 'aspect-[4/3]' : 'mx-auto aspect-square max-h-[32rem]')}
        className="p-4"
      />
      {product.photoCredit ? <p className="text-xs text-ap-muted">Foto: {product.photoCredit}</p> : null}
      {images.length > 1 ? (
        // Rejilla de ancho fijo: las miniaturas se encogen con la pantalla en vez de desbordarla.
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-5" aria-label="Imágenes del repuesto">
          {images.map((image, imageIndex) => (
            <li key={`${image.url}-${imageIndex}`}>
              <button
                type="button"
                onClick={() => setIndex(imageIndex)}
                aria-label={`Ver imagen ${imageIndex + 1} de ${images.length}`}
                aria-pressed={imageIndex === index}
                className={cn(
                  'block w-full overflow-hidden rounded-md border-2 transition-colors',
                  imageIndex === index ? 'border-ap-red' : 'border-ap-line hover:border-ap-line-strong',
                )}
              >
                <SmartImage src={image.thumbUrl} alt="" width={96} height={72} frameClassName="aspect-[4/3] w-full" className="p-1" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}

export function CopyReference({ value }: { value: string }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (!copied) return
    const timer = window.setTimeout(() => setCopied(false), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])
  if (!('clipboard' in navigator)) return null
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-9 pointer-coarse:h-11"
      onClick={() => navigator.clipboard.writeText(value).then(() => setCopied(true), () => setCopied(false))}
    >
      {copied ? <CheckIcon aria-hidden /> : <CopyIcon aria-hidden />}
      <span aria-live="polite">{copied ? 'Copiada' : 'Copiar'}</span>
      <span className="sr-only"> referencia</span>
    </Button>
  )
}
