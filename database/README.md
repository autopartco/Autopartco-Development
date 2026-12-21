# database

El esquema de Autopartco vive en Supabase (proyecto Production, `jtzysdjircncvodgqaht`). Los cambios de SQL se aplican
allí, nunca aquí: este directorio no contiene migraciones.

- `schema.sql`: volcado **generado** de la estructura (`pg_dump --schema-only` de los esquemas de la app). No se edita a
  mano; se regenera con `tools/local/dump-schema.sh` después de cada cambio en Supabase y se versiona para revisar
  diferencias en los PR.
- La BD local (`tools/local/`) y las pruebas (`backend/src/test/resources/db/core-schema.sql`) no dependen de este
  archivo.

Lo anterior (`init.sql`, `migrations/`, `seeds/`, `scripts/`) se retiró en D7 (`PLAN-saneamiento-v3.md`) y sigue en el
tag `historico/database-sql-v2`.
