# Chart

Stack: React 19 + TypeScript, Vite 8, Tailwind CSS v4, shadcn/ui sobre Base UI, React Router 8, Lucide (frontend/)
Platforms: web (escritorio y móvil, 375–1920)
Visits: on

## Design system
Fuente de verdad: `docs/design/AUTOPARTCO_DESIGN_SYSTEM.md`. Gana sobre cualquier tell o regla de esta skill. Reparto de roles con la skill `unslop`: §18.1. No usar `treat` ni `style`: el diagnóstico va aquí y la corrección visual con `unslop`.

## Top tasks
1. Comprador: encontrar el repuesto correcto (referencia o vehículo) y comparar precio, tienda y disponibilidad — catálogo público
2. Comprador: pagar el pedido (Wompi) — checkout
3. Tienda/almacén: gestionar inventario, pedidos y ajustes — portal de tiendas

## Users and context
Compradores en Colombia, muchos en móvil desde el taller o la calle; tiendas trabajando en escritorio con mucha densidad de datos. Copy en español de Colombia, precios en COP.

## Brand
- Color: rojo de acción `#C9272C` y grafito `#202326` sobre blanco (§4.1); papel `#F4F3EF` solo en zonas editoriales
- Type: IBM Plex Sans (interfaz) e IBM Plex Mono (referencias, SKU, cantidades, fechas); no añadir una tercera familia
- Keep: radios contenidos (6 px controles, 8 px paneles), bordes antes que sombras, línea roja de selección activa
- Style: none (no aplicar material-you, ios-native, monochrome ni editorial)

## Accepted
- tracked-caps-label: índices de sección tipo `CATÁLOGO / 02` (§3.4) son firma de marca cuando orientan; sigue siendo hallazgo si se repiten en cada bloque o llevan tracking exagerado. DS Autopartco, 2026-12-18
- Pesos 600–700 en títulos y precios (§5.2) no son un tell. DS Autopartco, 2026-12-18
- Fuente monoespaciada en datos técnicos (§3.3) no es un tell. DS Autopartco, 2026-12-18

## Off limits
- Flujo de pago Wompi y webhooks: no cambiar lógica ni datos, solo presentación
- `main` y despliegue: fuera del alcance de esta skill
