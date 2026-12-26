import type { ReactNode } from 'react'

export function Row({ label, value, strong, spaced }: { label: string; value: ReactNode; strong?: boolean; spaced?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 ${spaced ? 'py-2.5' : ''} ${strong ? 'font-semibold text-ap-ink' : ''}`}>
      <dt className={strong ? '' : 'shrink-0 text-ap-muted'}>{label}</dt>
      <dd className={`ap-num min-w-0 text-ap-ink ${strong ? 'ap-price' : ''}`}>{value}</dd>
    </div>
  )
}
