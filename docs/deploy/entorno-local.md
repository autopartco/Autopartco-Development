# Entorno local

Cómo levantar Autopartco completo en tu equipo con una base de datos propia en Docker, sin escribir en Supabase. Corresponde a T1 de `docs/architecture/PLAN-fundacion-v3.md`.

## Requisitos

- Docker Desktop con WSL2 (en Windows) y `docker compose`.
- Git Bash para el script de volcado.
- Java 26, Node y Python 3, como para el resto del proyecto.

## 1. Preparar la base de datos (una vez, y antes de cada versión mayor)

En el panel de Supabase, abre el proyecto **Production** → **Connect** → **Session pooler** y copia la cadena de conexión. Es IPv4, así que Docker en Windows la alcanza. Después, en Git Bash y desde la raíz del repo:

```bash
read -rs SOURCE_DATABASE_URL && export SOURCE_DATABASE_URL && bash tools/local/dump-schema.sh
```

`read -rs` espera que pegues la URL sin mostrarla. Así no queda en el historial ni en la lista de procesos.

El script escribe en `tools/local/initdb/`, una carpeta que no se versiona:

| Archivo | Contenido |
|---|---|
| `00-extensions.sql` | Esquema `extensions` (`uuid-ossp`, `pgcrypto`, `pg_trgm`, `unaccent`) y los roles `anon`, `authenticated` y `service_role` de Supabase |
| `10-schema.sql` | Estructura de los esquemas de la app (`public`, `ml`, `analytics`, `tracking`, `privacy`, `autopartco_quality`) con `pg_dump --schema-only`, sin datos |
| `15-reference.sql` | Catálogos sin datos personales: departamentos, municipios, categorías, marcas, vehículos, estados, permisos, planes |
| `20-seed.sql` | Semilla sintética: 3 almacenes con 7 sucursales, ~500 productos, ~185 clientes y ~320 pedidos |

Solo lee de Supabase: no escribe nada ahí. También regenera `database/schema.sql`, el volcado versionado de la estructura; si cambió, inclúyelo en el PR del cambio de esquema.

## 2. Levantar Postgres

```bash
docker compose -f tools/local/compose.yaml up -d
```

Escucha en `127.0.0.1:54329` (base `autopartco`, usuario `postgres`, contraseña `local`). Los `.sql` de `initdb/` solo se ejecutan cuando el volumen está vacío. Para empezar de cero, después de volcar de nuevo:

```bash
docker compose -f tools/local/compose.yaml down -v
docker compose -f tools/local/compose.yaml up -d
```

## 3. Backend

```powershell
cd backend
$env:SPRING_PROFILES_ACTIVE='local'; ./mvnw spring-boot:run
```

- El perfil `local` (`application-local.yaml`) apunta a la BD de Docker con `ddl-auto: none`. Lo que el perfil no define se sigue leyendo del `.env` de la raíz.
- Al arrancar, el indexador llena `search_listings`, así que la búsqueda funciona en cuanto termina.
- La API queda en `http://localhost:8081/api/v1`.
- En local, `/actuator/health` no comprueba el correo: si el SMTP del `.env` rechaza la conexión, la app sigue apareciendo como activa.

## 4. Frontend

```powershell
cd frontend
$env:VITE_API_BASE_URL='http://localhost:8081/api/v1'; npm run dev
```

CORS ya permite `localhost:5173` y `5174` por defecto (`app.cors.allowed-origins`), salvo que el `.env` lo cambie.

## Cuentas de la semilla

Todas usan la contraseña `autopartco-local`:

- **Dueños de almacén:** `gerente.autoparteselcondor@local.test`, `gerente.repuestoslamontana@local.test` y `gerente.frenosysuspensiondelnorte@local.test`. Tienen rol `OWNER`, plan BUSINESS pagado y la solicitud activa, así que el portal abre directo.
- **Clientes:** `nombre.apellidoN@local.test`.

Los correos `@local.test` y los ids de la semilla local son distintos de los que hay en Supabase. Así una sesión iniciada en local nunca corresponde a una cuenta real.

## Lo que sigue usando servicios externos

El perfil `local` solo cambia la base de datos. Lo demás sale del `.env`:

- **Pagos:** Wompi sandbox. Los webhooks no llegan a tu equipo sin un túnel.
- **Imágenes:** el bucket de Supabase Storage. Las fotos de los productos sembrados no existen ahí, así que se ven vacías, y lo que subas en local va a ese bucket.
- **Correo:** el SMTP del `.env`. Los correos de la semilla son `@local.test`, un dominio reservado que nunca entrega.

## Riesgos

- **Deriva:** el esquema local es una foto. Vuelve a volcar antes de cada versión mayor o cuando una tarea cambie tablas en Supabase.
- **Contraseña de la semilla:** el hash está en `tools/seed/generate_seed.py` y solo se usa con `--local`. Si alguien aplicara esa semilla en Supabase, su primera sentencia aborta: exige la base `autopartco` y que no exista el esquema `auth`.
- **Perfil local:** el backend no arranca con `local` si la URL de la BD no es `localhost` o `127.0.0.1` (`LocalProfileGuard`).
- **Primer volcado:** si el esquema de `public` llegara a usar `auth.uid()` o el esquema `storage`, Postgres se detendría al crear la BD. Hoy no los usa: no hay políticas RLS y ninguna FK apunta a `auth`. Si cambia, hay que añadir esos objetos a `00-extensions.sql`.
