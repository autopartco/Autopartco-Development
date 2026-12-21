#!/usr/bin/env bash
# Prepara ./initdb para la BD local (T1 de PLAN-fundacion-v3): extensiones, esquemas de la app en Supabase Production
# (solo estructura), tablas de referencia sin datos personales y la semilla sintética. Además escribe database/schema.sql,
# el volcado versionado de la estructura (D7). Lo ejecuta la persona, no un agente.
#
#   read -rs SOURCE_DATABASE_URL && export SOURCE_DATABASE_URL && bash tools/local/dump-schema.sh
#
# Pega la URL de «Session pooler» del panel de Supabase (IPv4) cuando `read` la pida: no queda en el historial ni en
# los argumentos de ningún proceso. ./initdb no se versiona (.gitignore); database/schema.sql sí.
# Después: docker compose -f tools/local/compose.yaml down -v && docker compose -f tools/local/compose.yaml up -d
set -euo pipefail

: "${SOURCE_DATABASE_URL:?Define SOURCE_DATABASE_URL con la cadena «Session pooler» de Supabase Production}"
here="$(cd "$(dirname "$0")" && pwd)"
out="$here/initdb"
image="postgres:17-alpine"
mkdir -p "$out"
rm -f "${out:?}"/*.sql

# Esquemas de la app; quedan fuera los de Supabase (auth, storage...) y las copias de respaldo (backup_*).
schemas=(public ml analytics tracking privacy autopartco_quality)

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

echo "Volcando ${#schemas[@]} esquemas (solo estructura)..."
schema_args=()
for s in "${schemas[@]}"; do schema_args+=("--schema=$s"); done
pg_dump_remote --schema-only "${schema_args[@]}" \
  | sed -e '/^CREATE SCHEMA public;/d' -e '/^COMMENT ON SCHEMA public/d' -e '/^\\restrict /d' -e '/^\\unrestrict /d' \
  > "$out/10-schema.sql"

# Volcado versionado (D7): misma estructura, sin la línea de versión de pg_dump para que el diff solo muestre cambios.
{
  echo "-- GENERADO por tools/local/dump-schema.sh desde Supabase Production. No editar: el esquema se cambia en Supabase."
  grep -v -e '^-- Dumped from database version' -e '^-- Dumped by pg_dump version' "$out/10-schema.sql"
} > "$here/../../database/schema.sql"

echo "Volcando ${#reference[@]} tablas de referencia..."
tables=()
for t in "${reference[@]}"; do tables+=("--table=public.$t"); done
{
  # Algunas filas apuntan a datos que no se copian (p. ej. el almacén que sugirió una marca): se cargan sin comprobar
  # FK y esas referencias se vacían después.
  echo "SET session_replication_role = replica;"
  pg_dump_remote --data-only "${tables[@]}"
  echo "SET session_replication_role = origin;"
  # Marcas sugeridas por almacenes que no se copian: las pendientes se descartan, las aprobadas pierden el origen.
  echo "DELETE FROM public.manufacturers m WHERE NOT m.approved AND m.suggested_by_store_id IS NOT NULL"
  echo "  AND NOT EXISTS (SELECT 1 FROM public.store s WHERE s.id = m.suggested_by_store_id);"
  echo "UPDATE public.manufacturers m SET suggested_by_store_id = NULL WHERE m.suggested_by_store_id IS NOT NULL"
  echo "  AND NOT EXISTS (SELECT 1 FROM public.store s WHERE s.id = m.suggested_by_store_id);"
} > "$out/15-reference.sql"

echo "Generando la semilla sintética..."
python "$here/../seed/generate_seed.py" --local --single --out-dir "$out/.seed" --reference "$out/15-reference.sql"
mv "$out/.seed/local_seed_01.sql" "$out/20-seed.sql"
rm -rf "${out:?}/.seed"

echo "Listo: $(ls "$out"/*.sql | wc -l) archivos en $out"
