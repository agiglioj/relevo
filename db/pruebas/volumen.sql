-- Volumen simulado para medir tiempos: un hospital de 10 unidades, 300 personas y un año de guardias (36.500 turnos).
-- Corre después de pruebas.sql, como superusuario.
\set ON_ERROR_STOP on
insert into auth.users values ('00000000-0000-4000-8000-000000000020', 'f1@vol.test', now()), ('00000000-0000-4000-8000-000000000021', 'dir@vol.test', now());
insert into public.entidades (nombre) values ('Volumen') returning id as ent \gset
insert into public.nodos (entidad_id, nombre, tipo, zona_horaria) values (:'ent', 'Hospital', 'centro', 'Europe/Madrid') returning id as raiz \gset
insert into public.nodos (entidad_id, padre_id, nombre, tipo) select :'ent', :'raiz', 'Unidad ' || g, 'unidad' from generate_series(1, 10) g;
insert into public.estamentos (entidad_id, nombre) values (:'ent', 'Medicina') returning id as med \gset
insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos) values (:'ent', :'raiz', :'med', 'G24', 'Guardia', '08:00', 1440) returning id as tt \gset
create temp table u as select id, row_number() over (order by nombre) as k from public.nodos where entidad_id = :'ent' and padre_id is not null;
insert into public.personas (entidad_id, nombre, apellidos) select :'ent', 'P' || g, 'Volumen' from generate_series(1, 300) g;
create temp table pp as select id, row_number() over (order by created_at, id) as i from public.personas where entidad_id = :'ent';
insert into public.contratos (entidad_id, persona_id, nodo_id, estamento_id, jornada_minutos, vigente_desde)
  select :'ent', pp.id, u.id, :'med', 96000, '2026-01-01' from pp join u on u.k = 1 + (pp.i - 1) % 10;
insert into public.reglas (entidad_id, clave, nodo_id, estamento_id, valores, dureza) values
  (:'ent', 'descanso_entre_turnos', :'raiz', :'med', '{"minutos": 720}', 'relativa'),
  (:'ent', 'trabajo_continuo', :'raiz', :'med', '{"minutos": 1440}', 'absoluta');
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado)
  select :'ent', k.nodo_id, :'med', :'tt', pp.id,
         (date '2027-01-01' + d + time '08:00') at time zone 'Europe/Madrid',
         (date '2027-01-01' + d + 1 + time '08:00') at time zone 'Europe/Madrid', 'publicado'
  from pp join public.contratos k on k.persona_id = pp.id
  cross join generate_series(0, 364) d
  where (d + pp.i) % 3 = 0;
update public.personas set usuario_id = '00000000-0000-4000-8000-000000000020' where id = (select id from pp where i = 1);
update public.personas set usuario_id = '00000000-0000-4000-8000-000000000021' where id = (select id from pp where i = 2);
insert into public.cargos (entidad_id, persona_id, nodo_id, rol) select :'ent', id, :'raiz', 'director' from pp where i = 2;
analyze;
select count(*) as turnos from public.turnos where entidad_id = :'ent' \gset
\echo turnos generados: :turnos
