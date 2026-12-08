-- Preparación: dos traspasos a la misma persona, con turnos que se cruzan, ambos esperando al jefe.
-- Corre después de pruebas.sql (usa la organización de Olga, que queda en la base).
\set ON_ERROR_STOP on
\set u_olga '00000000-0000-4000-8000-00000000000f'
\set u_pablo '00000000-0000-4000-8000-000000000010'
\set u_quique '00000000-0000-4000-8000-000000000011'
insert into auth.users (id, email, email_confirmed_at) values (:'u_pablo', 'pablo@otra.test', now()), (:'u_quique', 'quique@otra.test', now());
select set_config('request.jwt.claims', json_build_object('sub', :'u_olga')::text, false) \gset x_
set role authenticated;
select e.id as ent, n.id as raiz, p.id as p_olga from public.entidades e join public.nodos n on n.entidad_id = e.id and n.padre_id is null join public.personas p on p.entidad_id = e.id \gset
insert into public.estamentos (entidad_id, nombre) values (:'ent', 'Medicina') returning id as med \gset
select public.invitar_persona(:'raiz', :'med', 'Olga', 'Externa', 'olga@otra.test') \gset x_
select public.invitar_persona(:'raiz', :'med', 'Pablo', 'Prueba', 'pablo@otra.test') as p_pablo \gset
select public.invitar_persona(:'raiz', :'med', 'Quique', 'Prueba', 'quique@otra.test') as p_quique \gset
insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos) values (:'ent', :'raiz', :'med', 'M', 'Mañana', '08:00', 420) returning id as tt \gset
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'ent', :'raiz', :'med', :'tt', :'p_olga', (current_date + 30 + time '08:00') at time zone 'Europe/Madrid', (current_date + 30 + time '15:00') at time zone 'Europe/Madrid') returning id as t_a \gset
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'ent', :'raiz', :'med', :'tt', :'p_quique', (current_date + 30 + time '10:00') at time zone 'Europe/Madrid', (current_date + 30 + time '17:00') at time zone 'Europe/Madrid') returning id as t_b \gset
select public.publicar_turnos(:'raiz', :'med', current_date, current_date + 60) \gset x_
select set_config('request.jwt.claims', json_build_object('sub', :'u_pablo')::text, false) \gset x_
select public.vincular_cuenta() \gset x_
select set_config('request.jwt.claims', json_build_object('sub', :'u_quique')::text, false) \gset x_
select public.vincular_cuenta() \gset x_
select public.proponer_traspaso(:'t_b', :'p_pablo') as s_b \gset
select set_config('request.jwt.claims', json_build_object('sub', :'u_olga')::text, false) \gset x_
select public.proponer_traspaso(:'t_a', :'p_pablo') as s_a \gset
select set_config('request.jwt.claims', json_build_object('sub', :'u_pablo')::text, false) \gset x_
select public.responder_solicitud(:'s_a', true) \gset x_
select public.responder_solicitud(:'s_b', true) \gset x_
reset role;
create table prueba.ids as select :'s_a'::uuid as s_a, :'s_b'::uuid as s_b, :'p_pablo'::uuid as p_pablo, :'t_a'::uuid as t_a, :'t_b'::uuid as t_b;
