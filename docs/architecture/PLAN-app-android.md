# PLAN — PWA y apps Android en Google Play

Versiones: **v3.0.x** (PWA instalable y notificaciones push web, fase A) y **v7.0.0** (apps Android publicadas en Play, fase B). Índice general: `PLAN-MAESTRO-v3-v7.md`.
Depende de: v3.0 (RUM), v4.3 (frontends separados: marketplace y portal). Secuencia: `backend` → `frontend` → `qa-seguridad`.

## 1. Objetivo y alcance

Publicar Autopartco en Google Play sin mantener una segunda base de código, con lo que la web no da: notificaciones confiables, cámara, lector de código de barras y ubicación del técnico con la pantalla apagada.

Entra:
- **Fase A (v3.0.x)**: manifiesto, service worker (caché de recursos estáticos, página sin conexión), instalación desde el navegador, **push web** (VAPID) para pedidos, citas y ofertas.
- **Fase B (v7.0)**: dos apps con Capacitor sobre los mismos builds de Vite:
  - **Autopartco** (clientes): marketplace, cuenta, pedidos, servicios, emergencias.
  - **Autopartco Negocios** (almacenes, talleres y técnicos): portal, POS, OT, modo técnico.
- Push con FCM, cámara, lector de códigos (ML Kit), ubicación en segundo plano solo en modo técnico con turno activo, enlaces profundos (`assetlinks.json`), actualización obligatoria por versión mínima.
- Cumplimiento de Play: API objetivo vigente (Android 16, API 36, exigido a apps nuevas desde el 31-08-2026), AAB firmado con Play App Signing, formulario de seguridad de datos, política de privacidad, **eliminación de cuenta** en la app y por URL, clasificación de contenido, declaración de ubicación en segundo plano con aviso destacado y video, permiso `POST_NOTIFICATIONS`, servicio en primer plano de tipo `location`.

No entra: iOS (se puede agregar con Capacitor después), actualizaciones en caliente de pago (Appflow, Capgo), venta de planes dentro de la app.

## 2. Decisiones

| Decisión | Motivo | Descartado |
|---|---|---|
| Capacitor | Mismo React/Vite, plugins nativos para push, cámara, códigos y ubicación en segundo plano | TWA (sin ubicación en segundo plano ni plugins nativos); React Native o Flutter (segunda base de código) |
| Dos apps | Públicos, permisos y fichas de Play distintos; la app de clientes no pide permisos de técnico | Una sola app con todo (permisos excesivos, revisión de Play más difícil) |
| Recursos empaquetados en la app, API remota | Arranque rápido y sin depender de la red para la interfaz | Cargar la web remota dentro del WebView (lento, rechazable en Play por ser «solo un sitio») |
| Planes del almacén solo en la web | Política de facturación de Play para bienes digitales | Cobrar el plan en la app |
| Cuenta de organización en Play | Evita la prueba cerrada obligatoria de 12 evaluadores por 14 días de las cuentas personales nuevas | Cuenta personal |
| Versión mínima servida por la API | Fuerza actualizar cuando cambia un contrato | Compatibilidad indefinida con versiones viejas |

## 3. Contratos

| Pieza | Contrato |
|---|---|
| `POST /api/v1/me/push-subscriptions` | `{channel: WEB\|FCM, token \| subscription, app: CUSTOMER\|BUSINESS}` → `204`; `DELETE` al cerrar sesión |
| `NotificationPort` (backend, `core/notification`) | `send(recipient, PushMessage)`; adaptadores `WebPushAdapter` (VAPID, claves en `.env`) y `FcmAdapter` (cuenta de servicio con `SecretBox`); los eventos ya existentes (pedido, cita, envío) pasan por aquí |
| `GET /api/v1/app/config?app=&version=` | `{minVersion, latestVersion, features{}}`; versión menor a `minVersion` → pantalla de actualizar |
| `DELETE /api/v1/me/account` + página `/cuenta/eliminar` | Eliminación de cuenta (Play y Ley 1581); conserva solo lo exigido por ley (facturas) anonimizado |
| `public/.well-known/assetlinks.json` | Enlaces profundos verificados para `autopartco.co` y `portal.autopartco.co` |

## 4. Tareas

### Fase A — v3.0.x

**A1 — PWA** · Sonnet · `frontend` — `manifest.webmanifest`, íconos, service worker con Workbox o propio (requiere autorización si es dependencia), página sin conexión, estrategia: recursos con hash `cache-first`, API `network-only`. Aceptación: instalable en Chrome Android; segunda visita con LCP menor (medido con `tools/perf`); ninguna respuesta de la API queda en caché.

**A2 — Push web** · Sonnet · `backend` → `frontend` — `NotificationPort` + `WebPushAdapter`, suscripciones, permiso pedido solo tras una acción del usuario (seguir un pedido, agendar). Aceptación: `-Dtest=WebPushAdapterTest`; en local, un cambio de estado de pedido llega como notificación.

### Fase B — v7.0

**B1 — ADR de apps móviles** · Opus · `arquitecto` — `docs/adr/0010-apps-moviles.md`: estructura (`apps/customer`, `apps/business` o carpetas `android/` por frontend), firma, CI, plugins y permisos por app. La sesión ya está decidida en ese ADR (F11): refresh token en el cuerpo para el origen de la app y en almacenamiento seguro.

**B2 — Proyectos Capacitor** · Sonnet · `frontend` — dos proyectos Android sobre los builds de v4.3, `targetSdk` vigente, íconos, splash, enlaces profundos, versión mínima. Instalar Android Studio y SDK requiere autorización.
Aceptación: ambas apps se instalan en un dispositivo o emulador local y navegan contra el backend local; arranque en frío ≤ 2 s en un equipo de gama media.

**B3 — Plugins nativos** · Sonnet · `frontend` — push FCM, cámara, lector de códigos (POS, recepción, OT), ubicación en segundo plano solo en «Negocios» con turno activo, compartir.
Aceptación: escanear un GTIN abre el producto; notificación FCM recibida con la app cerrada; la ubicación se detiene al cerrar turno.

**B4 — `FcmAdapter` y configuración de app** · Sonnet · `backend`. Aceptación: `-Dtest=FcmAdapterTest,AppConfigControllerTest`.

**B5 — Eliminación de cuenta** · Sonnet · `backend` → `frontend`. Aceptación: borra o anonimiza según Ley 1581 y conserva documentos fiscales; también desde la web.

**B6 — CI de publicación** · Sonnet · `arquitecto` — GitHub Actions: build AAB firmado con la llave de subida (secreto) y envío a la pista interna de Play. Crear la cuenta de Play (USD 25), la cuenta de servicio y los secretos requiere al usuario.
Aceptación: un tag `app-v*` publica en prueba interna.

**B7 — Ficha y cumplimiento de Play** · usuario + `redactor` — textos, capturas, seguridad de datos, clasificación, política de privacidad, declaración y video de ubicación en segundo plano.
Aceptación: ambas apps aprobadas en prueba cerrada y luego en producción.

**B8 — QA** · Opus · `qa-seguridad` — almacenamiento de tokens (no en `localStorage` sin cifrar en la app; usar almacenamiento seguro), permisos mínimos por app, enlaces profundos sin abrir URLs arbitrarias, WebView sin depuración en producción.

## 5. Riesgos

- Revisión de Play por ubicación en segundo plano: justificar con el uso del técnico y mostrar el aviso destacado antes del permiso.
- Diferencias entre WebView y navegador: probar en Android 10–16; RUM separa `device=app`.
- Tamaño de la app: dividir el bundle por rutas (ya exigido en la definición de terminado).
