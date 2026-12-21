import type {
  AssociationReport,
  CustomerReport,
  DemandForecastReport,
  Forecast,
  ProductReport,
  SalesReport,
  StockoutRiskReport,
  VisibilityReport,
} from '../analytics-types'
import type { AnalyticsService } from '../analytics-service'
import { authRequest } from '@/lib/auth-request'
import { storePath } from './portal-http'

function query(params: Record<string, string | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value)
  const text = search.toString()
  return text ? `?${text}` : ''
}

const base = (storeId: string, suffix: string) => storePath(storeId, `/analytics${suffix}`)

/** El cliente solo muestra lo que calcula el servidor: no recalcula totales ni segmentos. */
export function createHttpAnalyticsService(): AnalyticsService {
  return {
    report: (storeId, { from, to, granularity, branchId }) =>
      authRequest<SalesReport>(base(storeId, `/report${query({ from, to, granularity, branchId })}`)),
    customers: (storeId, segment) => authRequest<CustomerReport>(base(storeId, `/customers${query({ segment })}`)),
    products: (storeId, branchId) => authRequest<ProductReport>(base(storeId, `/products${query({ branchId })}`)),
    forecast: (storeId, branchId) => authRequest<Forecast>(base(storeId, `/forecast${query({ branchId })}`)),
    associations: (storeId) => authRequest<AssociationReport>(base(storeId, '/associations')),
    visibility: (storeId, { from, to }) => authRequest<VisibilityReport>(base(storeId, `/visibility${query({ from, to })}`)),
    demandForecast: (storeId, branchId) => authRequest<DemandForecastReport>(base(storeId, `/demand-forecast${query({ branchId })}`)),
    stockoutRisk: (storeId) => authRequest<StockoutRiskReport>(base(storeId, '/stockout-risk')),
  }
}
