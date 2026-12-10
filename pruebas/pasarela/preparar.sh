#!/bin/bash
# Base "demo" para probar la app en local: simulación de Supabase, el esquema, la unidad ficticia
# con la misma configuración que el piloto y un hospital público ficticio.
set -e
cd "$(dirname "$0")"
DB=../../db
# La configuración del piloto no va en el repositorio: vive en la carpeta privada del proyecto.
PRIVADO=${PRIVADO:-/home/claude/turnos/privado}
P="psql -h /tmp -U postgres -v ON_ERROR_STOP=1 -q"
$P -c "drop database if exists demo with (force)" -c "create database demo" >/dev/null
sed 's/alter database turnos/alter database demo/' "$DB/pruebas/supabase_simulado.sql" | $P -d demo 2>&1 | grep -v wal_level || true
$P -d demo -f "$DB/esquema.sql" >/dev/null
$P -d demo -f demo.sql
$P -d demo -f demo-publico.sql
sed "s/'Juaneda Hospitales'/'Hospital de Prueba'/" "$PRIVADO/configuracion-miramar.sql" | $P -d demo
$P -d demo -Atc "select count(*) || ' personas, ' || (select count(*) from tipos_turno) || ' tipos, ' || (select count(*) from festivos) || ' festivos' from personas"
