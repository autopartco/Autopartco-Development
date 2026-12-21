import { FormSection } from '@/components/common/form-section'
import type { DraftForm } from '@/lib/use-draft-form'
import { ProductGalleryEditor } from '../../../components/product-gallery-editor'
import { fieldId, type Values } from '../model'

interface ImagesStepProps {
  values: Values
  draft: DraftForm<Values>
  busy: boolean
}

export function ImagesStep({ values, draft, busy }: ImagesStepProps) {
  return (
    <FormSection
      id="paso-imagenes"
      title="Imágenes"
      description="La principal es la que ven primero los compradores. Nada se sube hasta que guardes el producto."
      disabled={busy}
    >
      <ProductGalleryEditor
        id={fieldId('gallery')}
        items={values.gallery}
        mainKey={values.mainKey}
        onChange={(items, mainKey) => draft.patch({ gallery: items, mainKey })}
        productName={values.name}
        error={draft.errorFor('gallery')}
        disabled={busy}
      />
    </FormSection>
  )
}
