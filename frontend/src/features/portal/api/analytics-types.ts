import type { components } from '@/lib/api-schema'

type Schemas = components['schemas']

/**
 * Inteligencia comercial (fase 1). Contratos de `/stores/{id}/analytics/*` (permiso `ANALYTICS_READ` y
 * capability `ADVANCED_REPORTS`) y de `/admin/analytics/*`. Las fechas `YYYY-MM-DD` son de Colombia.
 */

export type Granularity = 'DAY' | 'WEEK' | 'MONTH'

/** `cancellationRate` es una fracción 0..1 (0,06 = 6 %). */
export type ReportTotals = Schemas['SalesReportTotals']

/** `periodStart` (`YYYY-MM-DD`): primer día del día, semana o mes. */
export type SeriesPoint = Schemas['SalesReportSeriesPoint']

export type BranchBreakdown = Schemas['SalesReportBranchSales']

export type CategoryBreakdown = Schemas['SalesReportCategorySales']

export type TopProduct = Schemas['SalesReportProductSales']

/** `GET /stores/{id}/analytics/report`. Error 400 `INVALID_RANGE` (rango invertido o de más de 366 días). */
export type SalesReport = Schemas['SalesReport']

export interface ReportQuery {
  from: string
  to: string
  granularity: Granularity
  branchId?: string
}

// ------------------------------------------------------------------ clientes

export type CustomerSegmentCode = 'NEW' | 'FREQUENT' | 'AT_RISK' | 'DORMANT' | 'OCCASIONAL'

export type SegmentSummary = Schemas['CustomerReportSegmentSummary']

export type StoreCustomer = Schemas['CustomerReportCustomer']

/** `GET /stores/{id}/analytics/customers?segment=`. */
export type CustomerReport = Schemas['CustomerReport']

// ----------------------------------------------------------------- productos

export type AbcClass = 'A' | 'B' | 'C'
export type XyzClass = 'X' | 'Y' | 'Z'
export type ProductAction = 'PROTECT_STOCK' | 'NO_MOVEMENT' | 'LIQUIDATE' | 'REVIEW_PRICE' | 'MAINTAIN'

/** `ProductReportProduct` (el contrato tipa las clases ABC/XYZ como texto; el frontend las acota). */
export type ProductInsight = Omit<Schemas['ProductReportProduct'], 'abcClass' | 'xyzClass'> & {
  abcClass: AbcClass
  xyzClass: XyzClass | null
}

/** `GET /stores/{id}/analytics/products?branchId=`. */
export type ProductReport = Omit<Schemas['ProductReport'], 'products'> & { products: ProductInsight[] }

// ----------------------------------------------------------------- proyección

export type ForecastWeek = Schemas['SalesForecastWeekPoint']

export type ForecastProduct = Schemas['SalesForecastProductForecast']

/** `SalesForecast` (el contrato tipa `status` como texto; el frontend lo acota). */
export type Forecast = Omit<Schemas['SalesForecast'], 'status'> & { status: 'OK' | 'INSUFFICIENT_HISTORY' }

// ------------------------------------------------------------- se compran juntos

export type AssociationSource = 'ORDERS' | 'COMPATIBILITY' | 'CATEGORY'

export type AssociationProduct = Schemas['ProductAssociationsProductRef']

/** `support`, `confidence` son fracciones 0..1; `lift` es un múltiplo (2,4 = 2,4 veces más probable que al azar). */
export type AssociationPair = Schemas['ProductAssociationsPairView']

export type SuggestedCombo = Schemas['ProductAssociationsSuggestedCombo']

/**
 * `GET /stores/{id}/analytics/associations`. Se calcula cada noche: `computedAt` y `source` llegan `null` mientras
 * no haya un cálculo. `source` indica en qué se basan los pares (pedidos reales, compatibilidad o categoría).
 */
export type AssociationReport = Omit<Schemas['ProductAssociationsStoreReport'], 'source'> & {
  source: AssociationSource | null
}

/** Origen estimado de la visita (`core/analytics/TrafficSource`). */
export type TrafficSource = Schemas['VisibilityReportSourceRow']['source']

/**
 * `GET /stores/{id}/analytics/visibility?from&to` (todos los planes, `ANALYTICS_READ`). «Visitantes» son visitantes
 * diarios: la misma persona cuenta una vez por día. `bySource`: visitas (perfil + publicaciones) y compartidos por
 * origen, de más a menos visitas. `topProducts`: hasta 20 publicaciones con más visitas. `daily`: un día por fila,
 * con ceros. `topServices`: hasta 20 servicios con vistas, clics o citas. `bookings`: citas solicitadas y su
 * resultado; `confirmed` incluye las atendidas y las de no asistencia.
 */
export type VisibilityReport = Schemas['VisibilityReport']

export type ServiceVisibilityRow = Schemas['VisibilityReportServiceRow']

/**
 * `GET /stores/{id}/analytics/demand-forecast?branchId=`. Modelo LightGBM (regresión Poisson) que se puntúa cada
 * noche: unidades esperadas por sucursal y categoría en los próximos `horizonDays` días, con rango probable del
 * 80 % (`low`–`high`). Sin lote calculado, `modelVersion` y `generatedAt` llegan `null` y `items` vacío.
 */
export type DemandForecastReport = Omit<Schemas['MlPredictionsDemandForecast'], 'items'> & {
  items: DemandForecastItem[]
}

/** `method` `RECENT_RATE`: la categoría vende más de lo que el modelo vio al entrenarse; se estima con el ritmo reciente. */
export type DemandForecastItem = Omit<Schemas['MlPredictionsDemandItem'], 'method'> & {
  method: 'MODEL' | 'RECENT_RATE'
}

export type StockoutLevel = 'HIGH' | 'MEDIUM' | 'LOW'

/**
 * `GET /stores/{id}/analytics/stockout-risk`. Modelo Random Forest calibrado que se puntúa cada noche: inventarios
 * con probabilidad de llegar a 0 en los próximos `horizonDays` días (solo ≥ `minProbability`; máx. 100, de mayor a
 * menor). `baseRate` es la probabilidad media de agotarse en ese horizonte, como referencia.
 */
export type StockoutRiskReport = Omit<Schemas['MlPredictionsStockoutRisk'], 'items'> & {
  items: StockoutRiskItem[]
}

/** `probability` es una fracción 0..1; `coverDays`: días que cubre el stock al ritmo de los últimos 91 días (9999 = sin ventas). */
export type StockoutRiskItem = Omit<Schemas['MlPredictionsStockoutItem'], 'level'> & { level: StockoutLevel }
