/** Id del contenedor, para devolver el foco aquí desde el aviso de pago rechazado. */
export const METHOD_PICKER_ID = 'checkout-metodo-pago'

/** Enfoca la opción marcada (o la primera) del selector de método. */
export function focusMethodPicker(): void {
  const root = document.getElementById(METHOD_PICKER_ID)
  const target = root?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]') ?? root?.querySelector<HTMLElement>('[role="radio"]')
  target?.focus()
}
