import { StarIcon } from 'lucide-react'

export function UserDot() {
  return <span aria-hidden className="inline-block size-3 shrink-0 rounded-full bg-ap-red ring-4 ring-ap-red/20" />
}

export function RecommendedDot() {
  return (
    <span aria-hidden className="inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-ap-ink">
      <StarIcon className="size-2.5 fill-white text-white" />
    </span>
  )
}
