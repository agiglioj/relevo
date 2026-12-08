#!/bin/bash
# Comprueba que las migraciones, aplicadas en orden sobre una base vacía, dejan exactamente lo que
# define esquema.sql: tablas, restricciones, índices, funciones, políticas, disparadores, vistas,
# comentarios, permisos y tiempo real (herramientas/huella.sql). Si esquema.sql cambia sin su
# migración, o una migración no hace lo que dice, sale con error y enseña qué parte difiere.
# Conexión como en pruebas/correr.sh (PGHOST, PGPORT, PGUSER, PGPASSWORD).
set -o pipefail
cd "$(dirname "$0")/.."
export PGHOST="${PGHOST:-/tmp}" PGUSER="${PGUSER:-postgres}"
export PGOPTIONS="-c search_path=public,extensions -c client_min_messages=warning"
P="psql -v ON_ERROR_STOP=1 -q"
for b in historia esquema; do
  $P -d postgres -c "drop database if exists comprobar_$b" -c "create database comprobar_$b" >/dev/null || exit 1
  $P -d "comprobar_$b" -f pruebas/supabase_simulado.sql >/dev/null 2>&1 || exit 1
done
CRON=$($P -At -d postgres -c "select count(*) from pg_available_extensions where name = 'pg_cron'")
for m in migraciones/*.sql; do
  # La tarea programada solo existe en Supabase; no toca el esquema public.
  if [ "$CRON" = "0" ] && grep -qiE "^\s*create extension[^;]*pg_cron" "$m"; then echo "Sin pg_cron aquí: se salta $m"; continue; fi
  $P -d comprobar_historia -f "$m" >/dev/null || { echo "Falló la migración $m"; exit 1; }
done
$P -d comprobar_esquema -f esquema.sql >/dev/null || { echo "Falló esquema.sql"; exit 1; }
if diff <($P -At -d comprobar_historia -f herramientas/huella.sql) <($P -At -d comprobar_esquema -f herramientas/huella.sql); then
  echo "Las $(ls migraciones/*.sql | wc -l) migraciones dejan lo mismo que esquema.sql."
else
  echo "Las migraciones y esquema.sql no coinciden (arriba, la parte que difiere: < migraciones, > esquema.sql)."
  exit 1
fi
