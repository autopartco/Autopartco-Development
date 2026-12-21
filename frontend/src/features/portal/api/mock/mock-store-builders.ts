import { MOCK_PLANS, TRY_PLAN } from './mock-catalog'
import {
  ALL_PERMISSIONS,
  BRANCH_A,
  BRANCH_B,
  SEEDS_A,
  SEEDS_B,
  STORE_A,
  STORE_B,
  STORE_C,
  branch,
  order,
  product,
  shipment,
  type MockStore,
} from './mock-store-seeds'
import { isoFromNow } from './mock-time'

export function buildStoreA(): MockStore {
  const branchA = branch(BRANCH_A, STORE_A, 'Sede Calle 30', '3015550142', 'Calle 30 # 24-18', 'Bogotá', 'Cundinamarca')
  const products = SEEDS_A.map((seed, index) => product(STORE_A, BRANCH_A, branchA.name, index + 1, seed))
  const orders = [
    order(1, branchA, products, [[0, 2]], 'PENDING', 0, 'Camila Rodríguez Pardo', 'Bogotá', 'Cundinamarca', 'Carrera 15 # 85-32, apto 402', { paymentStatus: 'PENDING' }),
    order(2, branchA, products, [[5, 3], [6, 1]], 'PENDING', 1, 'Andrés Felipe Gómez', 'Soacha', 'Cundinamarca', 'Calle 13 # 7-45'),
    order(3, branchA, products, [[3, 1]], 'CONFIRMED', 2, 'Taller Mecánico El Pilar', 'Bogotá', 'Cundinamarca', 'Avenida Boyacá # 56-12'),
    order(4, branchA, products, [[1, 2], [0, 2]], 'PREPARING', 3, 'Luisa Fernanda Castaño', 'Chía', 'Cundinamarca', 'Vereda Fonquetá, km 2'),
    order(5, branchA, products, [[7, 1]], 'SHIPPED', 5, 'Jhon Alexander Mejía', 'Medellín', 'Antioquia', 'Carrera 70 # 44-10', { shipment: shipment('DISPATCHED', 'Servientrega', 'SV88421907') }),
    order(6, branchA, products, [[2, 2]], 'DELIVERED', 9, 'Marcela Ortiz Vargas', 'Cali', 'Valle del Cauca', 'Calle 5 # 38-70', { shipment: shipment('DELIVERED', 'Coordinadora', 'CD55120038') }),
    order(7, branchA, products, [[9, 4]], 'CANCELLED', 12, 'Sebastián Ramírez', 'Bogotá', 'Cundinamarca', 'Transversal 93 # 53-32', { paymentStatus: 'DECLINED' }),
  ]
  return {
    summary: {
      storeId: STORE_A,
      businessName: 'Repuestos La 30',
      logoUrl: null,
      applicationStatus: 'ACTIVE',
      isOwner: true,
      roleNames: ['Propietario'],
      storeWide: true,
    },
    permissions: ALL_PERMISSIONS,
    profile: {
      id: STORE_A,
      businessName: 'Repuestos La 30',
      nit: '900123456-7',
      businessEmail: 'ventas@repuestoslala30.co',
      state: 'ACTIVE',
      description: 'Repuestos para carros asiáticos y europeos con más de 15 años en la Calle 30.',
      logoUrl: null,
      bannerUrl: null,
      businessType: 'PARTS',
      publicProfile: { email: null, facebook: null, instagram: null, phone: null, tiktok: null, website: null, whatsapp: null, x: null, youtube: null },
    },
    plan: TRY_PLAN,
    selectedPlan: null,
    trialStartsAt: isoFromNow(-18),
    trialEndsAt: isoFromNow(12),
    paidThrough: null,
    payments: [],
    products,
    orders,
    branches: [branchA],
    members: [
      { id: 'm-1', name: 'Marta', surname: 'Quintero', email: 'marta@repuestoslala30.co', status: 'ACTIVE', roleNames: ['Propietario'], permissionCodes: ALL_PERMISSIONS, roleCode: 'OWNER', owner: true, branchIds: [], storeWide: true },
      { id: 'm-2', name: 'Julián', surname: 'Ortiz', email: 'julian@repuestoslala30.co', status: 'ACTIVE', roleNames: ['Ventas y pedidos'], permissionCodes: ['BRANCH_READ', 'ORDER_READ', 'ORDER_UPDATE', 'PRODUCT_READ', 'PROMOTION_READ', 'SHIPMENT_UPDATE', 'STORE_READ'], roleCode: 'SALES', owner: false, branchIds: [], storeWide: true },
      { id: 'm-3', name: 'Sandra', surname: 'Bedoya', email: 'sandra@repuestoslala30.co', status: 'INACTIVE', roleNames: ['Inventario y productos'], permissionCodes: ['BRANCH_READ', 'INVENTORY_ADJUST', 'PRODUCT_READ', 'PRODUCT_UPDATE', 'STORE_READ'], roleCode: 'INVENTORY', owner: false, branchIds: [], storeWide: true },
    ],
    invitations: [],
  }
}

export function buildStoreB(): MockStore {
  const branchRow = branch(BRANCH_B, STORE_B, 'Sede Norte', '6045550177', 'Carrera 43A # 34-95', 'Medellín', 'Antioquia')
  const products = SEEDS_B.map((seed, index) => product(STORE_B, BRANCH_B, branchRow.name, index + 1, seed))
  return {
    summary: {
      storeId: STORE_B,
      businessName: 'Frenos y Suspensión del Norte',
      logoUrl: null,
      applicationStatus: 'ACTIVE',
      isOwner: false,
      roleNames: ['Administrador'],
      storeWide: true,
    },
    permissions: ['STORE_READ', 'BRANCH_READ', 'PRODUCT_READ', 'PRODUCT_CREATE', 'PRODUCT_UPDATE', 'PRODUCT_PUBLISH', 'INVENTORY_ADJUST', 'ORDER_READ', 'ORDER_UPDATE', 'COLLABORATOR_READ'],
    profile: {
      id: STORE_B,
      businessName: 'Frenos y Suspensión del Norte',
      nit: '901456789-1',
      businessEmail: 'contacto@frenosnorte.co',
      state: 'ACTIVE',
      description: null,
      logoUrl: null,
      bannerUrl: null,
      businessType: 'PARTS',
      publicProfile: { email: null, facebook: null, instagram: null, phone: null, tiktok: null, website: null, whatsapp: null, x: null, youtube: null },
    },
    plan: TRY_PLAN,
    selectedPlan: MOCK_PLANS[1] ?? null,
    trialStartsAt: isoFromNow(-45),
    trialEndsAt: isoFromNow(-10),
    paidThrough: null,
    payments: [],
    products,
    orders: [],
    branches: [branchRow],
    members: [
      { id: 'm-9', name: 'Ricardo', surname: 'Herrera', email: 'ricardo@frenosnorte.co', status: 'ACTIVE', roleNames: ['Propietario'], permissionCodes: ALL_PERMISSIONS, roleCode: 'OWNER', owner: true, branchIds: [], storeWide: true },
      { id: 'm-10', name: 'Paola', surname: 'Duque', email: 'paola@frenosnorte.co', status: 'ACTIVE', roleNames: ['Administrador'], permissionCodes: ['STORE_READ', 'PRODUCT_READ'], roleCode: null, owner: false, branchIds: [], storeWide: true },
    ],
    invitations: [],
  }
}

export function buildStoreC(): MockStore {
  return {
    summary: {
      storeId: STORE_C,
      businessName: 'Autopartes Medellín Centro',
      logoUrl: null,
      applicationStatus: 'PENDING_REVIEW',
      isOwner: true,
      roleNames: ['Propietario'],
      storeWide: true,
    },
    permissions: [],
    profile: {
      id: STORE_C,
      businessName: 'Autopartes Medellín Centro',
      nit: '901222333-4',
      businessEmail: 'hola@autopartesmedellin.co',
      state: 'PENDING',
      description: null,
      logoUrl: null,
      bannerUrl: null,
      businessType: 'PARTS',
      publicProfile: { email: null, facebook: null, instagram: null, phone: null, tiktok: null, website: null, whatsapp: null, x: null, youtube: null },
    },
    plan: TRY_PLAN,
    selectedPlan: null,
    trialStartsAt: null,
    trialEndsAt: null,
    paidThrough: null,
    payments: [],
    products: [],
    orders: [],
    branches: [],
    members: [],
    invitations: [],
  }
}
