import type { ReactNode } from 'react'
import { SHELL } from './helpers'

export function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={SHELL}>
      <title>Configura tu almacén | Autopartco</title>
      <p className="ap-index mb-2">Almacén / Configuración</p>
      <h1 className="text-page-title text-ap-ink">{title}</h1>
      {children}
    </div>
  )
}
