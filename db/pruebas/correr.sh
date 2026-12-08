#!/bin/bash
# Recrea la base de prueba, carga la simulación de Supabase y el esquema, y corre las pruebas.
# Conexión por las variables de psql: PGHOST (por defecto el socket de /tmp), PGPORT, PGUSER
# (por defecto postgres) y PGPASSWORD si hace falta. Sale con error si falla cualquier prueba.
set -o pipefail
cd "$(dirname "$0")/.."
export PGHOST="${PGHOST:-/tmp}" PGUSER="${PGUSER:-postgres}"
export PGOPTIONS="${PGOPTIONS:--c search_path=public,extensions}"
P="psql -v ON_ERROR_STOP=1 -q"
$P -d postgres -c "drop database if exists turnos" -c "create database turnos" >/dev/null || exit 1
$P -d turnos -f pruebas/supabase_simulado.sql 2>&1 | { grep -v -e wal_level -e "Set wal_level" || true; } || exit 1
$P -d turnos -f esquema.sql || exit 1
$P -d turnos -o /dev/null -f pruebas/pruebas.sql 2>&1 | sed -e 's/^psql:[^ ]*: //' -e 's/^NOTICE:  //'
