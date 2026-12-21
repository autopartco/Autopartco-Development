import { PackageIcon } from 'lucide-react'
import { SmartImage } from '@/components/common/smart-image'
import type { ProductRow } from '../../api/types'

export function Thumb({ row }: { row: ProductRow }) {
  const url = row.images.find((image) => image.isMain)?.url ?? row.images[0]?.url
  return url ? (
    <SmartImage src={url} alt="" width={44} height={44} frameClassName="size-11 shrink-0 rounded-md" />
  ) : (
    <div aria-hidden className="grid size-11 shrink-0 place-items-center rounded-md bg-ap-paper text-ap-steel">
      <PackageIcon className="size-5" />
    </div>
  )
}
