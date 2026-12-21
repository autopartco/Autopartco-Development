# ADR 0013 — Contrato OpenAPI generado y retiro de los mocks del frontend

- Estado: **Aceptado** (2026-12-21; tareas 1 a 4 hechas, falta la 5: QA)
- Fecha: 2026-12-21
- Autor: sesión principal (arquitecto)
- Relacionado: `docs/architecture/PLAN-saneamiento-v3.md` (F9), `docs/architecture/PLAN-fundacion-v3.md` (T1, entorno local), ADR 0012.

## 1. Contexto

- El frontend mantiene a mano el contrato con el backend:
  - unas 2.400 líneas de tipos (`types*.ts`);
  - unas 6.700 líneas de servicios simulados (`api/mock/`).
- 47 archivos eligen entre `mock` y `http` con `DATA_SOURCE` (`VITE_MARKETPLACE_DATA_SOURCE`, que vale `mock` por defecto).
- El backend expone 70 `@RestController` y no publica ningún contrato.
- Cada cambio de DTO obliga a tocar tres sitios: el DTO, el tipo y el mock. Cuando alguno se olvida, el error aparece en ejecución, no al compilar.
- Desde la fundación v3 (T1) hay un backend local con datos semilla, así que los mocks ya no son necesarios para trabajar sin red.

## 2. Decisiones

### 2.1 El contrato se genera desde el backend

- Se añade `springdoc-openapi` (línea 3.x, la compatible con Spring Boot 4 y Jackson 3) solo para generar la especificación.
- En producción `springdoc.api-docs.enabled=false` y no hay Swagger UI. La especificación no se publica, porque revelaría rutas internas y de administración.
- Una prueba, `OpenApiContractTest`, arranca el contexto de prueba (Testcontainers, perfil `test`), pide `/v3/api-docs` y escribe el resultado ordenado en `docs/api/openapi.json`.
  - Si el archivo versionado no coincide, la prueba falla y dice cómo regenerarlo: `-Dtest=OpenApiContractTest -Dopenapi.write=true`.
- Los DTO siguen siendo `record`. `OpenApiNormalizer` (en las pruebas) fija las reglas: cada componente es obligatorio y no nulo salvo `@org.jspecify.annotations.Nullable` (anulable; en esquemas que solo son petición, además opcional) o `@JsonInclude(NON_NULL)` (opcional); cada esquema tiene un nombre único (clase contenedora delante y, si hay homónimos, el paquete), y se quitan las propiedades que no son componentes (métodos `@AssertTrue`).

### 2.2 El frontend deriva sus tipos del contrato

- `openapi-typescript` (dependencia de desarrollo) genera `frontend/src/lib/api-schema.d.ts` desde `docs/api/openapi.json`. El script es `npm run api:types` y el archivo generado se versiona.
- CI ejecuta `npm run api:types` y falla si hay diferencias con lo versionado.
- `src/lib/http.ts` se mantiene como está. Los servicios `http-*` tipan su respuesta con `components['schemas']['X']`.
- Los `types*.ts` de cada feature se convierten en alias de los tipos generados, o desaparecen. Solo quedan a mano los tipos de vista que no vienen de la API.
- **Descartado**: `openapi-fetch` u otro cliente generado. Cambiaría la capa `http.ts`, que ya resuelve la autenticación, los reintentos y los errores.

### 2.3 Los mocks se retiran

- Se eliminan las carpetas `api/mock/`, `DATA_SOURCE` y `VITE_MARKETPLACE_DATA_SOURCE`. Cada `get*Service()` importa directamente su implementación `http`.
- En desarrollo se trabaja contra el backend local de T1.
- Las pruebas unitarias simulan `fetch` o el servicio con `vi.mock`. El único test que hoy importa un mock (`coverage.test.ts`) pasa a usar datos de prueba locales.
- **Descartado**: mantener los mocks generados desde la especificación (MSW con datos de ejemplo). Duplicaría el trabajo de T1 y seguiría desviándose de los datos reales.

## 3. Consecuencias

- Unas 7.000 líneas menos en el frontend, y un cambio de DTO rompe la compilación del frontend en lugar de fallar en producción.
- Dependencias nuevas, que requieren autorización: `org.springdoc:springdoc-openapi-starter-webmvc-api` (backend) y `openapi-typescript` (frontend, solo para desarrollo).
- El frontend ya no funciona sin backend. Para el desarrollo local hace falta el entorno de T1.

## 4. Tareas (tras aprobar este ADR)

1. **Backend**: springdoc, `OpenApiContractTest` y `docs/api/openapi.json`.
   - Sonnet · `backend` · archivos: `pom.xml`, `application*.yaml`, prueba nueva.
   - Aceptación: con `-Dtest=OpenApiContractTest` la prueba pasa; con `springdoc.api-docs.enabled=false`, `/v3/api-docs` responde 404; `WebSecurityConfigTest` sigue en verde.
2. **Frontend**: `npm run api:types`, `src/lib/api-schema.d.ts` y la comprobación en CI.
   - Sonnet · `frontend`.
   - Aceptación: `tsc` en verde; CI falla si el archivo generado no está al día.
3. **Frontend, una rama por feature** (account, auth, marketplace, checkout, portal, admin…): los `types*.ts` pasan a ser alias de los tipos generados.
   - Sonnet · `frontend`.
   - Aceptación: `tsc` y `vitest` en verde, y ningún tipo de respuesta de la API escrito a mano en esa feature.
4. **Frontend**: se retiran `api/mock/`, `DATA_SOURCE` y la variable de entorno.
   - Sonnet · `frontend`.
   - Aceptación: `grep -r "DATA_SOURCE\|/mock/" src` sin resultados; `tsc`, `vitest` y build en verde.
5. **QA**: solo el diff.
   - Opus · `qa-seguridad`.
   - Aceptación: la especificación no se sirve en producción; no se pierde ninguna validación ni ningún manejo de error al quitar los mocks.

## 5. Riesgos

- springdoc 3 con Jackson 3 (`tools.jackson`): hay que verificar en la tarea 1 que las propiedades de los `record` y los `enum` salen bien.
- Los endpoints que devuelven `ResponseEntity<?>` o `Map` producen un esquema vacío: hay que tiparlos al migrar cada feature.
- Las respuestas con `Content-Type` distintos de JSON (CSV, PDF, multipart) se documentan a mano en `@Operation`.
