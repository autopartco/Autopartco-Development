# ADR 0010 — Apps móviles: sesión en el WebView de Capacitor

- Estado: **Propuesto** (2026-12-21). Este ADR decide solo la sesión (F11 de `PLAN-saneamiento-v3.md`). La estructura de proyectos, la firma, el CI, los plugins y los permisos se añaden aquí en B1 (`PLAN-app-android.md`).
- Alcance: apps Android «Autopartco» y «Autopartco Negocios» (v7.0). La web no cambia.

## Contexto

En la web, el refresh token viaja solo en la cookie `autopartco_refresh` (`RefreshCookie`: HttpOnly, `SameSite=Lax`, ruta `/api/v1/auth`). El access token vive en memoria. `POST /auth/refresh` y `/auth/logout` ya aceptan el token en el cuerpo, pero login, 2FA y login social lo quitan de la respuesta (`AuthController.withRefreshCookie`).

En Capacitor la interfaz se sirve desde `https://localhost` y la API está en `api.autopartco.co`, otro sitio. Por eso la cookie no llega:
- con `SameSite=Lax`, el navegador no la envía en un `fetch` entre sitios;
- el WebView de Android rechaza por defecto las cookies de terceros.

Al cerrar la app se pierde la sesión, y el usuario tendría que iniciarla otra vez en cada arranque.

## Decisión

1. **Modo app por origen.** El backend devuelve el refresh token en el cuerpo (y no pone cookie) solo cuando se cumplen dos condiciones:
   - el `Origin` de la petición está en `app.auth.app-origins` (por defecto `https://localhost`);
   - la petición trae la cabecera `X-Autopartco-Client: android-customer` o `android-business`.

   Si falta cualquiera de las dos, el comportamiento es el de hoy. Aplica a `/auth/login`, `/auth/login/two-factor`, `/auth/social/*` y `/auth/refresh`.

   El origen lo fija el navegador y una página de `autopartco.co` no puede falsificarlo. Así, un XSS en la web no puede pedir el refresh token en claro. Un cliente fuera del navegador sí puede falsificar el `Origin`, pero solo obtendría su propia sesión, porque ya tiene las credenciales.
2. **Almacenamiento.** La app guarda el refresh token en almacenamiento seguro respaldado por Android Keystore (plugin de almacenamiento seguro, que se elige y autoriza en B2). Nunca lo guarda en `localStorage`, en `Preferences` ni en IndexedDB. El access token sigue en memoria, como en la web.
3. **Mismas reglas de sesión.** Se mantienen sin cambios:
   - la rotación en cada refresh;
   - la detección de reutilización (`RotatedRefreshTokens`);
   - la expiración deslizante de 30 días y la absoluta de 90 (`SessionRefreshService.MAX_SESSION_AGE`);
   - la revocación desde «Sesiones activas».

   La app manda el token en el cuerpo de `/auth/refresh`, `/auth/logout` y `/auth/logout/others`, que ya lo aceptan.
4. **CORS.** `app.cors.allowed-origins` agrega `https://localhost` en producción. El modo app no usa cookies, así que `allowCredentials` no lo necesita. Se mantiene por la web.
5. **Cierre de sesión.** La app llama a `/auth/logout` con el token, lo borra del almacenamiento seguro y elimina su suscripción push (`DELETE /me/push-subscriptions`).

## Alternativas descartadas

| Alternativa | Motivo |
|---|---|
| Cookie `SameSite=None` y cookies de terceros en el WebView (`CookieManager.setAcceptThirdPartyCookies`) | Frágil entre versiones de WebView; abre CSRF en la web, porque la misma cookie serviría en peticiones entre sitios |
| `CapacitorHttp` (fetch nativo con almacén de cookies) | Ata la sesión al comportamiento de un plugin que intercepta `fetch`; la cookie queda en el almacén del WebView, sin cifrar |
| Cargar la web remota de `autopartco.co` en el WebView | Ya descartado en `PLAN-app-android.md` (lento, riesgo de rechazo en Play) |
| Refresh token en `localStorage` o `Preferences` | Sin cifrar; lo prohíbe la QA B8 |
| Refresh token en el cuerpo para cualquier cliente que lo pida | Un XSS en la web obtendría una sesión persistente |

## Contratos

- Cabecera de petición: `X-Autopartco-Client: android-customer | android-business` (opcional; sin ella, todo sigue como en la web).
- Propiedad: `app.auth.app-origins` (lista separada por comas; por defecto `https://localhost`).
- Respuesta en modo app: `LoginResponse` con `refreshToken` no nulo y sin `Set-Cookie`. En la web, `refreshToken: null` y la cookie, como hoy.

## Tareas (antes de v7.0)

1. **Backend** (Sonnet · `backend`). Archivos:
   - `AuthController`, que decide entre cookie y cuerpo en una sola función;
   - `AppProperties` o `@Value` para `app.auth.app-origins`;
   - `application-prod.yaml`, para el origen en CORS;
   - las pruebas.

   Aceptación: `-Dtest=AuthControllerTest,WebSecurityConfigTest` (`AuthControllerTest` es nueva) cubre cuatro casos:
   - origen de app con la cabecera: token en el cuerpo y sin cookie;
   - cabecera con origen web: cookie y `refreshToken` nulo;
   - origen de app sin la cabecera: cookie;
   - refresh con el token en el cuerpo: rota y devuelve el nuevo token en el cuerpo.
2. **Frontend** (Sonnet · `frontend`, después de B2). Archivos:
   - `http-auth-service.ts`, que en el build de la app envía la cabecera y usa el almacenamiento seguro;
   - `lib/api.ts`, que en modo app no usa `credentials: 'include'`.

   Aceptación: al cerrar y reabrir la app la sesión sigue activa; el logout borra el token del almacenamiento seguro.
3. **QA** (Opus · `qa-seguridad`, dentro de B8). Aceptación:
   - el token no aparece en `localStorage`, en `Preferences` ni en los registros;
   - una página web con el encabezado falso no recibe el token en el cuerpo;
   - reutilizar un refresh token rotado revoca la sesión.

## Riesgos

- Si cambia `androidScheme` u `hostname` de Capacitor, cambia el origen: hay que mantener `app.auth.app-origins` en sincronía con `capacitor.config`.
- Dispositivos con root pueden extraer el token del Keystore. Se acepta, con el mismo alcance que robar una cookie.
