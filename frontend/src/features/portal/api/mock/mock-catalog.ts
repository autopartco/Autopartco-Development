import type { Plan, ProductOptions, VehicleRule } from '../types'

// ------------------------------------------------------------------ planes

export const MOCK_PLANS: Plan[] = [
  {
    id: '11111111-0000-4000-8000-000000000001',
    code: 'TRY',
    name: 'Prueba gratuita',
    description: 'Un mes gratis para conocer la plataforma con tu catálogo real.',
    monthlyPriceCop: 0,
    currency: 'COP',
    features: ['1 sede', 'Hasta 50 productos', '1 usuario', 'Importación y exportación CSV de inventario', 'Alertas de stock bajo'],
    recommended: false,
    enabled: true,
    maxBranches: 1,
    maxProducts: 50,
    maxUsers: 1,
    capabilities: ['BASIC_ANALYTICS'],
  },
  {
    id: '11111111-0000-4000-8000-000000000006',
    code: 'ENTERPRISE',
    name: 'Empresarial',
    description: 'Sedes, productos y usuarios ilimitados para hacer crecer tu almacén.',
    monthlyPriceCop: 299900,
    currency: 'COP',
    features: ['Sedes ilimitadas', 'Productos ilimitados', 'Usuarios ilimitados', 'Transferencias entre sucursales', 'Promociones', 'Roles personalizados'],
    recommended: true,
    enabled: true,
    maxBranches: null,
    maxProducts: null,
    maxUsers: null,
    capabilities: [
      'BASIC_ANALYTICS',
      'CSV_IMPORT',
      'STOCK_ALERTS',
      'PROMOTIONS',
      'CUSTOM_ROLES',
      'ERP_IMPORT',
      'ADVANCED_REPORTS',
      'WHATSAPP_NOTIFICATIONS',
      'ERP_SYNC',
      'E_INVOICING',
      'PRICE_LISTS',
      'PURCHASING',
    ],
  },
]

export const TRY_PLAN = MOCK_PLANS[0] as Plan

// ----------------------------------------------------------- opciones de catálogo

export const MOCK_OPTIONS: ProductOptions = {
  manufacturers: [
    { id: 'man-bosch', name: 'Bosch' },
    { id: 'man-brembo', name: 'Brembo' },
    { id: 'man-gates', name: 'Gates' },
    { id: 'man-monroe', name: 'Monroe' },
    { id: 'man-ngk', name: 'NGK' },
    { id: 'man-mann', name: 'Mann-Filter' },
    { id: 'man-sachs', name: 'Sachs' },
    { id: 'man-incolbestos', name: 'Incolbestos' },
  ],
  categories: [
    { id: 'cat-frenos', code: 'FRENOS' },
    { id: 'cat-suspension', code: 'SUSPENSION_Y_DIRECCION' },
    { id: 'cat-motor', code: 'MOTOR_Y_DISTRIBUCION' },
    { id: 'cat-filtros', code: 'FILTROS_Y_LUBRICACION' },
    { id: 'cat-electrico', code: 'ELECTRICO_Y_ENCENDIDO' },
    { id: 'cat-embrague', code: 'EMBRAGUE_Y_TRANSMISION' },
  ],
}

/** Catálogo pequeño y coherente de vehículos (marca > modelo > versión) para el selector de reglas. */
export interface MockVehicleMake {
  id: string
  name: string
  models: { id: string; name: string; versions: { id: string; label: string }[] }[]
}

function mockModel(id: string, name: string, versions: string[]) {
  return { id, name, versions: versions.map((label, index) => ({ id: `vr-${id.slice(3)}-${index + 1}`, label })) }
}

export const MOCK_VEHICLES: MockVehicleMake[] = [
  { id: 'mk-chevrolet', name: 'Chevrolet', models: [mockModel('md-spark', 'Spark GT', ['1.2']), mockModel('md-sail', 'Sail', ['1.4'])] },
  {
    id: 'mk-renault',
    name: 'Renault',
    models: [mockModel('md-logan', 'Logan', ['1.6 8V', '1.6 16V']), mockModel('md-sandero', 'Sandero', ['1.6']), mockModel('md-duster', 'Duster', ['1.6 4x2', '2.0 4x4'])],
  },
  { id: 'mk-mazda', name: 'Mazda', models: [mockModel('md-mazda2', 'Mazda 2', ['1.5']), mockModel('md-mazda3', 'Mazda 3', ['2.0'])] },
  { id: 'mk-kia', name: 'Kia', models: [mockModel('md-picanto', 'Picanto', ['Ion 1.0']), mockModel('md-rio', 'Rio', ['1.4'])] },
  { id: 'mk-toyota', name: 'Toyota', models: [mockModel('md-hilux', 'Hilux', ['2.5 diésel', '2.8 diésel'])] },
  { id: 'mk-nissan', name: 'Nissan', models: [mockModel('md-march', 'March', ['1.6'])] },
  { id: 'mk-suzuki', name: 'Suzuki', models: [mockModel('md-swift', 'Swift', ['1.2'])] },
]

/** Regla con nombres a partir de un id de marca (`mk-`), modelo (`md-`) o versión (`vr-`) del catálogo simulado. */
export function mockRuleFor(id: string): VehicleRule {
  for (const make of MOCK_VEHICLES) {
    const base = { makeId: make.id, makeName: make.name, modelId: null, modelName: null, versionId: null, versionLabel: null }
    if (make.id === id) return base
    for (const model of make.models) {
      if (model.id === id) return { ...base, modelId: model.id, modelName: model.name }
      const version = model.versions.find((candidate) => candidate.id === id)
      if (version) return { ...base, modelId: model.id, modelName: model.name, versionId: version.id, versionLabel: version.label }
    }
  }
  throw new Error(`Vehículo simulado desconocido: ${id}`)
}
