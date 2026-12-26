import {
  BadgeCheckIcon,
  BarChart3Icon,
  CalendarCheckIcon,
  EyeIcon,
  MegaphoneIcon,
  MessageCircleIcon,
  ScaleIcon,
  SearchIcon,
  StoreIcon,
  UsersIcon,
  WrenchIcon,
  type LucideIcon,
} from 'lucide-react'

type Benefit = { icon: LucideIcon; title: string; body: string }

export const DRIVER_BENEFITS: readonly Benefit[] = [
  {
    icon: SearchIcon,
    title: 'Encuentra lo que tu carro necesita',
    body: 'Busca por marca y modelo y ve lo que te sirve.',
  },
  {
    icon: ScaleIcon,
    title: 'Compara antes de pagar',
    body: 'Precio, disponibilidad y distancia en una pantalla.',
  },
  {
    icon: MessageCircleIcon,
    title: 'Habla directo con la tienda',
    body: 'Escríbele por WhatsApp y mira cómo llegar.',
  },
  {
    icon: CalendarCheckIcon,
    title: 'Compra o agenda en minutos',
    body: 'Paga en línea o reserva tu cita en el taller.',
  },
  {
    icon: BadgeCheckIcon,
    title: 'Elige con confianza',
    body: 'Almacenes revisados y opiniones de compradores reales.',
  },
  {
    icon: WrenchIcon,
    title: 'Hecho para el taller también',
    body: 'Consigue rápido lo que piden tus clientes.',
  },
]

export const BUSINESS_BENEFITS: readonly Benefit[] = [
  {
    icon: EyeIcon,
    title: 'Clientes que ya te buscan',
    body: 'Apareces cuando alguien busca lo que vendes.',
  },
  {
    icon: StoreIcon,
    title: 'Tu vitrina abierta todo el día',
    body: 'Pedidos, citas y mensajes por WhatsApp.',
  },
  {
    icon: UsersIcon,
    title: 'Tu negocio ordenado',
    body: 'Inventario, pedidos, citas y equipo con permisos.',
  },
  {
    icon: BarChart3Icon,
    title: 'Decide con información',
    body: 'Qué se vende, qué se agota y quién compra más.',
  },
  {
    icon: MegaphoneIcon,
    title: 'Haz que te vean más',
    body: 'Promociones y campañas para destacar tus productos.',
  },
]
