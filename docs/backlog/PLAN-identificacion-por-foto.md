# Plan: identificación de repuestos por foto (Gemini API gratis)

Fecha: 2026-11-15. Estado: propuesto. Secuencia: `database` → `backend` → `frontend` → `qa-seguridad`.
SQL nuevo: se aplica en Supabase `autopartco-dev`. Paquete: `intelligence/partidentification` (hoy vacío).
Independiente de `PLAN-busqueda-inteligente.md`: aquel no pone IA en la búsqueda; este es una función aparte («Buscar por foto») que, al final, llama a la búsqueda existente.

## 1. Objetivo y alcance
El usuario sube una foto de la pieza o de su etiqueta y recibe los productos del catálogo que corresponden, casi sin gasto de CPU en el VPS (Hostinger KVM 1).
- Entra: endpoint de identificación, cliente Gemini, caché por hash, límites de uso, consentimiento, normalización de referencias, botón e interfaz, texto legal.
- No entra: modelos locales, guardar las fotos, búsqueda por texto con IA, identificación de vehículos por foto, Gemini de pago (se activa luego sin cambiar código).

## 2. Flujo
1. **Frontend:** el usuario acepta el aviso una vez. La foto se reduce a un lado máximo de 1024 px y se convierte a JPEG (calidad 0,8) con un canvas, lo que elimina el EXIF y el GPS.
2. **Backend:** valida el tipo y el tamaño, la vuelve a codificar (segunda limpieza de metadatos) y calcula el SHA-256. Si el hash está en caché, responde sin llamar a Gemini.
3. **Gemini:** recibe solo la imagen y el prompt fijo, **sin ningún dato del usuario**, con salida JSON estructurada (`responseSchema`).
4. **Backend:**
   - Si Gemini devolvió referencias: las normaliza y busca coincidencia exacta en `part_number` y `sku` del catálogo.
   - Si no hay coincidencia: arma una consulta de texto con `tipo + fabricante + vehículo` y llama a `SearchService`.
5. **Respuesta:** la identificación más los resultados. La foto no se guarda en ninguna parte; solo queda su hash con el resultado.

## 3. Decisiones
- **Gemini API gratis** (modelo Flash-Lite configurable), por decisión del usuario. Implicación: Google puede usar las imágenes para mejorar sus modelos. Por eso se envía solo la imagen, nunca el ID del usuario, y el aviso lo declara.
- **Llamada desde el backend, nunca desde el frontend:** la clave no queda expuesta y los límites se controlan en un solo lugar.
- **Caché en la BD (no en memoria):** sobrevive a los reinicios del VPS y ahorra cuota gratis. Vigencia: 30 días.
- **El catálogo es la fuente de verdad:** Gemini solo extrae datos; una referencia que no existe en el catálogo no se muestra como hecho.
- **Requiere sesión:** permite registrar el consentimiento y limitar el abuso por usuario.
- **Descartadas:**
  - Cloudflare Workers AI y Gemini de pago: el usuario prefiere el nivel gratis.
  - Modelo local: no cabe en el KVM 1.
  - Llamar a Gemini desde el navegador: expone la clave.

## 4. Contratos

**BD**
- `ai_consents(user_id uuid fk, purpose text, policy_version text, accepted_at timestamptz, ip inet, pk(user_id, purpose, policy_version))`. Propósito: `PART_PHOTO_AI`. Antes de crearla, verificar si ya hay una tabla de consentimientos reutilizable.
- `part_identification_cache(image_sha256 char(64) pk, model text, result jsonb, created_at timestamptz)`, más un índice por `created_at` para la purga.
- `products.part_number_norm` y `products.sku_norm`: columnas generadas `upper(regexp_replace(x, '[^A-Za-z0-9]', '', 'g'))`, con índice btree.
- `part_identification_usage(day date pk, calls int)`: contador global diario frente a la cuota gratis.

**Configuración** (`.env` raíz; agregar la clave requiere autorización del usuario)
- `GEMINI_API_KEY`
- `GEMINI_MODEL` (por defecto el Flash-Lite vigente)
- `GEMINI_TIMEOUT_MS=8000`
- `PART_ID_DAILY_BUDGET`: algo por debajo del límite diario gratis.

**Backend**
- `GeminiClient.identify(byte[] jpeg) → GeminiPartResult`, con `RestClient` (como `WompiClient`). Si Gemini responde `429` o se agota el tiempo, lanza `IdentificationUnavailable`.
- `GeminiPartResult`:
  ```
  { isAutoPart: bool,
    partType: string,         // en español, p. ej. «disco de freno ventilado»
    category: string|null,
    manufacturer: string|null,
    partNumbers: string[],    // tal como se leen en la etiqueta
    vehicleHints: string[],   // marca/modelo/año si aparecen escritos
    confidence: "HIGH"|"MEDIUM"|"LOW" }
  ```
- Prompt fijo: identificar solo la pieza; ignorar personas, placas, VIN y documentos, y no transcribirlos; no inventar referencias que no se vean.
- `PartIdentificationService.identify(UUID userId, MultipartFile image) → PartIdentificationResponse`.
- Endpoint `POST /api/v1/parts/identify` (multipart con el campo `image`, ≤ 2 MB, `image/jpeg|png|webp`). Requiere sesión y consentimiento vigente.
  - `200`:
    ```
    { identification: GeminiPartResult,
      matchedBy: "PART_NUMBER"|"SEARCH"|"NONE",
      searchQuery: string,
      results: SearchResult }
    ```
  - `400 NOT_AN_IMAGE` / `413` / `422 NOT_AN_AUTO_PART`
  - `428 CONSENT_REQUIRED`
  - `429 RATE_LIMITED`: por usuario, 5 por minuto y 30 por día.
  - `503 IDENTIFICATION_UNAVAILABLE`: cuota de Gemini agotada o tiempo excedido.
- Endpoint `POST /api/v1/consents/part-photo-ai {policyVersion}` → `204`.
- Job diario: borra la caché de más de 30 días y el uso de más de 90.

**Frontend**
- Botón de cámara en el buscador.
- Al primer uso, modal con el aviso y una casilla (no premarcada).
- Mientras se procesa, estado «Analizando foto…». Luego se muestran los resultados con la pieza identificada («Identificamos: disco de freno ventilado · Ref. 0986AB1234»).
- Ante `503`, `429` o `422`: mensaje claro y la opción de buscar por texto o referencia, sin pantallas de error.

**Texto del aviso (propuesta; que lo valide un abogado)**
> Para identificar el repuesto, tu foto se envía a Google (servicio Gemini), que la procesa fuera de Colombia y puede usarla para mejorar sus servicios. No enviamos tu nombre ni tus datos de cuenta, y no guardamos la foto. Fotografía solo la pieza o su etiqueta, sin placas, personas ni documentos. Puedes retirar esta autorización desde tu cuenta.

## 5. Tareas

**T1 — Esquema.** Modelo: Haiku. Agente: `database`.
- Aplicar en Supabase las tablas y columnas del §4 BD. Si ya existe una tabla de consentimientos, reutilizarla y documentar en qué difiere.
- Aceptación:
  - Tablas e índices creados.
  - `explain` de `where part_number_norm = '0986AB1234'` usa el índice.
  - `part_number_norm` de `'0 986-AB.1234'` es `'0986AB1234'`.

**T2 — Cliente Gemini.** Modelo: Sonnet. Agente: `backend`.
- Archivos: `intelligence/partidentification/GeminiClient.java`, `GeminiPartResult.java`, `GeminiProperties.java`, test con servidor HTTP simulado.
- Contexto: API REST `generateContent` con la imagen en línea (base64) y `responseMimeType: application/json` más `responseSchema`. Sin SDK nuevo (evita instalar dependencias). Patrón: `core/payments/WompiClient.java`.
- Aceptación:
  - Parsea una respuesta válida.
  - `429` y tiempo excedido → `IdentificationUnavailable`.
  - Un JSON malformado no rompe: se trata como `isAutoPart=false` con `confidence=LOW`.
  - La clave nunca aparece en los logs.
  - El cuerpo enviado no contiene datos del usuario (lo verifica el test).

**T3 — Servicio y endpoints.** Modelo: Sonnet. Agente: `backend`.
- Archivos: `PartIdentificationService.java`, `PartIdentificationController.java`, `PartReferenceNormalizer.java`, consentimiento, job de purga, tests.
- Contexto: flujo del §2.
  - Volver a codificar con `ImageIO` para quitar metadatos.
  - Antes de llamar a Gemini, revisar el presupuesto diario global (`part_identification_usage`).
  - Usar `SearchService` existente para el respaldo por texto.
  - Límite por usuario: seguir el patrón de `PaymentSyncRateLimiter`.
- Aceptación (tests con `GeminiClient` simulado; ejecutar solo con `-Dtest=<Clase>`):
  - La misma imagen dos veces → una sola llamada a Gemini.
  - Referencia del catálogo con guiones o espacios → `matchedBy=PART_NUMBER`.
  - Sin referencia → `SEARCH` con `searchQuery` armado.
  - Sin consentimiento → `428`.
  - Usuario que excede el límite → `429`.
  - Presupuesto global agotado → `503` sin llamar a Gemini.
  - Un archivo no imagen → `400`.
  - La foto no se escribe en disco ni en Storage.

**T4 — Interfaz.** Modelo: Sonnet. Agente: `frontend` (otra cuenta; contrato en este documento).
- Contexto: §4 Frontend y `docs/design/AUTOPARTCO_DESIGN_SYSTEM.md` (§17 y §20.15). Agregar el texto del aviso a la política de tratamiento de datos existente, con su `policyVersion`.
- Aceptación:
  - La imagen enviada pesa ≤ 2 MB y no tiene EXIF (verificar con un archivo con GPS).
  - El modal aparece solo hasta que se acepta.
  - Los estados `422`, `429` y `503` ofrecen la búsqueda por texto.
  - Funciona con la cámara del móvil (`capture="environment"`).
  - Cumple los criterios del sistema de diseño.

**T5 — QA.** Modelo: Opus. Agente: `qa-seguridad`. Solo sobre el diff.
- Revisar:
  - Que el payload a Gemini no lleve datos personales.
  - Que la clave no se filtre al frontend ni a los logs.
  - Validación de archivos (tipo real, no solo la extensión; bombas de descompresión de imagen).
  - Límites por usuario y globales.
  - Que el consentimiento no se pueda saltar.
  - Que no se haga una inyección en el prompt desde el texto de la imagen que altere la salida fuera del esquema.
- Aceptación: informe sin hallazgos altos abiertos.

## 6. Riesgos
- **La cuota gratis cambia o se agota:** el presupuesto diario es configurable; ante `503` se ofrece la búsqueda por texto; activar la facturación no cambia código.
- **Texto en la foto que intenta manipular al modelo:** salida forzada al esquema y la referencia solo se acepta si existe en el catálogo.
- **Identificación errónea:** se muestra lo identificado para que el usuario lo vea y pueda buscar por texto; con `LOW` se priorizan los resultados por categoría.
- **Fotos con datos personales pese al aviso:** el prompt indica no transcribirlos, no se guardan y se declaran en el aviso.
- **Cumplimiento con la Ley 1581 (transferencia internacional, uso para entrenamiento):** la redacción final la valida un abogado antes de publicar.
- **CPU del VPS al volver a codificar:** con 1024 px son milisegundos; si el monitoreo muestra carga, se confía solo en la limpieza del frontend y se valida el tipo.
