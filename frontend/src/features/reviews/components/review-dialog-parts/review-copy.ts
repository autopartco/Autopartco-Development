export const COMMENT_MAX = 1000

export const COPY = {
  store: {
    create: 'Califica tu compra en',
    edit: 'Edita tu reseña de',
    question: '¿Cómo fue tu experiencia con este almacén?',
    aspectsHint: 'Puntúa lo que quieras destacar. Ayuda a otros compradores a elegir mejor.',
    placeholder: 'Ej.: entregaron a tiempo y la referencia era la correcta.',
    thanks: 'Gracias por calificar el almacén.',
  },
  product: {
    create: 'Califica este repuesto:',
    edit: 'Edita tu reseña de',
    question: '¿Qué tal te pareció el repuesto?',
    aspectsHint: 'Puntúa lo que quieras destacar. Ayuda a otros compradores a elegir mejor.',
    placeholder: 'Ej.: encajó perfecto en mi vehículo y se instala fácil.',
    thanks: 'Gracias por calificar el repuesto.',
  },
} as const

export const EDIT_WINDOW_MS = 30 * 24 * 60 * 60 * 1000
