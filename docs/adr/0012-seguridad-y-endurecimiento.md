# ADR 0012 — Seguridad y endurecimiento (saneamiento v3.0)

- Estado: **Aceptado**
- Fecha: 2026-12-20
- Autor: sesión principal (orquestador)
- Relacionado: `docs/architecture/PLAN-saneamiento-v3.md` (D6, S4, S10, S11), `docs/architecture/PLAN-fundacion-v3.md` (T3), ADR 0001.

## 1. Contexto

El saneamiento v3.0 cerró varios hallazgos de seguridad que dependen de decisiones, no solo de código. Este ADR las registra para que los planes v3–v7 no las vuelvan a discutir.

## 2. Decisiones

### 2.1 RLS activo sin políticas en `public` (D6)

- Todas las tablas de `public` en Supabase tienen RLS activado y **ninguna política**. Las tablas nuevas siguen igual (p. ej. `outbox_events`, `feature_flags`).
- La única vía de acceso a los datos es el backend, que se conecta por JDBC. El frontend no usa el cliente de Supabase ni la API REST/GraphQL de Supabase. Por eso no hay casos de uso para `anon` ni `authenticated`.
- Con RLS activo y sin políticas, PostgREST con la clave publicable no devuelve ni modifica filas. La autorización vive en el backend: `store_id` del token y los permisos de `StoreAccess`.
- **Descartado**: escribir políticas por tabla para `authenticated`. Duplicaría en SQL las reglas del backend y crearía una segunda vía de acceso que habría que probar.
- **Consecuencia**: el aviso `rls_enabled_no_policy` de `get_advisors` es esperado y no se corrige.
- **Pendiente** (verificación manual 7 del plan de saneamiento): el backend usa un rol propio sin superusuario. El dueño de las tablas se salta RLS, así que lo que protege los datos es el aislamiento del rol, no RLS.

### 2.2 Secretos de terceros cifrados con `SecretBox` (T3)

- Las credenciales de transportadoras, ERP, cuentas de pago y el certificado DIAN se guardan cerradas con `shared.crypto.SecretBox`:
  - cifrado AES-256-GCM;
  - una clave por propósito, derivada con HKDF-SHA256 de `APP_MASTER_KEY`;
  - el id de la fila va como AAD.
- Rotación:
  1. La clave actual pasa a `APP_MASTER_KEY_PREVIOUS`.
  2. La nueva toma otra versión.
  3. Se vuelve a cifrar cada fila, abriéndola y cerrándola de nuevo.
- **Descartado**: una variable de entorno por integración.

### 2.3 Tokens de un solo uso fuera de la URL (S11)

- Los enlaces de correo (verificación, desbloqueo, invitación al equipo) llevan el token en el fragmento: `#token=`.
- El navegador no envía el fragmento al servidor. Así el token no aparece en los logs de nginx, de Vercel ni en el `Referer`.
- El frontend lo lee, lo quita de la barra (`useLinkToken`) y lo envía en el cuerpo de un `POST`.
- Los `GET ?token=` siguen solo por los enlaces ya enviados. Están marcados `@Deprecated(forRemoval = true)` y se retiran en 2027-01, cuando hayan vencido.
- El token se recuerda en `sessionStorage` de la pestaña y la ruta, para que recargar a mitad de un formulario no lo pierda.
- Orden de despliegue: el frontend puede salir antes que el backend. Si el backend responde 401, 404 o 405 a un `POST`, el frontend repite la llamada con el `GET` antiguo (`withLegacyGet`). Un backend nuevo con un frontend viejo deja sin token los enlaces `#token=`, así que el backend se despliega junto con el frontend, o después.

### 2.4 Llave del JWT como archivo montado (S11)

- En el VPS, `slot.sh` escribe `RSA_PRIVATE_KEY_PEM` en `/opt/autopartco/secrets/jwt-private.pem`. La carpeta tiene permisos 700 y el archivo 444.
- El archivo se monta de solo lectura en `/run/secrets`. La llave ya no aparece en `docker inspect`.
- Los demás valores de `backend.env` siguen como variables. Pasarlos a archivos queda para cuando haya más de una instancia o un gestor de secretos.

### 2.5 Cadena de suministro fijada (S10)

- Las GitHub Actions se fijan por SHA, con la versión en un comentario. Las imágenes base se fijan por digest.
- Dependabot propone las actualizaciones a `develop` cada semana. Sin él, fijarlas congelaría los parches de seguridad.

### 2.6 Cabeceras del frontend (S4)

- Activas en `vercel.json`: `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy` restrictiva (geolocalización solo propia) y `Cross-Origin-Opener-Policy: same-origin-allow-popups` (lo necesita la ventana de Google).
- También está activa una CSP mínima: `frame-ancestors 'none'; base-uri 'self'; object-src 'none'`.
- La CSP completa se publica primero en `Content-Security-Policy-Report-Only`. Pasa a obligatoria cuando el recorrido en producción (inicio, búsqueda, mapa, ingreso social, checkout) no deje reportes en la consola.
- **Descartado**: activarla directamente, porque un origen olvidado rompería el ingreso o el pago.

## 3. Consecuencias

- Toda tabla nueva se crea con RLS activo y sin políticas, salvo un ADR que diga lo contrario.
- Toda credencial de terceros que se guarde en BD pasa por `SecretBox`.
- Todo enlace de correo con token usa `#token=` y un `POST`.
- Toda Action o imagen nueva se agrega fijada.
