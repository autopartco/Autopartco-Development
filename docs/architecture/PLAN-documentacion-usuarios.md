# PLAN — Centro de ayuda y documentación pública

Versión: **v3.0.x** (sitio y contenido inicial) y después **continua**: cada versión publica su documentación. Índice general: `PLAN-MAESTRO-v3-v7.md`. Agentes: `arquitecto`, `frontend`, `backend`, `redactor` (OpenCode), `qa-seguridad`.

## 1. Objetivo y alcance

Que compradores, almacenes, talleres, técnicos e integradores **resuelvan solos sus dudas** leyendo en la web, en lenguaje simple, con la misma calidad visual del producto, y que soporte reciba menos preguntas.

Entra:
1. Sitio **`ayuda.autopartco.co`**, estático, rápido e indexable, con buscador local.
2. Cinco espacios: **Comprar** (buscar por vehículo, pagar, envíos y recogida, devoluciones, garantías, citas, emergencias), **Vender** (registro, productos, importador, inventario, ventas, envíos, finanzas y pagos, planes), **ERP** (facturación electrónica, POS, compras, cartera, contabilidad: desde v6), **Técnicos** (desde v5.2), **Desarrolladores** (API pública y webhooks, desde v6.3, generado desde OpenAPI).
3. Páginas legales vigentes y versionadas: términos, privacidad y tratamiento de datos (Ley 1581), devoluciones y retracto, garantías (Ley 1480), mandato para vendedores.
4. **Novedades** por versión, escritas para usuarios (no para desarrolladores).
5. **Ayuda contextual**: cada pantalla del portal y del marketplace tiene un «?» que abre el artículo correspondiente.
6. «¿Te sirvió este artículo?» y búsquedas sin resultado, para saber qué falta.
7. Regla de terminado: ninguna función visible se publica sin su artículo y su línea en Novedades.

No entra: chat en vivo, foro, videos largos (se admiten clips cortos), traducción a otros idiomas.

## 2. Decisiones

| Decisión | Motivo | Descartado |
|---|---|---|
| Sitio estático aparte (Astro Starlight o VitePress; se decide en D1) | HTML prerenderizado (SEO y LCP bajos), buscador local sin costo, despliegue independiente | Páginas dentro de la SPA (peor SEO, más bundle); SaaS de ayuda de pago |
| Contenido en Markdown dentro del repo (`help/`) | Se revisa en PR junto al código que documenta | CMS externo |
| Componentes visuales con los tokens del sistema de diseño | Continuidad de marca | Tema por defecto de la herramienta |
| Mapa ruta → artículo en un archivo JSON compartido | La ayuda contextual no se rompe al mover artículos | Enlaces escritos a mano en cada pantalla |
| Redacción con el agente `redactor` y revisión humana | Bajo costo; el contenido sale de planes y contratos ya aprobados | Redactar todo a mano |

## 3. Contratos

```
help/
  astro.config.mjs | .vitepress/config.ts   (D1)
  content/
    comprar/*.md  vender/*.md  erp/*.md  tecnicos/*.md  desarrolladores/*.md  legal/*.md  novedades/vX.Y.md
  routes-map.json        # { "/portal/productos/nuevo": "vender/crear-producto", ... }
```

Cabecera de cada artículo:
```yaml
title: Crear un producto
audience: vender            # comprar | vender | erp | tecnicos | desarrolladores | legal
since: v3.1.0
updated: 2026-12-07
related: [vender/importar-catalogo, vender/impuestos]
```

Backend: `POST /api/v1/help/feedback` (público, límite por IP 30/h) `{article, helpful: boolean, comment?: ≤ 300}` → `204`; búsquedas sin resultado se envían agregadas por el propio sitio (`{query_hash, count}`), sin datos personales.

Frontend (marketplace y portal): componente `HelpLink` que lee `routes-map.json` publicado por el sitio y abre el artículo en una pestaña nueva.

Guía de estilo (en `help/ESTILO.md`): segunda persona («tú»), frases cortas, un paso por línea numerada, capturas con datos ficticios, términos del producto iguales a los de la interfaz, nada de jerga técnica en Comprar y Vender, accesibilidad AA.

## 4. Tareas

**D1 — ADR del sitio de ayuda** · Sonnet · `arquitecto` — `docs/adr/0011-centro-de-ayuda.md`: Starlight frente a VitePress (tamaño, buscador, i18n no necesario, MDX, tema con tokens). Aceptación: decisión con medición de LCP de un sitio de prueba local.

**D2 — Esqueleto y despliegue** · Sonnet · `frontend` — `help/` con tema de marca, buscador, plantilla de artículo, página de inicio por audiencia, Novedades, legal. Despliegue en Vercel con subdominio (requiere autorización). Aceptación: build estático local; Lighthouse en navegador real con LCP ≤ 1,5 s en 4G simulada; AA.

**D3 — Arquitectura de información y guía de estilo** · Sonnet · `redactor` — índice de artículos por audiencia (≈ 40 iniciales) y `help/ESTILO.md`. Aceptación: cada pantalla actual del portal y del flujo de compra tiene un artículo asignado en `routes-map.json`.

**D4 — Contenido inicial** · Haiku u OpenCode · `redactor` — artículos de las funciones ya existentes (comprar, pagar, seguir pedido, devoluciones, citas; registrarse como vendedor, productos, inventario, sucursales, ventas, promociones, anuncios, planes). Aceptación: revisión del usuario; capturas con datos de la semilla local de v3.0.

**D5 — Páginas legales** · usuario + abogado → `redactor` — términos, privacidad, devoluciones, garantías, mandato; con versión y fecha. Aceptación: textos aprobados; `consentVersion` de los formularios coincide con la versión publicada.

**D6 — Ayuda contextual** · Haiku · `frontend` — `HelpLink` en el encabezado de cada página del portal y en checkout, devoluciones y citas. Aceptación: ningún enlace roto (prueba que recorre `routes-map.json`).

**D7 — Retroalimentación** · Haiku · `backend` → `frontend` — endpoint de §3 y widget en el sitio. Aceptación: `-Dtest=HelpFeedbackControllerTest`; informe semanal de artículos con peor valoración y búsquedas sin resultado.

**D8 — Regla de terminado en el flujo** · usuario — agregar a `AGENTS.md`: «toda tarea con cambio visible incluye su artículo en `help/` y su entrada en Novedades». Cambiar `AGENTS.md` requiere autorización.

**D9 — Desarrolladores** (v6.3) · Sonnet · `redactor` — referencia generada desde `/api/partner/v1/openapi.json`, guías de firma de webhooks en Java, Node y PHP.

**D10 — QA** · Haiku · `qa-seguridad` — el sitio no expone rutas internas, datos reales en capturas ni claves; el endpoint de retroalimentación tiene límite y no guarda IP completa.

## 5. Riesgos

- Contenido desactualizado: la regla D8 y el campo `updated`; revisión trimestral de los 20 artículos más leídos.
- Capturas con datos reales: solo semilla sintética.
- Textos legales sin aprobación: no se publican hasta D5.
