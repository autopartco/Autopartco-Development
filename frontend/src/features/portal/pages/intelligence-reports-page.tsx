import { useSearchParams } from 'react-router'
import { DownloadIcon } from 'lucide-react'
import { INPUT_CLASS } from '@/components/common/form-fields'
import { SelectField } from '@/components/common/form-controls'
import { Button } from '@/components/ui/button'
import type { Granularity } from '../api/analytics-types'
import { getAnalyticsService } from '../api/analytics-service'
import { AnalyticsBoundary, BranchSelect, IntelligencePage } from '../components/intelligence-shell'
import { branchParamValue, useStoreQuery, useReportBranchParam } from '../hooks'
import { GRANULARITY_OPTIONS, MAX_RANGE_DAYS, RANGE_PRESETS, csvBlob, fromYmd, isGranularity, isRangePreset, rangeLength, resolveRange, type RangePreset } from '../lib/analytics'
import { saveFile } from '../lib/inventory'
import { ReportSkeleton, ReportView } from './intelligence-reports/report-view'
import { defaultGranularity, reportCsv } from './intelligence-reports/report-format'

/** `/portal/:storeId/inteligencia`: reporte de ventas por rango, granularidad y sucursal. */
export default function IntelligenceReportsPage() {
  const [params, setParams] = useSearchParams()
  const preset: RangePreset = isRangePreset(params.get('rango')) ? (params.get('rango') as RangePreset) : '30'
  const customFrom = params.get('desde') ?? ''
  const customTo = params.get('hasta') ?? ''
  const branchId = useReportBranchParam()

  const range = resolveRange(preset, { from: customFrom || undefined, to: customTo || undefined })
  const days = rangeLength(range.from, range.to)
  const rangeError =
    preset !== 'personalizado'
      ? undefined
      : !fromYmd(customFrom) || !fromYmd(customTo)
        ? 'Elige la fecha inicial y la final.'
        : days < 1
          ? 'La fecha final debe ser igual o posterior a la inicial.'
          : days > MAX_RANGE_DAYS
            ? `El rango puede abarcar máximo ${MAX_RANGE_DAYS} días.`
            : undefined
  const granularity: Granularity = isGranularity(params.get('granularidad')) ? (params.get('granularidad') as Granularity) : defaultGranularity(days)

  // Con un rango inválido no se consulta nada útil: se pide el periodo por defecto y no se muestra.
  const query = rangeError ? { ...resolveRange('30', {}), granularity: 'DAY' as Granularity, branchId: undefined } : { ...range, granularity, branchId: branchId || undefined }
  const result = useStoreQuery(`analytics:report:${query.from}:${query.to}:${query.granularity}:${query.branchId ?? ''}`, async (id) =>
    (await getAnalyticsService()).report(id, query),
  )

  function setMany(values: Record<string, string>) {
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        for (const [name, value] of Object.entries(values)) {
          if (value) next.set(name, value)
          else next.delete(name)
        }
        return next
      },
      { replace: true },
    )
  }
  const set = (name: string, value: string) => setMany({ [name]: value })

  function exportCsv() {
    if (!result.data) return
    saveFile(csvBlob(reportCsv(result.data)), `reporte-ventas-${result.data.from}-a-${result.data.to}.csv`)
  }

  return (
    <IntelligencePage
      title="Reportes"
      actions={
        <Button variant="outline" className="h-11 px-4" disabled={!result.data || result.status !== 'success' || Boolean(rangeError)} onClick={exportCsv}>
          <DownloadIcon aria-hidden />
          Exportar CSV
        </Button>
      }
    >
      <form role="search" aria-label="Filtros del reporte" className="mb-6 flex flex-col flex-wrap gap-3 sm:flex-row sm:items-end" onSubmit={(event) => event.preventDefault()}>
        <SelectField
          id="rep-rango"
          label="Periodo"
          value={preset}
          onChange={(event) =>
            setMany(
              event.target.value === 'personalizado'
                ? { rango: 'personalizado', desde: range.from, hasta: range.to }
                : { rango: event.target.value === '30' ? '' : event.target.value, desde: '', hasta: '' },
            )
          }
          options={RANGE_PRESETS}
          containerClassName="w-full sm:w-48"
        />
        {preset === 'personalizado' ? (
          <>
            <div className="flex w-full flex-col gap-1.5 sm:w-44">
              <label htmlFor="rep-desde" className="text-sm font-semibold text-ap-ink">
                Desde
              </label>
              <input id="rep-desde" type="date" value={customFrom} max={customTo || undefined} onChange={(event) => set('desde', event.target.value)} className={INPUT_CLASS} aria-invalid={rangeError ? true : undefined} aria-describedby={rangeError ? 'rep-rango-error' : undefined} />
            </div>
            <div className="flex w-full flex-col gap-1.5 sm:w-44">
              <label htmlFor="rep-hasta" className="text-sm font-semibold text-ap-ink">
                Hasta
              </label>
              <input id="rep-hasta" type="date" value={customTo} min={customFrom || undefined} onChange={(event) => set('hasta', event.target.value)} className={INPUT_CLASS} aria-invalid={rangeError ? true : undefined} aria-describedby={rangeError ? 'rep-rango-error' : undefined} />
            </div>
          </>
        ) : null}
        <SelectField
          id="rep-granularidad"
          label="Agrupar"
          value={granularity}
          onChange={(event) => set('granularidad', event.target.value)}
          options={GRANULARITY_OPTIONS}
          containerClassName="w-full sm:w-40"
        />
        <BranchSelect value={branchId} onChange={(value) => set('sucursal', branchParamValue(value))} />
      </form>
      {rangeError ? (
        <p id="rep-rango-error" role="alert" className="rounded-md border border-ap-danger/30 bg-ap-danger-soft p-4 text-sm font-medium text-ap-danger">
          {rangeError}
        </p>
      ) : (
        <AnalyticsBoundary result={result} what="el reporte de ventas" keepPrevious skeleton={<ReportSkeleton />}>
          {(report) => <ReportView report={report} />}
        </AnalyticsBoundary>
      )}
    </IntelligencePage>
  )
}
