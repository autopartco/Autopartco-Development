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
# Limpia lo que añade la terminal al pegar (marcas de pegado, espacios, \r) y exige una URL postgres://.
clean_url() { printf '%s' "$1" | sed -e $'s/\e\\[20[01]~//g' -e 's/[[:space:]]//g'; }
SRC_DB_URL="$(clean_url "$SRC_DB_URL")"; DST_DB_URL="$(clean_url "$DST_DB_URL")"
for v in SRC_DB_URL DST_DB_URL; do
  case "${!v}" in
    postgres://*@*|postgresql://*@*) ;;
    *) echo "$v no es una URL postgresql://usuario:clave@host:5432/postgres (¿se pegó otra cosa?)" >&2; exit 1 ;;
  esac
done
[ "$SRC_DB_URL" != "$DST_DB_URL" ] || { echo "Origen y destino son la misma URL" >&2; exit 1; }
host_of() { printf '%s' "${1##*@}" | cut -d/ -f1; }
echo "Origen:  $(host_of "$SRC_DB_URL")  usuario $(printf '%s' "$SRC_DB_URL" | sed -E 's#^[a-z]+://([^:]+):.*#\1#')"
echo "Destino: $(host_of "$DST_DB_URL")  usuario $(printf '%s' "$DST_DB_URL" | sed -E 's#^[a-z]+://([^:]+):.*#\1#')"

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

log "1/5 Extensiones y roles de la app en el destino"
# Roles de V202610151080__database_roles: NOLOGIN y sin contraseña; los GRANT del volcado los nombran.
psql_on DST <<'SQL'
do $$
declare r text;
begin
  foreach r in array array['autopartco_migrator', 'autopartco_app', 'autopartco_analyst', 'autopartco_ml'] loop
    if not exists (select 1 from pg_roles where rolname = r) then
      execute format('create role %I nologin nosuperuser nocreatedb nocreaterole noinherit', r);
    end if;
  end loop;
  execute format('grant connect on database %I to autopartco_app, autopartco_analyst, autopartco_ml, autopartco_migrator',
                 current_database());
end $$;
alter role autopartco_ml inherit;
grant autopartco_analyst to autopartco_ml;
grant autopartco_migrator to current_user;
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
# `public` ya existe en el destino: se omite su CREATE SCHEMA y su COMMENT.
# Los permisos van aparte: Supabase da por defecto permisos a anon/authenticated/service_role sobre todo objeto nuevo,
# y pg_dump solo escribe los GRANT respecto al estado inicial del objeto. Se quitan esos permisos implícitos y luego
# se aplican exactamente los del origen.
pg "pg_restore -l /work/app.dump | grep -vE ' SCHEMA - public | COMMENT - SCHEMA public ' > /work/all.list"
grep -E '^[0-9]+; [0-9]+ [0-9]+ (ACL|DEFAULT ACL) ' "$work/all.list" > "$work/acl.list" || true
grep -vE '^[0-9]+; [0-9]+ [0-9]+ (ACL|DEFAULT ACL) ' "$work/all.list" > "$work/objects.list"
set +e
pg "pg_restore --no-owner -j 4 -L /work/objects.list -d \"\$DST\" /work/app.dump" 2> "$work/restore.log"
psql_on DST <<SQL
select format('revoke all on all %s in schema %I from anon, authenticated, service_role', k, nspname)
from pg_namespace cross join unnest(array['tables', 'sequences', 'functions']) k where nspname in ($app_list) \\gexec
SQL
pg "pg_restore --no-owner -L /work/acl.list -d \"\$DST\" /work/app.dump" 2>> "$work/restore.log"
set -e
errors="$(grep -c '^pg_restore: error' "$work/restore.log" || true)"
if [ "$errors" != 0 ]; then
  log "   pg_restore informó $errors errores (error y sentencia):"
  grep -A1 '^pg_restore: error' "$work/restore.log" | grep -vE '^--$' | cut -c1-160 | paste - - | sort | uniq -c | head -40
fi

# T4: URLs absolutas de Storage guardadas en datos. Los refs salen del usuario del pooler (postgres.<ref>).
ref_of() { printf '%s' "$1" | sed -nE 's#^[a-z]+://postgres\.([a-z0-9]{20}):.*#\1#p'; }
src_ref="$(ref_of "$SRC_DB_URL")"; dst_ref="$(ref_of "$DST_DB_URL")"
if [ -n "$src_ref" ] && [ -n "$dst_ref" ]; then
  log "   URLs de Storage: $src_ref -> $dst_ref"
  psql_on DST <<SQL
update public.store_services set image_url = replace(image_url, '$src_ref.supabase.co', '$dst_ref.supabase.co')
where image_url like '%$src_ref.supabase.co%';
select '   store_services.image_url con el ref viejo: ' || count(*) from public.store_services where image_url like '%$src_ref%';
SQL
fi

log "4/5 ANALYZE en el destino"
psql_on DST <<SQL
select format('analyze %I.%I', n.nspname, c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname in ($app_list) and c.relkind in ('r','p','m') \\gexec
SQL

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
  where table_schema in ($app_list) and (grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC') or grantee like 'autopartco%')
  group by table_schema, grantee
union all select 'routine-grants ' || routine_schema || ' ' || grantee || ' ' || count(*) from information_schema.routine_privileges
  where routine_schema in ($app_list) and (grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC') or grantee like 'autopartco%')
  group by routine_schema, grantee
union all select 'role ' || rolname || ' login=' || rolcanlogin || ' inherit=' || rolinherit from pg_roles where rolname like 'autopartco%'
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
