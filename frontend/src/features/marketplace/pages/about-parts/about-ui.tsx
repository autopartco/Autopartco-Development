import { ArrowRightIcon, type LucideIcon } from 'lucide-react'

export function AudienceLink({ href, kicker, title, body }: { href: string; kicker: string; title: string; body: string }) {
  return (
    <a
      href={href}
      className="group flex items-start justify-between gap-4 bg-ap-white p-5 transition-colors hover:bg-ap-paper sm:p-7"
    >
      <span className="flex flex-col gap-1.5">
        <span className="ap-index">{kicker}</span>
        <span className="text-block-title text-ap-ink group-hover:text-ap-red">{title}</span>
        <span className="text-sm text-ap-muted">{body}</span>
      </span>
      <span className="mt-1 grid size-10 shrink-0 place-items-center rounded-md border border-ap-line-strong text-ap-graphite transition-colors group-hover:border-ap-red group-hover:bg-ap-red group-hover:text-ap-white">
        <ArrowRightIcon className="ap-nudge size-5" aria-hidden />
      </span>
    </a>
  )
}

export function IconMark({ icon: Icon, tone = 'light' }: { icon: LucideIcon; tone?: 'light' | 'red' }) {
  return (
    <span
      className={
        tone === 'red'
          ? 'grid size-11 shrink-0 place-items-center rounded-md bg-ap-red text-ap-white'
          : 'grid size-11 shrink-0 place-items-center rounded-md border border-ap-line-strong bg-ap-white text-ap-red'
      }
      aria-hidden
    >
      <Icon className="size-5" />
    </span>
  )
}
