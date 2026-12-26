import { useSearchParams } from 'react-router'
import { cn } from '@/lib/utils'
import { TabIndicator } from '@/components/common/tab-indicator'
import { StatusBadge } from '@/components/common/status-badge'
import { AdminPage } from '../components/admin-kit'
import { useAdminManufacturers } from '../hooks'
import { CategoriesTab } from './catalog/categories-tab'
import { ManufacturersTab } from './catalog/manufacturers-tab'

type Tab = 'categorias' | 'fabricantes'

/** `/admin/catalogo?vista=fabricantes`: datos maestros del catálogo. La pestaña vive en la URL. */
export default function AdminCatalogPage() {
  const [params, setParams] = useSearchParams()
  const tab: Tab = params.get('vista') === 'fabricantes' ? 'fabricantes' : 'categorias'
  const pending = useAdminManufacturers().data?.filter((item) => !item.approved).length ?? 0
  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: 'categorias', label: 'Categorías' },
    { id: 'fabricantes', label: 'Fabricantes', badge: pending },
  ]

  return (
    <AdminPage title="Catálogo" help="Categorías y fabricantes oficiales que usan todos los almacenes al publicar.">
      <div role="tablist" aria-label="Datos del catálogo" className="relative -mt-2 mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-ap-line">
        <TabIndicator group="admin-catalog" />
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            id={`tab-${item.id}`}
            aria-selected={tab === item.id}
            aria-controls={`panel-${item.id}`}
            onClick={() => setParams(item.id === 'categorias' ? {} : { vista: item.id }, { replace: true })}
            className={cn(
              '-mb-px inline-flex min-h-11 items-center gap-2 border-b-2 px-3 text-sm font-semibold whitespace-nowrap ap-transition-colors',
              tab === item.id ? 'border-transparent text-ap-ink' : 'border-transparent text-ap-muted hover:border-ap-line-strong hover:text-ap-ink',
            )}
          >
            {item.label}
            {item.badge ? (
              <StatusBadge tone="warning" className="tabular-nums">
                <span className="sr-only">, por aprobar: </span>
                {item.badge}
              </StatusBadge>
            ) : null}
          </button>
        ))}
      </div>
      <div key={tab} role="tabpanel" className="ap-fade-in" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'categorias' ? <CategoriesTab /> : <ManufacturersTab />}
      </div>
    </AdminPage>
  )
}
