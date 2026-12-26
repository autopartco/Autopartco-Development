import type { RefObject } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import type { Similar } from './manufacturer-combobox-model'
import type { Opt } from './manufacturer-combobox-model'

export function OptionLabel({ item }: { item: Opt }) {
  return (
    <>
      <span className="min-w-0 flex-1 truncate">{item.text}</span>
      {item.isNew ? (
        <Badge variant="warning">Nuevo · pendiente de revisión</Badge>
      ) : item.approved ? null : (
        <Badge variant="neutral">Pendiente de revisión</Badge>
      )}
    </>
  )
}

interface SimilarPanelProps {
  similar: Similar
  titleId: string
  panelRef: RefObject<HTMLDivElement | null>
  onSuggestion: (suggestion: { id: string; name: string }) => void
  onCreateNew: () => void
}

/** «¿Quisiste decir…?»: nombres parecidos antes de crear un fabricante nuevo. */
export function SimilarPanel({ similar, titleId, panelRef, onSuggestion, onCreateNew }: SimilarPanelProps) {
  return (
    <div ref={panelRef} tabIndex={-1} role="group" aria-labelledby={titleId} className="flex flex-col gap-2 rounded-md border border-ap-warning/40 bg-ap-warning-soft p-4 outline-none">
      <p id={titleId} className="text-sm font-semibold text-ap-ink">
        ¿Quisiste decir…?
      </p>
      <p className="text-sm text-ap-muted">Ya existen fabricantes con un nombre parecido a “{similar.name}”. Elige uno para no duplicarlo.</p>
      <div className="flex flex-wrap gap-2">
        {similar.suggestions.map((suggestion) => (
          <Button key={suggestion.id} type="button" variant="outline" className="h-11 px-4" onClick={() => onSuggestion(suggestion)}>
            {suggestion.name}
          </Button>
        ))}
        <Button type="button" variant="ghost" className="h-11 px-4" onClick={onCreateNew}>
          No, crear “{similar.name}”
        </Button>
      </div>
    </div>
  )
}
