#!/bin/bash
# Dos jefes aprueban a la vez dos traspasos que dejarían a la misma persona con dos turnos que se cruzan.
# Corre después de correr.sh (usa la base que deja). Debe entrar uno y rechazarse el otro.
cd "$(dirname "$0")/.."
export PGHOST="${PGHOST:-/tmp}" PGUSER="${PGUSER:-postgres}"
P="psql -d turnos -v ON_ERROR_STOP=1 -q -At"
$P -o /dev/null -f pruebas/concurrencia.sql || exit 1
read S_A S_B <<< $($P -F' ' -c "select s_a, s_b from prueba.ids")
CLAIMS='{"sub":"00000000-0000-4000-8000-00000000000f"}'
( $P -c "begin" -c "set role authenticated" -c "select set_config('request.jwt.claims','$CLAIMS',true)" \
     -c "select 'sesión 1: ' || public.resolver_solicitud('$S_A', true)" -c "select pg_sleep(3)" -c "commit" 2>&1 \
  | grep "sesión" > /tmp/s1.txt ) &
sleep 0.5
T0=$(date +%s.%N)
$P -c "begin" -c "set role authenticated" -c "select set_config('request.jwt.claims','$CLAIMS',true)" \
   -c "select 'sesión 2: ' || public.resolver_solicitud('$S_B', true)" -c "commit" 2>&1 | grep -E "sesión|ERROR" | sed 's/^psql:[^ ]* //' > /tmp/s2.txt
T1=$(date +%s.%N); wait
cat /tmp/s1.txt; sed 's/^ERROR:  /sesión 2: rechazada: /' /tmp/s2.txt
echo "la sesión 2 esperó $(python3 -c "print(round($T1-$T0,1))") s"
$P -c "select 'resultado: ' || string_agg(format('%s=%s', case when t.id = i.t_a then 'turno A' else 'turno B' end, public._nombre(t.persona_id)), ', ' order by t.inicio) from public.turnos t, prueba.ids i where t.id in (i.t_a, i.t_b)"
