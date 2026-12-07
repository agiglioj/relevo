#!/bin/bash
# Base "demo" para probar la app en local: simulación de Supabase, el esquema, la unidad ficticia
# y la misma configuración que el piloto.
set -e
cd "$(dirname "$0")"
TURNOS=${TURNOS:-/home/claude/turnos}
P="psql -h /tmp -U postgres -v ON_ERROR_STOP=1 -q"
$P -c "drop database if exists demo with (force)" -c "create database demo" >/dev/null
sed 's/alter database turnos/alter database demo/' "$TURNOS/pruebas/supabase_simulado.sql" | $P -d demo 2>&1 | grep -v wal_level || true
$P -d demo -f "$TURNOS/esquema.sql" >/dev/null
$P -d demo -f demo.sql
sed "s/'Juaneda Hospitales'/'Hospital de Prueba'/" "$TURNOS/privado/configuracion-miramar.sql" | $P -d demo
$P -d demo -Atc "select count(*) || ' personas, ' || (select count(*) from tipos_turno) || ' tipos, ' || (select count(*) from festivos) || ' festivos' from personas"
