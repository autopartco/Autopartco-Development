#!/usr/bin/env bash
# Copia los esquemas de la app de autopartco-dev (us-west-2) al proyecto nuevo (us-east-1) y compara origen y destino.
# T2 (ensayo, sin cortar el servicio) y paso 2 de T5 (corte) de docs/backlog/PLAN-migracion-us-east-1.md.
# Lo ejecuta la persona, no un agente:
#
#   read -rs SRC_DB_URL && export SRC_DB_URL && read -rs DST_DB_URL && export DST_DB_URL && bash tools/migration/copy-database.sh
#
# Pega en cada `read` la URL «Session pooler» (IPv4) del panel de cada proyecto: origen primero, destino después.
# No quedan en el historial ni en los argumentos de ningún proceso. Si la contraseña lleva # / @ : escríbelos %23 %2F %40 %3A.
#
# Si el destino ya tiene datos de la app (segundo ensayo o corte), aborta salvo con RESET=1, que borra en el DESTINO
# los esquemas de la app y deja `public` vacío antes de restaurar. Nunca escribe en el origen.
# El volcado queda en una carpeta temporal fuera del repo y se borra al terminar.
set -euo pipefail

: "${SRC_DB_URL:?Define SRC_DB_URL (Session pooler de autopartco-dev)}"
: "${DST_DB_URL:?Define DST_DB_URL (Session pooler del proyecto us-east-1)}"
[ "$SRC_DB_URL" != "$DST_DB_URL" ] || { echo "Origen y destino son la misma URL" >&2; exit 1; }

image="postgres:17-alpine"
schemas=(public tracking analytics ml privacy autopartco_quality supabase_migrations)
work="$(mktemp -d)"
trap 'rm -rf "${work:?}"' EXIT
export SRC="$SRC_DB_URL" DST="$DST_DB_URL"
# Git Bash (Windows): ruta del host en formato Windows y sin reescritura de /work en los argumentos de docker.
host_work="$work"
if command -v cygpath >/dev/null 2>&1; then host_work="$(cygpath -w "$work")"; export MSYS_NO_PATHCONV=1; fi

# `-e SRC -e DST` sin valor: Docker hereda las variables y las URL no aparecen en ninguna línea de comandos.
pg() {
  docker run --rm -i -e SRC -e DST -e PGCONNECT_TIMEOUT=20 -v "$host_work:/work" "$image" sh -c "$1"
}
psql_on() { # psql_on SRC|DST  (SQL por stdin)
  pg "psql -X -q -At -v ON_ERROR_STOP=1 \"\$$1\""
}
log() { printf '[%s] %s\n' "$(date +%H:%M:%S)" "$*"; }

log "Comprobando conexiones"
echo 'select 1' | psql_on SRC >/dev/null
echo 'select 1' | psql_on DST >/dev/null

app_list="$(printf "'%s'," "${schemas[@]}")"; app_list="${app_list%,}"
existing="$(psql_on DST <<SQL
select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ($app_list) and c.relkind in ('r','p');
SQL
)"
if [ "$existing" != 0 ]; then
  [ "${RESET:-}" = 1 ] || { echo "El destino ya tiene $existing tablas de la app. Repite con RESET=1 para borrarlas." >&2; exit 1; }
  log "RESET=1: borrando en el destino los esquemas de la app"
  drops=""; for s in "${schemas[@]}"; do [ "$s" = public ] || drops+="drop schema if exists $s cascade; "; done
  psql_on DST <<SQL
$drops
drop schema public cascade;
create schema public;
grant usage on schema public to anon, authenticated, service_role;
grant all on schema public to postgres;
SQL
fi

log "1/5 Extensiones en el destino"
psql_on DST <<'SQL'
create schema if not exists extensions;
create extension if not exists "uuid-ossp" schema extensions;
create extension if not exists pgcrypto schema extensions;
create extension if not exists pg_trgm schema extensions;
create extension if not exists unaccent schema extensions;
create extension if not exists pg_stat_statements schema extensions;
SQL

log "2/5 Volcado del origen (formato custom)"
nflags=""; for s in "${schemas[@]}"; do nflags+=" -n $s"; done
pg "pg_dump -Fc --no-owner $nflags -f /work/app.dump \"\$SRC\""
log "   $(du -h "$work/app.dump" | cut -f1)"

log "3/5 Restauración en el destino (4 hilos)"
# `public` ya existe en el destino: se omite su CREATE SCHEMA y su COMMENT; se conservan sus GRANT.
pg "pg_restore -l /work/app.dump | grep -vE ' SCHEMA - public | COMMENT - SCHEMA public ' > /work/toc.list"
set +e
pg "pg_restore --no-owner -j 4 -L /work/toc.list -d \"\$DST\" /work/app.dump" 2> "$work/restore.log"
set -e
errors="$(grep -c '^pg_restore: error' "$work/restore.log" || true)"
if [ "$errors" != 0 ]; then
  log "   pg_restore informó $errors errores:"
  grep '^pg_restore: error' "$work/restore.log" | cut -c1-220 | sort | uniq -c | head -40
fi

log "4/5 ANALYZE en el destino"
echo 'analyze;' | psql_on DST

log "5/5 Comparando origen y destino"
compare_sql="$(cat <<SQL
select 'rows ' || n.nspname || '.' || c.relname || ' ' ||
  (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ($app_list) and c.relkind in ('r','p')
union all select 'indexes ' || schemaname || ' ' || count(*) from pg_indexes where schemaname in ($app_list) group by schemaname
union all select 'policies ' || schemaname || ' ' || count(*) from pg_policies where schemaname in ($app_list) group by schemaname
union all select 'functions ' || n.nspname || ' ' || count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ($app_list) group by n.nspname
union all select 'triggers ' || n.nspname || ' ' || count(*) from pg_trigger t join pg_class c on c.oid = t.tgrelid
  join pg_namespace n on n.oid = c.relnamespace where not t.tgisinternal and n.nspname in ($app_list) group by n.nspname
union all select 'rls ' || n.nspname || '.' || c.relname || ' ' || c.relrowsecurity from pg_class c
  join pg_namespace n on n.oid = c.relnamespace where n.nspname in ($app_list) and c.relkind in ('r','p')
union all select 'sequence ' || schemaname || '.' || sequencename || ' ' || coalesce(last_value::text, 'null')
  from pg_sequences where schemaname in ($app_list)
union all select 'grants ' || table_schema || ' ' || grantee || ' ' || count(*) from information_schema.role_table_grants
  where table_schema in ($app_list) and grantee in ('anon', 'authenticated', 'service_role') group by table_schema, grantee
order by 1;
SQL
)"
echo "$compare_sql" | psql_on SRC > "$work/src.txt"
echo "$compare_sql" | psql_on DST > "$work/dst.txt"
tables="$(grep -c '^rows ' "$work/src.txt" || true)"
if diff "$work/src.txt" "$work/dst.txt" > "$work/diff.txt"; then
  log "OK: $tables tablas con el mismo número de filas; índices, políticas, funciones, triggers, RLS, secuencias y grants iguales."
else
  log "DIFERENCIAS (< origen, > destino):"
  cut -c1-200 "$work/diff.txt" | head -80
  exit 1
fi
