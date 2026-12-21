#!/usr/bin/env bash
# Prepara ./initdb para la BD local (T1 de PLAN-fundacion-v3): extensiones, esquema `public` de autopartco-dev (solo
# estructura), tablas de referencia sin datos personales y la semilla sintética. Lo ejecuta la persona, no un agente.
#
#   read -rs SOURCE_DATABASE_URL && export SOURCE_DATABASE_URL && bash tools/local/dump-schema.sh
#
# Pega la URL de «Session pooler» del panel de Supabase (IPv4) cuando `read` la pida: no queda en el historial ni en
# los argumentos de ningún proceso. Nada de lo generado se versiona (.gitignore).
# Después: docker compose -f tools/local/compose.yaml down -v && docker compose -f tools/local/compose.yaml up -d
set -euo pipefail

: "${SOURCE_DATABASE_URL:?Define SOURCE_DATABASE_URL con la cadena «Session pooler» de autopartco-dev}"
here="$(cd "$(dirname "$0")" && pwd)"
out="$here/initdb"
image="postgres:17-alpine"
mkdir -p "$out"
rm -f "${out:?}"/*.sql

# Catálogos y configuración, sin datos de personas ni de almacenes.
reference=(states state_domains types_accounts units categories manufacturers make model versions payment_methods
  payment_statuses shipment_statuses cancellation_reasons return_reasons inventory_movement_reasons consent_purposes
  permissions platform_permissions platform_roles platform_role_permissions seller_plans ad_placement_prices
  geo_departments geo_municipalities search_synonyms)

# `-e SRC` sin valor: Docker hereda la variable del entorno y la URL no aparece en la línea de comandos.
export SRC="$SOURCE_DATABASE_URL"
pg_dump_remote() {
  docker run --rm -e SRC -e PGCONNECT_TIMEOUT=20 "$image" \
    sh -c 'pg_dump --no-owner --no-privileges "$@" "$SRC"' pg_dump "$@"
}

cat > "$out/00-extensions.sql" <<'SQL'
-- Lo que Supabase trae de serie y el esquema público usa.
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp" SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS unaccent SCHEMA extensions;
ALTER DATABASE autopartco SET search_path = public, extensions;
SET search_path = public, extensions;
DO $$ BEGIN
  CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN; CREATE ROLE service_role NOLOGIN;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
SQL

echo "Volcando el esquema public (solo estructura)..."
pg_dump_remote --schema-only --schema=public \
  | sed -e '/^CREATE SCHEMA public;/d' -e '/^COMMENT ON SCHEMA public/d' > "$out/10-schema.sql"

echo "Volcando ${#reference[@]} tablas de referencia..."
tables=()
for t in "${reference[@]}"; do tables+=("--table=public.$t"); done
pg_dump_remote --data-only "${tables[@]}" > "$out/15-reference.sql"

echo "Generando la semilla sintética..."
python "$here/../seed/generate_seed.py" --local --single --out-dir "$out/.seed"
mv "$out/.seed/local_seed_01.sql" "$out/20-seed.sql"
rm -rf "${out:?}/.seed"

echo "Listo: $(ls "$out"/*.sql | wc -l) archivos en $out"
