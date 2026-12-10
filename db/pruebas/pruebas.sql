-- Pruebas de esquema.sql con varios usuarios, en un Postgres local que simula Supabase.
-- Uso: psql -v ON_ERROR_STOP=1 -o /dev/null -f pruebas.sql  (los resultados salen como NOTICE)
-- Personas ficticias: Ana (administradora y médica), Jorge (jefe de servicio),
-- Bea y Carlos (médicos), Dani (enfermería) y Olga (otra organización).

\set ON_ERROR_STOP on
set client_min_messages = notice;

create schema prueba;
grant usage on schema prueba to anon, authenticated, service_role;

create function prueba.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is not true then
    raise exception 'FALLA: %', p_msg;
  end if;
  raise notice 'ok  %', p_msg;
end $$;

create function prueba.error(p_sql text, p_patron text, p_msg text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlstate = p_patron or sqlerrm ilike '%' || p_patron || '%' then
      raise notice 'ok  % [%]', p_msg, sqlerrm;
      return;
    end if;
    raise exception 'FALLA: % -> otro error: % %', p_msg, sqlstate, sqlerrm;
  end;
  raise exception 'FALLA: % -> no dio error', p_msg;
end $$;

create function prueba.ver(p_etiqueta text, p_valor text) returns void language plpgsql as $$
begin
  raise notice '..  %: %', p_etiqueta, p_valor;
end $$;

grant execute on all functions in schema prueba to anon, authenticated, service_role;

\set u_ana   '00000000-0000-4000-8000-00000000000a'
\set u_jorge '00000000-0000-4000-8000-00000000000b'
\set u_bea   '00000000-0000-4000-8000-00000000000c'
\set u_carlos '00000000-0000-4000-8000-00000000000d'
\set u_dani  '00000000-0000-4000-8000-00000000000e'
\set u_olga  '00000000-0000-4000-8000-00000000000f'

insert into auth.users (id, email, email_confirmed_at) values
  (:'u_ana', 'ana@prueba.test', now()), (:'u_jorge', 'jorge@prueba.test', now()),
  (:'u_bea', 'bea@prueba.test', now()), (:'u_carlos', 'carlos@prueba.test', now()),
  (:'u_dani', 'dani@prueba.test', now()), (:'u_olga', 'olga@otra.test', now());

-- fechas futuras relativas a hoy (d1 cae en lunes para que los días de la semana sean fijos)
select (current_date + 14 + (8 - extract(isodow from current_date + 14)::int) % 7)::text as d1 \gset
select prueba.ver('d1 (lunes)', :'d1');

\echo '== 1. Alta de la organización'
-- La abre el servidor con la clave de servicio; con una sesión de la app no se puede.
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
set role authenticated;
select prueba.error('select public.crear_entidad(''Otra'', ''Europe/Madrid'', ''Otra'', ''centro'')',
  'permission denied', 'con una sesión de la app nadie abre una organización');
select prueba.error('insert into public.administradores (correo) values (''ana@prueba.test'')',
  'permission denied', 'ni se hace administradora de Relevo');
set role service_role;
select public.crear_entidad('Clínica de Prueba', 'Europe/Madrid', 'Clínica de Prueba', 'centro') as entidad \gset
select prueba.ok((select count(*) from public.escalones where entidad_id = :'entidad' and base and nombre = 'Funcionario') = 1,
  'el centro nace con el escalón de quien hace los turnos');
select prueba.error('insert into public.administradores (correo) values (''Ana@Prueba.test '')', '23514', 'el correo de la administración va limpio y en minúsculas');
insert into public.administradores (correo) values ('ana@prueba.test');
-- Ana tiene ficha en el centro desde antes, sin contrato; su cuenta se une a ella al entrar.
insert into public.personas (entidad_id, nombre, apellidos) values (:'entidad', 'Ana', 'Prueba Uno') returning id as p_ana0 \gset
insert into public.correos (entidad_id, persona_id, correo) values (:'entidad', :'p_ana0', 'ana@prueba.test');
set role authenticated;
select prueba.ok(public.vincular_cuenta() = 1, 'la administradora entra con su correo y su cuenta se une a su ficha');
select prueba.ok(public.es_administrador(:'entidad'), 'y administra Relevo');
select id as raiz from public.nodos where entidad_id = :'entidad' and padre_id is null \gset
insert into public.nodos (entidad_id, padre_id, nombre, tipo) values (:'entidad', :'raiz', 'UCI', 'unidad') returning id as uci \gset
insert into public.nodos (entidad_id, padre_id, nombre, tipo, zona_horaria) values (:'entidad', :'raiz', 'UCI Santiago', 'unidad', 'America/Santiago') returning id as scl \gset
select prueba.ok((select zona_horaria from public.nodos where id = :'uci') = 'Europe/Madrid', 'el nodo hijo hereda la zona horaria');
select prueba.ok((select nlevel(ruta) from public.nodos where id = :'uci') = 2, 'la ruta del nodo hijo tiene dos niveles');
select prueba.ok((select count(*) from public.ajustes) = 1, 'la raíz trae ajustes por defecto');
insert into public.estamentos (entidad_id, nombre) values (:'entidad', 'Medicina') returning id as med \gset
insert into public.estamentos (entidad_id, nombre) values (:'entidad', 'Enfermería') returning id as enf \gset
-- La escalera de este centro: director, jefe de servicio y coordinador de turnos, y quien hace los turnos.
insert into public.escalones (entidad_id, nombre, altura, capacidades)
  values (:'entidad', 'Director', 50, '{ver,cobertura}') returning id as esc_director \gset
insert into public.escalones (entidad_id, nombre, altura, reporta_a, capacidades)
  values (:'entidad', 'Jefe de servicio', 20, :'esc_director', '{ver,gestionar,configurar,validar,cobertura}') returning id as esc_jefe \gset
insert into public.escalones (entidad_id, nombre, altura, reporta_a, capacidades)
  values (:'entidad', 'Coordinador de turnos', 10, :'esc_jefe', '{ver,gestionar}') returning id as esc_coord \gset
update public.escalones set reporta_a = :'esc_coord' where entidad_id = :'entidad' and base;
select prueba.ok((select count(*) from public.escalones where entidad_id = :'entidad' and reporta_a is not null) = 3, 'cada escalón dice a quién reporta');
select prueba.error(format('update public.escalones set altura = 5 where id = %L', :'esc_jefe'), 'más alto',
  'un escalón no baja por debajo de quien le reporta');
select prueba.error(format('insert into public.escalones (entidad_id, nombre, altura, reporta_a) values (%L, %L, 60, %L)', :'entidad', 'Gerente', :'esc_director'),
  'más alto', 'ni reporta a uno más bajo');
select prueba.error(format('update public.escalones set capacidades = %L where entidad_id = %L and base', '{ver}', :'entidad'),
  '23514', 'el escalón de quien hace los turnos no da capacidades por sí mismo');
select prueba.error(format('insert into public.escalones (entidad_id, nombre, altura, capacidades) values (%L, %L, 15, %L)', :'entidad', 'Supervisora', '{ver,mandar}'),
  '23514', 'las capacidades son las cinco conocidas');
select public.invitar_persona(:'uci', :'med', 'Jorge', 'Prueba Jefe', 'jorge@prueba.test', 96000, 'ejercicio', current_date - 400) as p_jorge \gset
select public.invitar_persona(:'uci', :'med', 'Bea', 'Prueba Dos', 'bea@prueba.test', 96000, 'ejercicio', current_date - 400) as p_bea \gset
select public.invitar_persona(:'uci', :'med', 'Carlos', 'Prueba Tres', 'Carlos@Prueba.test', 96000, 'ejercicio', current_date - 400) as p_carlos \gset
select public.invitar_persona(:'uci', :'enf', 'Dani', 'Prueba Cuatro', 'dani@prueba.test', 96000, 'ejercicio', current_date - 400) as p_dani \gset
select public.invitar_persona(:'uci', :'med', 'Ana', 'Prueba Uno', 'ana@prueba.test', 96000, 'ejercicio', current_date - 400) as p_ana \gset
select prueba.ok(:'p_ana' = (select id from public.personas where usuario_id = :'u_ana'), 'invitar con un correo existente reutiliza a la persona');
insert into public.cargos (entidad_id, persona_id, nodo_id, escalon_id) values (:'entidad', :'p_jorge', :'uci', :'esc_jefe');
select prueba.error(format('insert into public.cargos (entidad_id, persona_id, nodo_id, escalon_id) values (%L, %L, %L, (select id from public.escalones where entidad_id = %L and base))',
  :'entidad', :'p_bea', :'uci', :'entidad'), 'lo da el contrato', 'el escalón de quien hace los turnos no se asigna como cargo');

\echo '== 2. Cada uno entra y se vincula por su correo'
-- Antes de crear una cuenta, Supabase Auth pregunta a la base (hook «Before User Created»).
reset role;
insert into public.administradores (correo) values ('raquel@prueba.test');
set role supabase_auth_admin;
select public.hook_antes_de_crear_usuario('{"user": {"email": " Bea@Prueba.TEST"}}') as h_si,
       public.hook_antes_de_crear_usuario('{"user": {"email": "Raquel@prueba.test"}}') as h_admin,
       public.hook_antes_de_crear_usuario('{"user": {"email": "nadie@prueba.test"}}') as h_no \gset
set role authenticated;
select prueba.ok(:'h_si'::jsonb = '{}'::jsonb, 'un correo dado de alta puede crear su cuenta');
select prueba.ok(:'h_admin'::jsonb = '{}'::jsonb, 'y el de la administración de Relevo, aunque no tenga ficha en ningún centro');
select prueba.ok((:'h_no'::jsonb -> 'error' ->> 'http_code') = '403' and (:'h_no'::jsonb -> 'error' ->> 'message') like '%no está dado de alta%',
  'uno que nadie dio de alta, no: la cuenta no se crea');
select prueba.error('select public.hook_antes_de_crear_usuario(''{}'')', 'permission denied', 'y desde la app no se puede llamar');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.ok(public.vincular_cuenta() = 1, 'Jorge queda vinculado');
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.ok(public.vincular_cuenta() = 1, 'Bea queda vinculada');
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select prueba.ok(public.vincular_cuenta() = 1, 'Carlos queda vinculado aunque su correo se cargó con mayúsculas');
select set_config('request.jwt.claims', json_build_object('sub', :'u_dani')::text, false) \gset x_
select prueba.ok(public.vincular_cuenta() = 1, 'Dani queda vinculada');

\echo '== 3. El jefe configura su unidad'
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos, cuenta_en_jornada)
  values (:'entidad', :'uci', :'med', 'G24', 'Guardia 24 h', '08:00', 1440, false) returning id as tt_g24 \gset
insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos)
  values (:'entidad', :'uci', :'med', 'M', 'Mañana', '08:00', 420) returning id as tt_m \gset
insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos)
  values (:'entidad', :'uci', :'med', 'T', 'Tarde', '15:00', 420) returning id as tt_t \gset
insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos, nocturno)
  values (:'entidad', :'uci', :'enf', 'N', 'Noche', '20:00', 720, true) returning id as tt_n \gset
select prueba.ok((select color from public.tipos_turno where id = :'tt_m') = 'gris', 'un tipo de turno nuevo queda en gris');
select prueba.error(format('update public.tipos_turno set color = %L where id = %L', '#FF0000', :'tt_m'),
  '23514', 'el color se elige de la paleta, no en hexadecimal');
update public.tipos_turno set color = 'ambar' where id = :'tt_m';
update public.tipos_turno set color = 'verde' where id = :'tt_t';
update public.tipos_turno set color = 'rosa' where id = :'tt_g24';
update public.tipos_turno set color = 'violeta' where id = :'tt_n';
select prueba.ok((select count(*) from public.tipos_turno where entidad_id = :'entidad' and color <> 'gris') = 4,
  'el jefe pinta sus tipos de turno con la paleta');
insert into public.reglas (entidad_id, clave, nodo_id, estamento_id, valores, dureza, compensable, fuente)
  values (:'entidad', 'descanso_entre_turnos', :'uci', :'med', '{"minutos": 720}', 'relativa', true, 'Norma de prueba');
insert into public.reglas (entidad_id, clave, nodo_id, estamento_id, valores, dureza, fuente)
  values (:'entidad', 'trabajo_continuo', :'uci', :'med', '{"minutos": 1440}', 'absoluta', 'Norma de prueba');
select prueba.error(format('insert into public.reglas (entidad_id, clave, nodo_id, valores, dureza) values (%L, %L, %L, %L, %L)',
  :'entidad', 'trabajo_continuo', :'uci', '{"minutos": "mucho"}', 'absoluta'), 'entero positivo', 'una regla con valores mal escritos se rechaza');
select prueba.ok((select count(*) from public.correos) = 5, 'el jefe ve los correos de su unidad');
select prueba.error(format('insert into public.cargos (entidad_id, persona_id, nodo_id, escalon_id) values (%L, %L, %L, %L)',
  :'entidad', :'p_jorge', :'raiz', :'esc_director'), 'row-level security', 'el jefe no puede darse un cargo más alto');
select prueba.error('insert into public.administradores (correo) values (''jorge@prueba.test'')', 'permission denied', 'ni hacerse administrador de Relevo');
update public.escalones set capacidades = '{ver}' where id = :'esc_jefe';
select prueba.ok((select capacidades from public.escalones where id = :'esc_jefe') = '{ver,gestionar,configurar,validar,cobertura}', 'la escalera la cambia la administración: su intento no cambia nada');

\echo '== 4. Borrador, publicación y quién ve qué'
-- Ana: G24 el lunes (X). Bea: G24 el miércoles (Y). Carlos: M el jueves.
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'uci', :'med', :'tt_g24', :'p_ana', (:'d1'::date + time '08:00') at time zone 'Europe/Madrid', (:'d1'::date + 1 + time '08:00') at time zone 'Europe/Madrid')
  returning id as t_x \gset
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'uci', :'med', :'tt_g24', :'p_bea', (:'d1'::date + 2 + time '08:00') at time zone 'Europe/Madrid', (:'d1'::date + 3 + time '08:00') at time zone 'Europe/Madrid')
  returning id as t_y \gset
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'uci', :'med', :'tt_m', :'p_carlos', (:'d1'::date + 3 + time '08:00') at time zone 'Europe/Madrid', (:'d1'::date + 3 + time '15:00') at time zone 'Europe/Madrid')
  returning id as t_c_jue \gset
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'uci', :'enf', :'tt_n', :'p_dani', (:'d1'::date + time '20:00') at time zone 'Europe/Madrid', (:'d1'::date + 1 + time '08:00') at time zone 'Europe/Madrid');
select prueba.error(format('insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values (%L,%L,%L,%L,%L,%L,%L)',
  :'entidad', :'uci', :'med', :'tt_m', :'p_ana', (:'d1'::date + time '10:00') at time zone 'Europe/Madrid', (:'d1'::date + time '12:00') at time zone 'Europe/Madrid'),
  'turnos_sin_solape', 'dos turnos de la misma persona no se pueden cruzar');
select prueba.error(format('insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values (%L,%L,%L,%L,%L,%L,%L)',
  :'entidad', :'uci', :'med', :'tt_n', :'p_ana', (:'d1'::date + 9 + time '20:00') at time zone 'Europe/Madrid', (:'d1'::date + 10 + time '08:00') at time zone 'Europe/Madrid'),
  'no corresponde', 'un tipo de turno de enfermería no vale para medicina');

\echo '== 4b. Perfiles: con cuál se trabaja y qué deja ver cada uno'
-- La app manda el perfil elegido en la cabecera x-relevo-perfil; aquí se simula con request.headers.
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select prueba.ok((select count(*) from public.mis_perfiles()) = 3, 'Ana tiene la administración en las dos unidades del centro y su trabajo de médica');
select prueba.ok((select string_agg(distinct p.tipo || '/' || p.escalon, ',') from public.mis_perfiles() p) = 'administracion/Administración,trabajo/Funcionario',
  'como administración y como quien hace los turnos');
select prueba.ok((select clave from public.mis_perfiles() where tipo = 'trabajo') = 'u:' || :'uci' || ':' || :'med', 'su trabajo es la UCI de medicina');
select prueba.ok((select count(*) from public.turnos) = 4, 'sin perfil, Ana ve los borradores: administra Relevo');
select set_config('request.headers', json_build_object('x-relevo-perfil', 'u:' || :'uci' || ':' || :'med')::text, false) \gset x_
select prueba.ok((select count(*) from public.turnos) = 0, 'con el perfil de médica no ve los borradores, como cualquier médico de la unidad');
select prueba.ok(not public.puede('gestionar', :'uci', :'med') and not public.es_administrador(:'entidad'), 'ni gestiona ni administra');
select prueba.error(format('insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, inicio, fin) values (%L,%L,%L,%L,%L,%L)',
  :'entidad', :'uci', :'med', :'tt_m', now() + interval '70 days', now() + interval '70 days 7 hours'), 'row-level security', 'ni crea turnos');
select prueba.ok((select count(*) from public.mis_perfiles()) = 3, 'el selector sigue ofreciéndole todos sus perfiles');
select set_config('request.headers', json_build_object('x-relevo-perfil', 'admin')::text, false) \gset x_
select prueba.ok((select count(*) from public.turnos) = 4 and public.puede('validar', :'uci', :'med'), 'con el de administración vuelve a verlo y a poder todo');
select set_config('request.headers', json_build_object('x-relevo-perfil', 'lo-que-sea')::text, false) \gset x_
select prueba.ok((select count(*) from public.turnos) = 0 and not public.puede('ver', :'uci', :'med'), 'un perfil que no existe no deja nada');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select set_config('request.headers', json_build_object('x-relevo-perfil', 'admin')::text, false) \gset x_
select prueba.ok((select count(*) from public.turnos) = 0 and not public.es_administrador(:'entidad'), 'pedir el perfil de administración no lo da a quien no lo tiene');
select set_config('request.headers', json_build_object('x-relevo-perfil', 'c:' || :'raiz')::text, false) \gset x_
select prueba.ok(not public.puede('gestionar', :'uci', :'med'), 'ni un cargo en un lugar donde no lo tiene');
select set_config('request.headers', json_build_object('x-relevo-perfil', 'u:' || :'uci' || ':' || :'med')::text, false) \gset x_
select prueba.ok((select count(*) from public.turnos) = 4 and public.puede('gestionar', :'uci', :'enf'), 'Jorge trabaja como jefe de la UCI, que también cubre enfermería');
select set_config('request.headers', '', false) \gset x_
select prueba.ok((select string_agg(p.tipo || '/' || p.escalon || '/' || p.estamento, ',' order by p.estamento) from public.mis_perfiles() p)
  = 'cargo/Jefe de servicio/Enfermería,trabajo/Jefe de servicio/Medicina',
  'Jorge entra como jefe en su unidad de medicina, y la de enfermería le sale aparte porque no trabaja en ella');
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.ok((select count(*) from public.mis_perfiles()) = 1, 'Bea tiene un solo perfil');

select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.ok((select count(*) from public.turnos) = 0, 'Bea no ve borradores');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.ok(public.publicar_turnos(:'uci', :'med', :'d1'::date, :'d1'::date + 30) = 3, 'el jefe publica los 3 turnos de medicina');
select prueba.ok(public.publicar_turnos(:'uci', :'enf', :'d1'::date, :'d1'::date + 30) = 1, 'y el de enfermería');
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.ok((select count(*) from public.turnos) = 4, 'Bea ve el cuadrante publicado de su unidad con todos los estamentos');
select prueba.ok((select count(*) from public.avisos where tipo = 'cuadrante') = 1, 'a Bea le llegó el aviso de publicación');
select prueba.ok((select count(*) from public.correos) = 1, 'Bea solo ve su propio correo');
select prueba.ok((select count(*) from public.personas) = 5, 'Bea ve los nombres de su organización');
select prueba.error(format('insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values (%L,%L,%L,%L,%L,%L,%L)',
  :'entidad', :'uci', :'med', :'tt_m', :'p_bea', now() + interval '60 days', now() + interval '60 days 7 hours'),
  'row-level security', 'Bea no puede crear turnos');
update public.turnos set persona_id = :'p_bea' where id = :'t_x';
select prueba.ok((select persona_id from public.turnos where id = :'t_x') = :'p_ana'::uuid, 'Bea no puede tocar un turno publicado de otra persona');
select set_config('request.jwt.claims', json_build_object('sub', :'u_dani')::text, false) \gset x_
select prueba.ok((select count(*) from public.turnos where estamento_id = :'med') = 3, 'Dani (enfermería) ve quién está de guardia en medicina');

\echo '== 5. Permuta con aprobación'
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select public.proponer_permuta(:'t_x', :'t_y', 'Te cambio el lunes por el miércoles') as s_permuta \gset
select prueba.error(format('select public.proponer_traspaso(%L, %L)', :'t_x', :'p_carlos'), 'pendiente', 'una sola solicitud pendiente por turno');
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select prueba.ok((select count(*) from public.solicitudes) = 0, 'Carlos no ve una permuta ajena');
select prueba.error(format('select public.responder_solicitud(%L, true)', :'s_permuta'), 'nada que responder', 'Carlos no puede responderla');
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.ok((select count(*) from public.avisos where tipo = 'permuta') = 1, 'a Bea le llega la propuesta');
select prueba.ok(public.responder_solicitud(:'s_permuta', true) = 'pendiente_jefe', 'Bea acepta y pasa al jefe');
select prueba.error(format('select public.responder_solicitud(%L, true)', :'s_permuta'), 'ya no espera', 'no se puede responder dos veces');
select prueba.error(format('select public.resolver_solicitud(%L, true)', :'s_permuta'), 'permiso', 'Bea no puede aprobarla');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.ok(jsonb_array_length(public.simular_solicitud(:'s_permuta')) = 0, 'la simulación no ve reglas incumplidas');
select prueba.ok(public.resolver_solicitud(:'s_permuta', true) = 'aprobada', 'el jefe aprueba');
select prueba.ok((select persona_id from public.turnos where id = :'t_x') = :'p_bea'::uuid
             and (select persona_id from public.turnos where id = :'t_y') = :'p_ana'::uuid, 'los turnos quedan intercambiados');
select prueba.ok((select origen from public.turnos where id = :'t_x') = 'permuta', 'el turno queda marcado como permuta');
select prueba.ok((select count(*) from public.cambios where tabla = 'turnos' and fila_id = :'t_x') >= 3, 'el registro de cambios guarda la historia del turno');

\echo '== 6. Reglas: absoluta bloquea; relativa exige motivo y queda registrada'
-- Ana tiene ahora la G24 del miércoles (Y), que termina el jueves 08:00, y Carlos entra el jueves 08:00.
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select public.proponer_traspaso(:'t_y', :'p_carlos') as s_abs \gset
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select prueba.ok(public.responder_solicitud(:'s_abs', true) = 'pendiente_jefe', 'Carlos acepta la guardia');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.ok(public.simular_solicitud(:'s_abs') -> 0 ->> 'dureza' = 'absoluta', 'la simulación avisa de la regla absoluta');
select prueba.error(format('select public.resolver_solicitud(%L, true, %L, true)', :'s_abs', 'Lo fuerzo'), 'RG001', 'una regla absoluta no se fuerza: 31 h seguidas');
select prueba.ok(public.resolver_solicitud(:'s_abs', false, 'Serían 31 horas seguidas') = 'rechazada', 'el jefe la rechaza');
select prueba.ok((select persona_id from public.turnos where id = :'t_y') = :'p_ana'::uuid, 'el turno sigue siendo de Ana');
-- Tarde de Carlos el sábado y mañana de Ana el domingo: si Carlos se queda la mañana, descansa 10 h.
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'uci', :'med', :'tt_t', :'p_carlos', (:'d1'::date + 5 + time '15:00') at time zone 'Europe/Madrid', (:'d1'::date + 5 + time '22:00') at time zone 'Europe/Madrid');
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'uci', :'med', :'tt_m', :'p_ana', (:'d1'::date + 6 + time '08:00') at time zone 'Europe/Madrid', (:'d1'::date + 6 + time '15:00') at time zone 'Europe/Madrid')
  returning id as t_ana_dom \gset
select prueba.ok(public.publicar_turnos(:'uci', :'med', :'d1'::date, :'d1'::date + 30) = 2, 'se publican dos turnos más');
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select public.proponer_traspaso(:'t_ana_dom', :'p_carlos', '¿Me cubres el domingo?') as s_rel \gset
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select prueba.ok(public.responder_solicitud(:'s_rel', true) = 'pendiente_jefe', 'Carlos acepta');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.error(format('select public.resolver_solicitud(%L, true)', :'s_rel'), 'RG002', 'sin motivo, la regla relativa frena');
select prueba.error(format('select public.resolver_solicitud(%L, true, %L, true)', :'s_rel', ''), 'RG002', 'con motivo vacío también frena');
select prueba.ok(public.resolver_solicitud(:'s_rel', true, 'Falta personal ese domingo', true) = 'aprobada', 'con motivo, se aprueba');
select prueba.ok((select forzada from public.solicitudes where id = :'s_rel'), 'la solicitud queda marcada como forzada');
select prueba.ok((select minutos_faltantes from public.incumplimientos where turno_id = :'t_ana_dom') = 120, 'queda registrado un descanso con 2 h por compensar');
select prueba.ver('detalle del incumplimiento', (select detalle from public.incumplimientos where turno_id = :'t_ana_dom'));
update public.incumplimientos set compensado_en = now(), compensado_por = :'p_jorge', nota = 'Libra el lunes por la mañana' where turno_id = :'t_ana_dom';
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select prueba.ok((select compensado_en is not null from public.incumplimientos where turno_id = :'t_ana_dom'), 'Carlos ve que su descanso se compensó');

\echo '== 7. Sin aprobación del jefe: lo limpio se confirma solo; lo relativo sube al jefe'
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
insert into public.ajustes (entidad_id, nodo_id, jefe_aprueba_traspaso) values (:'entidad', :'uci', false);
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'uci', :'med', :'tt_m', :'p_bea', (:'d1'::date + 8 + time '08:00') at time zone 'Europe/Madrid', (:'d1'::date + 8 + time '15:00') at time zone 'Europe/Madrid')
  returning id as t_bea_mie2 \gset
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'uci', :'med', :'tt_t', :'p_carlos', (:'d1'::date + 9 + time '15:00') at time zone 'Europe/Madrid', (:'d1'::date + 9 + time '22:00') at time zone 'Europe/Madrid');
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'uci', :'med', :'tt_m', :'p_bea', (:'d1'::date + 10 + time '08:00') at time zone 'Europe/Madrid', (:'d1'::date + 10 + time '15:00') at time zone 'Europe/Madrid')
  returning id as t_bea_vie2 \gset
select prueba.ok(public.publicar_turnos(:'uci', :'med', :'d1'::date, :'d1'::date + 30) = 3, 'se publican tres turnos más');
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select public.proponer_traspaso(:'t_bea_mie2', :'p_carlos') as s_limpio \gset
select public.proponer_traspaso(:'t_bea_vie2', :'p_carlos') as s_sube \gset
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select prueba.ok(public.responder_solicitud(:'s_limpio', true) = 'aprobada', 'un traspaso sin problemas se confirma al aceptar');
select prueba.ok(public.responder_solicitud(:'s_sube', true) = 'pendiente_jefe', 'uno que incumple una regla relativa sube al jefe');
select prueba.ok((select persona_id from public.turnos where id = :'t_bea_vie2') = :'p_bea'::uuid, 'mientras tanto Bea sigue siendo la responsable');

\echo '== 8. Fraccionar un turno por tramos'
-- Bea tiene la G24 del lunes (X): se queda de 08 a 20 y le da la noche a Carlos.
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.error(format('select public.proponer_fraccionamiento(%L, %L)', :'t_x',
  json_build_array(
    json_build_object('inicio', (:'d1'::date + time '08:00') at time zone 'Europe/Madrid', 'fin', (:'d1'::date + time '19:00') at time zone 'Europe/Madrid', 'persona_id', :'p_bea'),
    json_build_object('inicio', (:'d1'::date + time '20:00') at time zone 'Europe/Madrid', 'fin', (:'d1'::date + 1 + time '08:00') at time zone 'Europe/Madrid', 'persona_id', :'p_carlos'))),
  'seguidos', 'tramos con un hueco se rechazan');
select public.proponer_fraccionamiento(:'t_x',
  json_build_array(
    json_build_object('inicio', (:'d1'::date + time '08:00') at time zone 'Europe/Madrid', 'fin', (:'d1'::date + time '20:00') at time zone 'Europe/Madrid', 'persona_id', :'p_bea'),
    json_build_object('inicio', (:'d1'::date + time '20:00') at time zone 'Europe/Madrid', 'fin', (:'d1'::date + 1 + time '08:00') at time zone 'Europe/Madrid', 'persona_id', :'p_carlos'))::jsonb,
  'Me quedo el día; ¿te haces la noche?') as s_frac \gset
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select prueba.ok(public.responder_solicitud(:'s_frac', true) = 'pendiente_jefe', 'Carlos acepta su tramo');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.ok(public.resolver_solicitud(:'s_frac', true) = 'aprobada', 'el jefe confirma');
select prueba.ok((select estado from public.turnos where id = :'t_x') = 'fraccionado', 'el turno original queda como historia');
select prueba.ok((select count(*) from public.turnos where turno_origen_id = :'t_x' and estado = 'publicado') = 2, 'hay dos tramos publicados');
select prueba.ok((select persona_id from public.turnos where turno_origen_id = :'t_x' and inicio = (:'d1'::date + time '20:00') at time zone 'Europe/Madrid') = :'p_carlos'::uuid, 'la noche es de Carlos');
select prueba.ok((select persona_publicada_id from public.turnos where turno_origen_id = :'t_x' and persona_id = :'p_carlos') = :'p_ana'::uuid, 'el tramo recuerda quién lo tenía al publicarse');

\echo '== 9. Turnos disponibles: hora exacta y asignación al primero'
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'uci', :'med', :'tt_g24', null, (:'d1'::date + 12 + time '08:00') at time zone 'Europe/Madrid', (:'d1'::date + 13 + time '08:00') at time zone 'Europe/Madrid')
  returning id as t_hueco \gset
select public.publicar_turnos(:'uci', :'med', :'d1'::date, :'d1'::date + 30) \gset x_
insert into public.ofertas (turno_id, creada_por, criterio) values (:'t_hueco', :'p_jorge', 'primero') returning id as oferta \gset
select prueba.ok((select nodo_id from public.ofertas where id = :'oferta') = :'uci'::uuid, 'la oferta toma el nodo del turno');
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select public.apuntarse(:'oferta') as marca_carlos \gset
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select public.apuntarse(:'oferta') as marca_bea \gset
select prueba.error(format('select public.apuntarse(%L)', :'oferta'), 'Ya estabas', 'nadie se apunta dos veces');
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select public.apuntarse(:'oferta') \gset x_
select public.borrarse(:'oferta') \gset x_
select set_config('request.jwt.claims', json_build_object('sub', :'u_dani')::text, false) \gset x_
select prueba.error(format('select public.apuntarse(%L)', :'oferta'), 'otra unidad o estamento', 'enfermería no puede apuntarse a una guardia médica');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.ok(:'marca_carlos'::timestamptz < :'marca_bea'::timestamptz, 'la hora exacta ordena a los interesados');
select prueba.ok((select count(*) from public.avisos where tipo = 'interes') = 3, 'al jefe le llega un aviso por cada interés');
select prueba.ok(public.asignar_oferta(:'oferta') = :'p_carlos'::uuid, 'se asigna al primero que se apuntó');
select prueba.ok((select string_agg(estado, ',' order by marcado_en) from public.intereses where oferta_id = :'oferta') = 'elegido,descartado,retirado', 'quedan elegido, descartado y retirado');
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.ok((select count(*) from public.avisos where tipo = 'oferta') = 1, 'Bea recibe el aviso de que no la eligieron');

\echo '== 10. Una baja entra sin aprobación y deja sus turnos por cambiar. Privacidad y reemplazos'
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select prueba.error(format('select public.pedir_ausencia(%L, %L, %L, %L, %L)', :'entidad', 'no_disponible',
  (:'d1'::date + 12 + time '14:00') at time zone 'Europe/Madrid', (:'d1'::date + 15 + time '00:00') at time zone 'Europe/Madrid', 'Baja por gripe'),
  'ausencias_no_disponible_sin_detalle', 'no disponible no lleva detalle: una baja no deja rastro clínico');
select public.pedir_ausencia(:'entidad', 'no_disponible', (:'d1'::date + 12 + time '14:00') at time zone 'Europe/Madrid', (:'d1'::date + 15 + time '00:00') at time zone 'Europe/Madrid') as ausencia \gset
select prueba.ok((select persona_id from public.turnos where id = :'t_hueco') = :'p_carlos'::uuid, 'pedirla no toca el turno');
select prueba.ok((select estado from public.ausencias where id = :'ausencia') = 'aprobada', 'una baja no espera aprobación');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.ok((select cuerpo from public.avisos where tipo = 'por_cambiar' order by created_at desc limit 1) like '% tiene 1 turno en las fechas de su ausencia.%', 'al jefe le llega el aviso con el turno por cubrir');
select prueba.error(format('select public.resolver_ausencia(%L, true)', :'ausencia'), 'ya está resuelta', 'no queda nada que aprobar');
select prueba.ok((select persona_id = :'p_carlos'::uuid and estado = 'publicado' from public.turnos where id = :'t_hueco'), 'el turno sigue a nombre de Carlos');
select prueba.ok((select count(*) from public.turnos_por_cambiar(:'uci', now(), now() + interval '60 days') where turno_id = :'t_hueco') = 1, 'y queda por cambiar');
select prueba.ok((select count(*) from public.avisos where tipo = 'por_cambiar') = 1, 'al jefe le llega el aviso de turnos por cambiar');
select prueba.ok((select tipo from public.ausencias where id = :'ausencia') = 'no_disponible', 'el jefe ve el tipo');
select prueba.ver('reemplazos sugeridos', (select string_agg(format('%s (bloqueado=%s, avisos=%s)', nombre, bloqueado, jsonb_array_length(avisos)), '; ') from public.sugerir_reemplazos(:'t_hueco')));
select prueba.ok((select count(*) from public.sugerir_reemplazos(:'t_hueco') where persona_id = :'p_carlos') = 0, 'quien está ausente no sale como reemplazo');
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select prueba.ok((select cuerpo from public.avisos where tipo = 'por_cambiar') = 'Tienes 1 turno en las fechas de tu ausencia. Sigue a tu nombre hasta que se cambie; tu jefe ya está avisado.', 'Carlos también recibe el aviso, en singular');
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.ok((select count(*) from public.ausencias) = 0, 'Bea no ve la ausencia de Carlos');
select prueba.ok((select count(*) from public.no_disponibles(:'uci', now(), now() + interval '60 days') where persona_id = :'p_carlos') = 1, 'pero sí ve que Carlos no está disponible');
select prueba.ok((select count(*) from public.turnos_por_cambiar(:'uci', now(), now() + interval '60 days') where turno_id = :'t_hueco') = 1, 'y que esa guardia necesita a alguien');
select prueba.error(format('select public.sugerir_reemplazos(%L)', :'t_hueco'), 'permiso', 'Bea no busca reemplazos');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select persona_id as p_reemplazo from public.sugerir_reemplazos(:'t_hueco') where not bloqueado and jsonb_array_length(avisos) = 0 limit 1 \gset
select public.modificar_turno(:'t_hueco', :'p_reemplazo', null, null) \gset x_
select prueba.ok((select count(*) from public.turnos_por_cambiar(:'uci', now(), now() + interval '60 days') where turno_id = :'t_hueco') = 0, 'reasignada, la guardia deja de estar por cambiar');

\echo '== 10b. Tipos de ausencia y su detalle'
reset role;
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado) values
  (:'entidad', :'uci', :'med', :'tt_m', :'p_bea', (:'d1'::date + 40 + time '08:00') at time zone 'Europe/Madrid', (:'d1'::date + 40 + time '15:00') at time zone 'Europe/Madrid', 'publicado')
  returning id as t_bea_futuro \gset
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.error(format('select public.pedir_ausencia(%L, %L, %L, %L)', :'entidad', 'otro',
  (:'d1'::date + 50) at time zone 'Europe/Madrid', (:'d1'::date + 52) at time zone 'Europe/Madrid'),
  'ausencias_otro_dice_que_es', '«otro» tiene que decir qué es');
select public.pedir_ausencia(:'entidad', 'otro', (:'d1'::date + 50) at time zone 'Europe/Madrid', (:'d1'::date + 52) at time zone 'Europe/Madrid', 'Mudanza') as aus_otro \gset
select prueba.ok((select estado from public.ausencias where id = :'aus_otro') = 'aprobada', 'otra ausencia entra directa, sin aprobación');
select public.pedir_ausencia(:'entidad', 'curso_congreso', (:'d1'::date + 60) at time zone 'Europe/Madrid', (:'d1'::date + 63) at time zone 'Europe/Madrid', '  Congreso de la SEMICYUC  ') as aus_congreso \gset
select prueba.ok((select tipo || ': ' || detalle from public.ausencias where id = :'aus_congreso') = 'curso_congreso: Congreso de la SEMICYUC', 'curso o congreso, con su detalle y sin espacios de sobra');
select public.pedir_ausencia(:'entidad', 'vacaciones', (:'d1'::date + 39) at time zone 'Europe/Madrid', (:'d1'::date + 42) at time zone 'Europe/Madrid') as aus_vac \gset
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.ok((select count(*) from public.ausencias where detalle = 'Mudanza') = 1, 'el jefe lee el detalle');
select prueba.ok((select count(*) from public.avisos where tipo = 'ausencia' and cuerpo like '%estará ausente%' and cuerpo not like '%Mudanza%') = 1, 'el aviso al jefe no lleva el detalle');
select prueba.ok((select count(*) from public.avisos where tipo = 'ausencia' and cuerpo like '%curso o congreso%') = 1, 'el aviso nombra el curso o congreso');
select public.resolver_ausencia(:'aus_vac', false) \gset x_
select prueba.ok((select count(*) from public.turnos_por_cambiar(:'uci', now(), now() + interval '90 days') where turno_id = :'t_bea_futuro') = 0, 'unas vacaciones no concedidas no dejan nada por cambiar');
select prueba.ok((select persona_id from public.turnos where id = :'t_bea_futuro') = :'p_bea'::uuid, 'y el turno sigue siendo de Bea');
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select prueba.ok((select count(*) from public.ausencias where persona_id = :'p_bea') = 0, 'Carlos no ve las ausencias de Bea ni su detalle');

\echo '== 11. Libro de horas, cambio de hora en España y en Chile, cierre del mes'
reset role;
-- Bea: mañana del martes 24 de noviembre de 2026, publicada, en unas vacaciones aprobadas
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado) values
  (:'entidad', :'uci', :'med', :'tt_m', :'p_bea', timestamp '2026-11-24 08:00' at time zone 'Europe/Madrid', timestamp '2026-11-24 15:00' at time zone 'Europe/Madrid', 'publicado')
  returning id as t_bea_vac \gset
insert into public.ausencias (entidad_id, persona_id, tipo, inicio, fin, estado)
  values (:'entidad', :'p_bea', 'vacaciones', timestamp '2026-11-23 00:00' at time zone 'Europe/Madrid', timestamp '2026-11-26 00:00' at time zone 'Europe/Madrid', 'aprobada');
insert into public.tipos_turno (entidad_id, nodo_id, sigla, nombre, inicio_local, minutos)
  values (:'entidad', :'scl', 'N12', 'Noche 12 h', '20:00', 720) returning id as tt_scl \gset
insert into public.contratos (entidad_id, persona_id, nodo_id, estamento_id, jornada_minutos, vigente_desde)
  values (:'entidad', :'p_ana', :'scl', :'med', 0, current_date - 400);
-- Bea: guardia del 28 al 29 de marzo de 2026 (España adelanta la hora): 23 h reales
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado) values
  (:'entidad', :'uci', :'med', :'tt_g24', :'p_bea', timestamp '2026-03-28 08:00' at time zone 'Europe/Madrid', timestamp '2026-03-29 08:00' at time zone 'Europe/Madrid', 'realizado')
  returning id as t_marzo \gset
-- Ana: guardia del 24 al 25 de octubre de 2026 (España atrasa la hora): 25 h reales
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado) values
  (:'entidad', :'uci', :'med', :'tt_g24', :'p_ana', timestamp '2026-10-24 08:00' at time zone 'Europe/Madrid', timestamp '2026-10-25 08:00' at time zone 'Europe/Madrid', 'realizado');
-- Ana en Santiago: noche del 5 al 6 de septiembre de 2026 (Chile adelanta la hora): 11 h reales
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado) values
  (:'entidad', :'scl', :'med', :'tt_scl', :'p_ana', timestamp '2026-09-05 20:00' at time zone 'America/Santiago', timestamp '2026-09-06 08:00' at time zone 'America/Santiago', 'realizado');
-- Carlos: mañana del lunes 23 de noviembre de 2026, publicada y ya terminada
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado) values
  (:'entidad', :'uci', :'med', :'tt_m', :'p_carlos', timestamp '2026-11-23 08:00' at time zone 'Europe/Madrid', timestamp '2026-11-23 15:00' at time zone 'Europe/Madrid', 'publicado')
  returning id as t_nov \gset
-- Carlos: guardia viernes 27 a sábado 28 de noviembre, realizada
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado) values
  (:'entidad', :'uci', :'med', :'tt_g24', :'p_carlos', timestamp '2026-11-27 08:00' at time zone 'Europe/Madrid', timestamp '2026-11-28 08:00' at time zone 'Europe/Madrid', 'realizado');
select prueba.ok((select minutos from public.movimientos where turno_id = :'t_marzo' and tipo = 'cambio_hora') = -60, 'marzo en España: la guardia apunta 60 minutos de menos');
select prueba.ok((select sum(minutos) from public.movimientos m join public.turnos t on t.id = m.turno_id
                  where m.tipo = 'cambio_hora' and t.inicio = timestamp '2026-10-24 08:00' at time zone 'Europe/Madrid') = 60, 'octubre en España: 60 minutos de más');
select prueba.ok((select m.minutos from public.movimientos m join public.turnos t on t.id = m.turno_id
                  where m.tipo = 'cambio_hora' and t.nodo_id = :'scl') = -60, 'septiembre en Chile: 60 minutos de menos, en otra fecha');
set role service_role;
select prueba.ok(public.marcar_realizados() = 1, 'la tarea periódica marca como realizada la mañana de Carlos');
reset role;
select prueba.ok((select minutos from public.movimientos where turno_id = :'t_nov' and tipo = 'realizado') = 420, 'y le apunta 420 minutos de jornada');
select prueba.ok((select estado from public.turnos where id = :'t_bea_vac') = 'publicado', 'la mañana de Bea en sus vacaciones no pasa a hecha: sigue por cambiar, sin sumarle horas');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
insert into public.movimientos (entidad_id, persona_id, nodo_id, estamento_id, fecha, tipo, minutos, autor_id, motivo)
  values (:'entidad', :'p_bea', :'uci', :'med', '2026-01-01', 'saldo_anterior', 600, :'p_jorge', 'Saldo de 2025');
insert into public.movimientos (entidad_id, persona_id, nodo_id, estamento_id, fecha, tipo, minutos, autor_id, motivo)
  values (:'entidad', :'p_bea', :'uci', :'med', '2026-06-30', 'pago_extra', -300, :'p_jorge', 'Nómina de junio');
select prueba.error(format('insert into public.cierres (entidad_id, nodo_id, estamento_id, ejercicio, periodo, cerrado_por) values (%L,%L,%L,%s,%s,%L)',
  :'entidad', :'uci', :'med', 2026, 11, :'p_jorge'), 'validar noviembre de 2026', 'noviembre no se cierra sin que el jefe lo valide');
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select prueba.error(format('select public.validar_mes(%L, %L, 2026, 11)', :'uci', :'med'), 'Solo el jefe', 'un médico no valida el mes');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.error(format('select public.validar_mes(%L, %L, 2030, 1)', :'uci', :'med'), 'No hay turnos publicados en enero de 2030', 'un mes sin nada publicado no se valida');
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'uci', :'med', :'tt_m', :'p_carlos', timestamp '2026-11-30 08:00' at time zone 'Europe/Madrid', timestamp '2026-11-30 15:00' at time zone 'Europe/Madrid')
  returning id as t_borrador_nov \gset
select prueba.error(format('select public.validar_mes(%L, %L, 2026, 11)', :'uci', :'med'), 'Queda 1 turno en borrador en noviembre de 2026', 'con un turno en borrador no se valida');
delete from public.turnos where id = :'t_borrador_nov';
select public.validar_mes(:'uci', :'med', 2026, 11) as v_nov \gset
select prueba.ok((select validado_por from public.validaciones where id = :'v_nov') = :'p_jorge', 'el jefe valida noviembre y queda quién lo hizo');
select prueba.error(format('select public.validar_mes(%L, %L, 2026, 11)', :'uci', :'med'), 'ya está validado', 'no se valida dos veces');
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.ok((select count(*) from public.validaciones where id = :'v_nov') = 1, 'el equipo ve que el mes está validado');
delete from public.validaciones where id = :'v_nov';
select prueba.ok((select count(*) from public.validaciones where id = :'v_nov') = 1, 'el equipo no puede quitar la validación');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
insert into public.cierres (entidad_id, nodo_id, estamento_id, ejercicio, periodo, cerrado_por) values (:'entidad', :'uci', :'med', 2026, 11, :'p_jorge');
select prueba.ok((select count(*) from public.cierres where ejercicio = 2026 and periodo = 11) = 1, 'validado, noviembre se cierra');
select prueba.error(format('delete from public.validaciones where id = %L', :'v_nov'), 'reabrirlo antes de quitar la validación', 'con el mes cerrado, la validación no se quita');
select prueba.error(format('insert into public.movimientos (entidad_id, persona_id, nodo_id, estamento_id, fecha, tipo, minutos, autor_id, motivo) values (%L,%L,%L,%L,%L,%L,%s,%L,%L)',
  :'entidad', :'p_bea', :'uci', :'med', '2026-11-15', 'ajuste', 60, :'p_jorge', 'Tarde'), 'ya está cerrado', 'no se apunta a mano en un mes cerrado');
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select public.proponer_ajuste_horas(:'t_nov', timestamp '2026-11-23 08:00' at time zone 'Europe/Madrid', timestamp '2026-11-23 16:00' at time zone 'Europe/Madrid', 'Me quedé una hora más') as s_horas \gset
select prueba.error(format('insert into public.movimientos (entidad_id, persona_id, nodo_id, estamento_id, fecha, tipo, minutos, autor_id, motivo) values (%L,%L,%L,%L,%L,%L,%s,%L,%L)',
  :'entidad', :'p_carlos', :'uci', :'med', '2026-12-01', 'ajuste', 600, :'p_carlos', 'Me lo pongo yo'), 'row-level security', 'Carlos no se apunta horas a sí mismo');
select prueba.error(format('update public.movimientos set minutos = 9999 where persona_id = %L', :'p_carlos'), 'permission denied', 'nadie edita el libro de horas');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.ok(public.resolver_solicitud(:'s_horas', true) = 'aprobada', 'el jefe aprueba la corrección de horas');
select prueba.ok((select string_agg(minutos::text, ',' order by created_at, minutos) from public.movimientos where turno_id = :'t_nov') = '420,-420,480', 'se revierte lo anterior y se apunta lo nuevo');
select prueba.ok((select count(*) from public.movimientos where turno_id = :'t_nov' and periodo = 12 and motivo like '%mes ya cerrado%') = 2, 'la corrección cae en diciembre porque noviembre está cerrado');
select prueba.ver('saldo anual de Bea', (select row_to_json(s)::text from public.saldos_anuales s where persona_id = :'p_bea' and ejercicio = 2026));
select prueba.ok((select minutos_aparte from public.saldos_anuales where persona_id = :'p_bea' and ejercicio = 2026) = 1380, 'la guardia de marzo va aparte de la jornada: 23 h');
select prueba.ok((select minutos_jornada from public.saldos_anuales where persona_id = :'p_bea' and ejercicio = 2026) = 300, 'jornada de Bea: 600 de saldo anterior menos 300 pagadas');
select prueba.ok((select objetivo from public.saldos_anuales where persona_id = :'p_bea' and ejercicio = 2026) = 96000, 'el objetivo anual es el del contrato');

\echo '== 12. Importes por clase de día y exportación'
select prueba.ok((select clasificar_por from public.ajustes where nodo_id = :'uci') = 'hora', 'por defecto, las horas se clasifican hora a hora');
update public.ajustes set clasificar_por = 'inicio' where nodo_id = :'uci';
insert into public.tarifas (entidad_id, nodo_id, tipo_turno_id, clase, importe_hora, moneda, vigente_desde) values
  (:'entidad', :'uci', :'tt_g24', 'laborable', 2500, 'EUR', '2026-01-01'),
  (:'entidad', :'uci', :'tt_g24', 'fin_de_semana', 3000, 'EUR', '2026-01-01'),
  (:'entidad', :'uci', :'tt_g24', 'festivo', 3500, 'EUR', '2026-01-01');
select prueba.ok((select string_agg(format('%s:%s:%s', clase, minutos, importe), ',') from public.horas_por_clase(:'uci', '2026-11-27', '2026-11-27') where persona_id = :'p_carlos') = 'laborable:1440:60000',
  'por día de inicio: la guardia del viernes es laborable entera');
update public.ajustes set clasificar_por = 'hora' where nodo_id = :'uci';
select prueba.ok((select string_agg(format('%s:%s:%s', clase, minutos, importe), ',' order by clase) from public.horas_por_clase(:'uci', '2026-11-27', '2026-11-27') where persona_id = :'p_carlos') = 'fin_de_semana:480:24000,laborable:960:40000',
  'hora a hora: 16 h de viernes y 8 h de sábado');
insert into public.festivos (entidad_id, nodo_id, fecha, nombre) values (:'entidad', :'uci', '2026-11-27', 'Festivo local de prueba');
select prueba.ok((select string_agg(format('%s:%s', clase, minutos), ',' order by clase) from public.horas_por_clase(:'uci', '2026-11-27', '2026-11-27') where persona_id = :'p_carlos') = 'festivo:960,fin_de_semana:480',
  'con festivo, el viernes pasa a festivo');
select prueba.ok((select sum(minutos) from public.horas_por_clase(:'uci', '2026-03-28', '2026-03-28') where persona_id = :'p_bea') = 1380, 'el importe se calcula con las 23 h reales de marzo');

\echo '== 13. Ciclos'
insert into public.ciclos (entidad_id, nodo_id, estamento_id, nombre) values (:'entidad', :'uci', :'med', '24 h cada 6 días') returning id as ciclo \gset
insert into public.pasos (entidad_id, ciclo_id, orden, tipo_turno_id) values
  (:'entidad', :'ciclo', 0, :'tt_g24'), (:'entidad', :'ciclo', 1, null), (:'entidad', :'ciclo', 2, null),
  (:'entidad', :'ciclo', 3, null), (:'entidad', :'ciclo', 4, null), (:'entidad', :'ciclo', 5, null);
insert into public.rotaciones (entidad_id, persona_id, ciclo_id, nodo_id, estamento_id, ancla, desde, hasta)
  values (:'entidad', :'p_jorge', :'ciclo', :'uci', :'med', '2027-03-21', '2027-03-21', '2027-04-02');
select prueba.ok(public.materializar_ciclos(:'uci', :'med', '2027-03-21', '2027-04-02') = 3, 'el ciclo genera tres guardias en 13 días');
select prueba.ok(public.materializar_ciclos(:'uci', :'med', '2027-03-21', '2027-04-02') = 0, 'repetirlo no duplica');
select prueba.ok((select fin - inicio from public.turnos where persona_id = :'p_jorge' and inicio = timestamp '2027-03-27 08:00' at time zone 'Europe/Madrid') = interval '23 hours',
  'la guardia del 27 de marzo de 2027 termina a las 08:00 aunque dure 23 h');
insert into public.pasos (entidad_id, ciclo_id, orden, tipo_turno_id) values (:'entidad', :'ciclo', 8, null);
select prueba.error(format('select public.materializar_ciclos(%L, %L, %L, %L)', :'uci', :'med', '2027-03-21', '2027-04-02'), 'seguidos', 'un ciclo con pasos salteados se rechaza');

\echo '== 13b. Cobertura de la unidad, festivos heredados y personas de más'
-- Fechas de noviembre de 2027, lejos de las que dependen del día en que se corre.
-- Festivos de 2027 de Illes Balears tal como los da date-holidays (relevo/src/lib/festivos.ts).
\set festivos_2027 '[{"fecha":"2027-01-01","nombre":"Año Nuevo","ambito":"nacional"},{"fecha":"2027-01-06","nombre":"Día de los Reyes Magos","ambito":"nacional"},{"fecha":"2027-03-01","nombre":"Día de les Illes Balears","ambito":"regional"},{"fecha":"2027-03-25","nombre":"Jueves Santo","ambito":"regional"},{"fecha":"2027-03-26","nombre":"Viernes Santo","ambito":"nacional"},{"fecha":"2027-03-29","nombre":"Lunes de Pascua","ambito":"regional"},{"fecha":"2027-05-01","nombre":"Día del Trabajador","ambito":"nacional"},{"fecha":"2027-08-15","nombre":"Asunción","ambito":"nacional"},{"fecha":"2027-10-12","nombre":"Fiesta Nacional de España","ambito":"nacional"},{"fecha":"2027-11-01","nombre":"Todos los Santos","ambito":"nacional"},{"fecha":"2027-12-06","nombre":"Día de la Constitución Española","ambito":"nacional"},{"fecha":"2027-12-08","nombre":"La inmaculada concepción","ambito":"nacional"},{"fecha":"2027-12-25","nombre":"Navidad","ambito":"nacional"}]'
\set u_eva '00000000-0000-4000-8000-000000000012'
reset role;
create function prueba.mensaje(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end $$;
grant execute on function prueba.mensaje(text) to authenticated;
-- Eva dirige el centro: define la cobertura, pero no arma el cuadrante.
insert into auth.users (id, email, email_confirmed_at) values (:'u_eva', 'eva@prueba.test', now());
insert into public.personas (entidad_id, usuario_id, nombre, apellidos) values (:'entidad', :'u_eva', 'Eva', 'Prueba Directora') returning id as p_eva \gset
insert into public.cargos (entidad_id, persona_id, nodo_id, escalon_id) values (:'entidad', :'p_eva', :'raiz', :'esc_director');
set role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select prueba.error(format('update public.nodos set pais = %L where id = %L', 'España', :'raiz'), '23514', 'el país va con su código de dos letras');
update public.nodos set pais = 'ES', region = 'IB' where id = :'raiz';
select prueba.ok(public.calendario_de(:'uci') = :'raiz'::uuid, 'la UCI saca sus festivos del centro, que dice país y región');
select prueba.error(format('select public.proponer_festivos(%L, 2027, %L, %L)', :'raiz', '[]', 'yo'), 'permission denied', 'desde el navegador nadie mete festivos como si fueran del calendario público');
-- el servidor de la app entra con la clave de servicio: su token no trae persona
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, false) \gset x_
set role service_role;
select prueba.ok(public.proponer_festivos(:'raiz', 2027, :'festivos_2027'::jsonb, 'date-holidays (CC BY-SA 4.0)') = 13, 'llegan solos los 13 festivos de 2027 de Illes Balears');
select prueba.ok(public.proponer_festivos(:'raiz', 2027, :'festivos_2027'::jsonb, 'date-holidays (CC BY-SA 4.0)') = 0, 'traerlos otra vez no duplica');
set role authenticated;

select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.ok((select asunto from public.avisos where tipo = 'festivos') = 'Festivos de 2027 por revisar', 'al jefe de la UCI le llega el aviso para revisarlos');
insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos, color)
  values (:'entidad', :'uci', :'med', 'M6', 'Mañana 6 h', '08:00', 360, 'ambar') returning id as tt_m6 \gset
insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos, color)
  values (:'entidad', :'uci', :'med', 'D12', 'Día 12 h', '08:00', 720, 'verde') returning id as tt_d12 \gset

select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.error(format('select public.definir_cobertura(%L, %L, %L::jsonb)', :'uci', :'med',
  jsonb_build_array(jsonb_build_object('tipo_turno_id', :'tt_d12', 'clase', 'laborable', 'requeridas', 1))),
  'director o un jefe', 'una médica no define la cobertura');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.ok(public.definir_cobertura(:'uci', :'med', jsonb_build_array(
    jsonb_build_object('tipo_turno_id', :'tt_m6', 'clase', 'laborable', 'requeridas', 1),
    jsonb_build_object('tipo_turno_id', :'tt_d12', 'clase', 'laborable', 'requeridas', 1),
    jsonb_build_object('tipo_turno_id', :'tt_g24', 'clase', 'laborable', 'requeridas', 1, 'reemplaza_tipo_id', :'tt_d12'),
    jsonb_build_object('tipo_turno_id', :'tt_m6', 'clase', 'fin_de_semana', 'requeridas', 1),
    jsonb_build_object('tipo_turno_id', :'tt_d12', 'clase', 'fin_de_semana', 'requeridas', 0),
    jsonb_build_object('tipo_turno_id', :'tt_g24', 'clase', 'fin_de_semana', 'requeridas', 1, 'reemplaza_tipo_id', :'tt_m6')), '2027-01-01') = 6,
  'el jefe define la cobertura de Miramar: entre semana 6 h, 12 h y 24 h; el fin de semana, 6 h y 24 h; si la guardia va con dos, la segunda cubre el de 12 entre semana y el de 6 el fin de semana');
select prueba.error(format('select public.definir_cobertura(%L, %L, %L::jsonb)', :'uci', :'med', jsonb_build_array(
    jsonb_build_object('tipo_turno_id', :'tt_g24', 'clase', 'laborable', 'requeridas', 1, 'reemplaza_tipo_id', :'tt_d12'),
    jsonb_build_object('tipo_turno_id', :'tt_d12', 'clase', 'laborable', 'requeridas', 1, 'reemplaza_tipo_id', :'tt_m6'))),
  'no puede ser reemplazado', 'sin cadenas: el turno que la guardia reemplaza no reemplaza a otro');
select prueba.error(format('select public.definir_cobertura(%L, %L, %L::jsonb)', :'uci', :'med', jsonb_build_array(
    jsonb_build_object('tipo_turno_id', :'tt_g24', 'clase', 'laborable', 'requeridas', 1, 'reemplaza_tipo_id', :'tt_g24'))),
  'otro tipo de turno', 'un turno no se reemplaza a sí mismo');
select set_config('request.jwt.claims', json_build_object('sub', :'u_eva')::text, false) \gset x_
select prueba.ok(public.definir_cobertura(:'uci', :'med',
    (select jsonb_agg(jsonb_build_object('tipo_turno_id', tipo_turno_id, 'clase', clase, 'requeridas', requeridas,
                                         'reemplaza_tipo_id', reemplaza_tipo_id))
     from public.coberturas where nodo_id = :'uci'), '2027-02-01') = 6,
  'la directora también puede definirla, desde el 1 de febrero');
select prueba.ok((select count(*) from public.coberturas where nodo_id = :'uci' and vigente_hasta = '2027-01-31') = 6, 'lo de enero queda como historia hasta el 31');
select prueba.error(format('insert into public.coberturas (entidad_id, nodo_id, estamento_id, tipo_turno_id, clase, requeridas, vigente_desde) values (%L,%L,%L,%L,%L,2,%L)',
  :'entidad', :'uci', :'med', :'tt_d12', 'laborable', '2027-03-01'), 'coberturas_sin_solape', 'dos coberturas del mismo turno no se pisan');
select prueba.error(format('select public.asignar_turno(%L, %L, %L, %L, %L)', :'uci', :'med', :'tt_d12', '2027-11-02', :'p_bea'),
  'permiso', 'la directora no arma el cuadrante');

select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.ok((select string_agg(distinct format('%s: %s', clase, festivo), ',') from public.cobertura(:'uci', :'med', '2027-11-01', '2027-11-01')) = 'festivo: Todos los Santos',
  'el 1 de noviembre de 2027 ya es festivo, aunque nadie lo haya revisado');
select prueba.ok((select bool_and(festivo_sin_revisar) from public.cobertura(:'uci', :'med', '2027-11-01', '2027-11-01')), 'y sale como sin revisar');
select prueba.ok((select string_agg(format('%s=%s', tt.sigla, c.requeridas), ',' order by tt.sigla)
                  from public.cobertura(:'uci', :'med', '2027-11-01', '2027-11-01') c join public.tipos_turno tt on tt.id = c.tipo_turno_id
                  where c.requeridas is not null) = 'D12=0,G24=1,M6=1', 'un festivo sin cobertura propia lleva la del fin de semana');
select prueba.ok((select string_agg(format('%s=%s', tt.sigla, c.requeridas), ',' order by tt.sigla)
                  from public.cobertura(:'uci', :'med', '2027-11-02', '2027-11-02') c join public.tipos_turno tt on tt.id = c.tipo_turno_id
                  where c.requeridas is not null) = 'D12=1,G24=1,M6=1', 'el martes 2 es laborable: 6 h, 12 h y 24 h');
select prueba.ok((select count(*) from public.cobertura(:'uci', :'med', '2027-11-02', '2027-11-02') where requeridas is null) = 2,
  'los tipos que la cobertura no nombra (mañana y tarde de 7 h) no tienen límite');

select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
update public.festivos set estado = 'confirmado' where nodo_id = :'raiz';
select prueba.ok((select count(*) from public.festivos where nodo_id = :'raiz' and estado = 'propuesto') = 13, 'una médica no confirma festivos');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
with u as (
  update public.festivos set estado = 'confirmado'
  where nodo_id = :'raiz' and estado = 'propuesto' and fecha between '2027-01-01' and '2027-12-31'
  returning revisado_por)
select prueba.ok((select count(*) = 13 and bool_and(revisado_por = :'p_jorge'::uuid) from u), 'el jefe de la UCI confirma los del centro de una vez, con su nombre');
update public.festivos set estado = 'descartado' where nodo_id = :'raiz' and fecha = '2027-08-15';
select prueba.ok((select clase from public.cobertura(:'uci', :'med', '2027-08-15', '2027-08-15') limit 1) = 'fin_de_semana',
  'descartado el 15 de agosto (domingo; el Govern no lo trae), vuelve a ser fin de semana');
select prueba.error(format('update public.festivos set nombre = %L where nodo_id = %L and fecha = %L', 'Otro nombre', :'raiz', '2027-11-01'),
  'no cambia de nombre ni de día', 'un festivo del calendario público no cambia de nombre');
select prueba.error(format('update public.festivos set fecha = %L where nodo_id = %L and fecha = %L', '2027-11-02', :'raiz', '2027-11-01'),
  'no cambia de nombre ni de día', 'ni de día');
insert into public.festivos (entidad_id, nodo_id, fecha, nombre, ambito, origen, estado) values
  (:'entidad', :'raiz', '2027-01-20', 'San Sebastián', 'local', 'calendario_publico', 'propuesto'),
  (:'entidad', :'raiz', '2027-06-24', 'San Juan', 'local', 'manual', 'confirmado');
select prueba.ok((select string_agg(origen || '/' || estado, ',') from public.festivos where nodo_id = :'raiz' and ambito = 'local') = 'manual/confirmado,manual/confirmado',
  'los dos locales de Palma entran a mano y revisados, digan lo que digan');
select prueba.ok((select clase from public.cobertura(:'uci', :'med', '2027-01-20', '2027-01-20') limit 1) = 'festivo', 'el 20 de enero, San Sebastián, ya es festivo en la UCI');

-- Martes 2: la de 12 h la lleva Bea; Carlos sobra
select public.asignar_turno(:'uci', :'med', :'tt_d12', '2027-11-02', :'p_bea') as t_d12_bea \gset
select prueba.ok((select estado = 'borrador' and inicio = timestamp '2027-11-02 08:00' at time zone 'Europe/Madrid'
                         and fin = timestamp '2027-11-02 20:00' at time zone 'Europe/Madrid' from public.turnos where id = :'t_d12_bea'),
  'asignar crea el borrador con su horario');
select prueba.ok(prueba.mensaje(format('select public.asignar_turno(%L, %L, %L, %L, %L)', :'uci', :'med', :'tt_d12', '2027-11-02', :'p_carlos'))
  = 'Ya hay 1 persona en el turno de día 12 h del martes 02/11/2027: Bea Prueba Dos. Lo previsto es 1.',
  'una segunda persona en el turno de 12 h avisa quién está y cuántas prevé la cobertura');
select prueba.ok((select count(*) from public.turnos where tipo_turno_id = :'tt_d12' and inicio = timestamp '2027-11-02 08:00' at time zone 'Europe/Madrid') = 1,
  'cancelar la asignación es no hacer nada: Carlos no quedó puesto');
select prueba.error(format('select public.asignar_turno(%L, %L, %L, %L, %L, true, %L)', :'uci', :'med', :'tt_d12', '2027-11-02', :'p_carlos', 'x'),
  'RG003', 'sin un motivo de verdad no se añade');
select public.asignar_turno(:'uci', :'med', :'tt_d12', '2027-11-02', :'p_carlos', true, 'Refuerzo por la formación de residentes') as t_d12_carlos \gset
select prueba.ok((select exceso_motivo = 'Refuerzo por la formación de residentes' and exceso_por = :'p_jorge'::uuid from public.turnos where id = :'t_d12_carlos'),
  'con motivo, Carlos queda de más y el motivo, con quien lo puso');
select prueba.ok((select format('%s/%s/%s/%s', cubiertas, tope, de_mas, de_mas_sin_motivo) from public.cobertura(:'uci', :'med', '2027-11-02', '2027-11-02') where tipo_turno_id = :'tt_d12') = '2/1/1/0',
  'el cuadrante ve 2 de 1: una de más, con motivo');

-- Lunes 1, festivo: el turno de 12 h no está previsto
select prueba.ok(prueba.mensaje(format('select public.asignar_turno(%L, %L, %L, %L, %L)', :'uci', :'med', :'tt_d12', '2027-11-01', :'p_bea'))
  = 'El turno de día 12 h no está previsto el lunes 01/11/2027 (festivo: Todos los Santos).',
  'en festivo el turno de 12 h no está previsto, y el aviso lo dice');

-- Jueves 4: un puesto sin cubrir se ocupa; y quien tiene el turno por cambiar lo sigue ocupando
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, inicio, fin) values
  (:'entidad', :'uci', :'med', :'tt_d12', timestamp '2027-11-04 08:00' at time zone 'Europe/Madrid', timestamp '2027-11-04 20:00' at time zone 'Europe/Madrid')
  returning id as t_hueco_d12 \gset
select prueba.ok(public.asignar_turno(:'uci', :'med', :'tt_d12', '2027-11-04', :'p_bea') = :'t_hueco_d12'::uuid,
  'si hay un puesto sin cubrir, asignar lo ocupa en vez de crear otro');
select public.registrar_ausencia(:'p_bea', 'vacaciones', timestamp '2027-11-04 00:00' at time zone 'Europe/Madrid', timestamp '2027-11-05 00:00' at time zone 'Europe/Madrid') \gset x_
select prueba.ok(prueba.mensaje(format('select public.asignar_turno(%L, %L, %L, %L, %L)', :'uci', :'med', :'tt_d12', '2027-11-04', :'p_carlos'))
  = 'Ya hay 1 persona en el turno de día 12 h del jueves 04/11/2027: Bea Prueba Dos (por cambiar). Lo previsto es 1.',
  'si quien está tiene el turno por cambiar, el aviso lo dice: toca pasárselo, no sumar a otra persona');
select prueba.ok((select format('%s/%s/%s', cubiertas, por_cambiar, falta) from public.cobertura(:'uci', :'med', '2027-11-04', '2027-11-04') where tipo_turno_id = :'tt_d12') = '0/1/1',
  'en la cobertura, ese turno no cuenta como cubierto: falta uno');

-- Martes 2: una guardia repartida en dos tramos es un solo puesto
select public.asignar_turno(:'uci', :'med', :'tt_g24', '2027-11-02', :'p_ana') as t_g24_ana \gset
select public.fraccionar_turno(:'t_g24_ana', jsonb_build_array(
  jsonb_build_object('inicio', timestamp '2027-11-02 08:00' at time zone 'Europe/Madrid', 'fin', timestamp '2027-11-02 20:00' at time zone 'Europe/Madrid', 'persona_id', :'p_ana'),
  jsonb_build_object('inicio', timestamp '2027-11-02 20:00' at time zone 'Europe/Madrid', 'fin', timestamp '2027-11-03 08:00' at time zone 'Europe/Madrid', 'persona_id', :'p_jorge'))) \gset x_
select prueba.ok((select format('%s/%s', cubiertas, de_mas) from public.cobertura(:'uci', :'med', '2027-11-02', '2027-11-02') where tipo_turno_id = :'tt_g24') = '1/0',
  'una guardia repartida en dos tramos cuenta como una');

-- Miércoles 3: dos mañanas de 6 h puestas sin pasar por el aviso (por ejemplo, desde un ciclo)
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'uci', :'med', :'tt_m6', :'p_carlos', timestamp '2027-11-03 08:00' at time zone 'Europe/Madrid', timestamp '2027-11-03 14:00' at time zone 'Europe/Madrid');
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'uci', :'med', :'tt_m6', :'p_jorge', timestamp '2027-11-03 08:00' at time zone 'Europe/Madrid', timestamp '2027-11-03 14:00' at time zone 'Europe/Madrid')
  returning id as t_m6_jorge \gset
select prueba.ok((select de_mas_sin_motivo from public.cobertura(:'uci', :'med', '2027-11-03', '2027-11-03') where tipo_turno_id = :'tt_m6') = 1,
  'el cuadrante marca la persona de más sin motivo');
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.ok((select cubiertas from public.cobertura(:'uci', :'med', '2027-11-02', '2027-11-02') where tipo_turno_id = :'tt_d12') = 0,
  'el equipo no ve los borradores en la cobertura');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.ok(prueba.mensaje(format('select public.publicar_turnos(%L, %L, %L, %L, true, %L)', :'uci', :'med', '2027-11-01', '2027-11-07', 'Refuerzo'))
  = 'No se publicó: El turno de mañana 6 h del miércoles 03/11/2027 queda con 2 personas y lo previsto es 1.',
  'con gente de más sin motivo no se publica, ni forzando: se arregla en el cuadrante');
select public.justificar_exceso(:'t_m6_jorge', 'Doble mañana por la auditoría de calidad') \gset x_
select prueba.ok(public.publicar_turnos(:'uci', :'med', '2027-11-01', '2027-11-07') = 7, 'con el motivo puesto, se publica la semana');
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.ok((select format('%s/%s', cubiertas, de_mas) from public.cobertura(:'uci', :'med', '2027-11-02', '2027-11-02') where tipo_turno_id = :'tt_d12') = '2/1',
  'publicado, el equipo ve la de 12 h del martes con una persona de más');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_

-- La guardia que va con dos (en Miramar, quien no hace la 24 solo). Semana del 8 al 14 de noviembre de 2027.
-- Martes 9: dos en la guardia y nadie en el de 12
select public.asignar_turno(:'uci', :'med', :'tt_g24', '2027-11-09', :'p_bea') \gset x_
select public.asignar_turno(:'uci', :'med', :'tt_g24', '2027-11-09', :'p_carlos') as t_g24_carlos_9 \gset
select prueba.ok((select format('%s/%s/%s/%s', cubiertas, requeridas, tope, de_mas) from public.cobertura(:'uci', :'med', '2027-11-09', '2027-11-09') where tipo_turno_id = :'tt_g24') = '2/1/2/0'
                 and (select en_lugar_de from public.cobertura(:'uci', :'med', '2027-11-09', '2027-11-09') where tipo_turno_id = :'tt_g24') = :'tt_d12'::uuid,
  'entre semana la segunda persona de la guardia entra sin aviso: ocupa el lugar del de 12');
select prueba.ok((select format('%s/%s/%s/%s', requeridas, tope, falta, reemplazos) from public.cobertura(:'uci', :'med', '2027-11-09', '2027-11-09') where tipo_turno_id = :'tt_d12') = '0/0/0/1'
                 and (select cubierto_por from public.cobertura(:'uci', :'med', '2027-11-09', '2027-11-09') where tipo_turno_id = :'tt_d12') = :'tt_g24'::uuid,
  'y ese día el de 12 no hace falta: no sale como falta');
select prueba.ok((select falta from public.cobertura(:'uci', :'med', '2027-11-09', '2027-11-09') where tipo_turno_id = :'tt_m6') = 1,
  'el de 6 de la mañana sigue haciendo falta entre semana');
select prueba.ok(prueba.mensaje(format('select public.asignar_turno(%L, %L, %L, %L, %L)', :'uci', :'med', :'tt_d12', '2027-11-09', :'p_jorge'))
  = 'El turno de día 12 h no hace falta el martes 09/11/2027: el turno de guardia 24 h va con 2 personas (Bea Prueba Dos, Carlos Prueba Tres).',
  'poner a alguien en el de 12 ese día avisa que no hace falta y por qué');
select prueba.ok(prueba.mensaje(format('select public.asignar_turno(%L, %L, %L, %L, %L)', :'uci', :'med', :'tt_g24', '2027-11-09', :'p_ana'))
  = 'Ya hay 2 personas en el turno de guardia 24 h del martes 09/11/2027: Bea Prueba Dos, Carlos Prueba Tres. Lo previsto es 1 y 1 más en lugar del turno de día 12 h.',
  'una tercera en la guardia sí sobra, y el aviso cuenta la que va en lugar del de 12');

-- Jueves 11: el de 12 ya estaba puesto y después la guardia se dobla (el miércoles descansan: la regla de trabajo continuo no deja enlazar dos guardias)
select public.asignar_turno(:'uci', :'med', :'tt_d12', '2027-11-11', :'p_jorge') as t_d12_jorge_11 \gset
select public.asignar_turno(:'uci', :'med', :'tt_g24', '2027-11-11', :'p_bea') \gset x_
select prueba.ok(prueba.mensaje(format('select public.asignar_turno(%L, %L, %L, %L, %L)', :'uci', :'med', :'tt_g24', '2027-11-11', :'p_carlos'))
  = 'El turno de día 12 h no hace falta el jueves 11/11/2027: el turno de guardia 24 h va con 2 personas (Bea Prueba Dos, Carlos Prueba Tres). Lo tiene Jorge Prueba Jefe.',
  'doblar la guardia con el de 12 ya puesto avisa de quién queda de más');
select prueba.ok((select count(*) from public.turnos where tipo_turno_id = :'tt_g24' and inicio = timestamp '2027-11-11 08:00' at time zone 'Europe/Madrid') = 1,
  'cancelar no deja nada hecho');
select public.asignar_turno(:'uci', :'med', :'tt_g24', '2027-11-11', :'p_carlos', true, 'Jorge se queda a la sesión clínica') as t_g24_carlos_11 \gset
select prueba.ok((select exceso_motivo from public.turnos where id = :'t_d12_jorge_11') = 'Jorge se queda a la sesión clínica'
                 and (select exceso_motivo is null from public.turnos where id = :'t_g24_carlos_11'),
  'añadiendo igualmente, el motivo queda en el turno que sobra: el de 12, no la guardia');
select prueba.ok((select format('%s/%s', de_mas, de_mas_sin_motivo) from public.cobertura(:'uci', :'med', '2027-11-11', '2027-11-11') where tipo_turno_id = :'tt_d12') = '1/0',
  'el cuadrante ve el de 12 de más, con motivo');

-- Sábado 13: el fin de semana la guardia doble cubre el de 6
select public.asignar_turno(:'uci', :'med', :'tt_g24', '2027-11-13', :'p_bea') \gset x_
select public.asignar_turno(:'uci', :'med', :'tt_g24', '2027-11-13', :'p_carlos') \gset x_
select prueba.ok((select format('%s/%s', requeridas, falta) from public.cobertura(:'uci', :'med', '2027-11-13', '2027-11-13') where tipo_turno_id = :'tt_m6') = '0/0'
                 and (select de_mas from public.cobertura(:'uci', :'med', '2027-11-13', '2027-11-13') where tipo_turno_id = :'tt_g24') = 0,
  'el fin de semana la segunda de la guardia ocupa el lugar del de 6');
select prueba.ok(prueba.mensaje(format('select public.asignar_turno(%L, %L, %L, %L, %L)', :'uci', :'med', :'tt_m6', '2027-11-13', :'p_jorge'))
  = 'El turno de mañana 6 h no hace falta el sábado 13/11/2027: el turno de guardia 24 h va con 2 personas (Bea Prueba Dos, Carlos Prueba Tres).',
  'y el de 6 de ese sábado no hace falta');
select prueba.ok(public.publicar_turnos(:'uci', :'med', '2027-11-08', '2027-11-14') = 7, 'la semana con guardias dobles se publica sin avisos');

-- Festivos de la unidad que se repiten cada año (en Miramar, el 24 y el 31 de diciembre)
insert into public.festivos (entidad_id, nodo_id, fecha, nombre, ambito, cada_anio) values
  (:'entidad', :'uci', '2026-12-24', 'Nochebuena', 'local', true),
  (:'entidad', :'uci', '2026-12-31', 'Nochevieja', 'local', true);
select prueba.ok((select string_agg(distinct format('%s %s', clase, festivo), ',') from public.cobertura(:'uci', :'med', '2027-12-24', '2027-12-24')) = 'festivo Nochebuena'
                 and (select string_agg(distinct format('%s %s', clase, festivo), ',') from public.cobertura(:'uci', :'med', '2028-12-31', '2028-12-31')) = 'festivo Nochevieja',
  'el 24 y el 31 de diciembre de la UCI se repiten solos los años siguientes');
select prueba.ok((select clase from public.cobertura(:'uci', :'med', '2026-12-23', '2026-12-23') limit 1) = 'laborable',
  'el día de antes sigue siendo laborable');
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'uci', :'med', :'tt_g24', :'p_ana', timestamp '2027-12-24 08:00' at time zone 'Europe/Madrid', timestamp '2027-12-25 08:00' at time zone 'Europe/Madrid')
  returning id as t_nochebuena \gset
select prueba.ok((select string_agg(format('%s=%s', clase, minutos), ',') from public.horas_por_clase(:'uci', '2027-12-24', '2027-12-24', array['borrador']) where persona_id = :'p_ana') = 'festivo=1440',
  'una guardia de Nochebuena a Navidad cuenta entera como festivo: el 24 se repite y el 25 es del calendario');
delete from public.turnos where id = :'t_nochebuena';
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, false) \gset x_
set role service_role;
select prueba.error(format('update public.festivos set cada_anio = true where nodo_id = %L and fecha = %L', :'raiz', '2027-12-25'),
  '23514', 'sin una persona detrás, uno del calendario público no se repite: la tabla lo impide');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_

-- Cualquier festivo se abre: se dice su ámbito y si se repite cada año en su fecha
update public.festivos set ambito = 'local' where nodo_id = :'raiz' and fecha = '2027-03-29';
select prueba.ok((select format('%s/%s', ambito, origen) from public.festivos where nodo_id = :'raiz' and fecha = '2027-03-29') = 'local/calendario_publico',
  'el jefe abre el Lunes de Pascua y dice que es local: sigue siendo del calendario');
update public.festivos set ambito = null where nodo_id = :'raiz' and fecha = '2027-03-29';
select prueba.ok((select ambito is null from public.festivos where nodo_id = :'raiz' and fecha = '2027-03-29'), 'o que es del centro');
update public.festivos set ambito = 'regional' where nodo_id = :'raiz' and fecha = '2027-03-29';
update public.festivos set cada_anio = true where nodo_id = :'raiz' and fecha = '2027-12-25';
select prueba.ok((select format('%s/%s/%s/%s/%s', origen, estado, cada_anio, fuente is not null, revisado_por = :'p_jorge'::uuid)
                  from public.festivos where nodo_id = :'raiz' and fecha = '2027-12-25') = 'manual/confirmado/t/t/t',
  'si dice que Navidad se repite cada año en su fecha, pasa a manual con su nombre y recuerda de dónde vino');
select prueba.error(format('update public.festivos set origen = %L where nodo_id = %L and fecha = %L', 'calendario_publico', :'raiz', '2027-12-25'),
  'no se cambia', 'y no vuelve a ser del calendario');
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, false) \gset x_
set role service_role;
select prueba.ok(public.proponer_festivos(:'raiz', 2028, '[{"fecha":"2028-01-01","nombre":"Año Nuevo","ambito":"nacional"},{"fecha":"2028-12-25","nombre":"Navidad","ambito":"nacional"}]', 'date-holidays (CC BY-SA 4.0)') = 1,
  'al año siguiente el calendario trae Año Nuevo, pero no Navidad: ya se repite sola');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.ok((select string_agg(distinct format('%s %s', clase, festivo), ',') from public.cobertura(:'uci', :'med', '2028-12-25', '2028-12-25')) = 'festivo Navidad',
  'y el 25 de diciembre de 2028 sigue siendo festivo');
update public.festivos set cada_anio = true where nodo_id = :'raiz' and fecha = '2028-01-01';
select prueba.ok((select format('%s/%s', origen, estado) from public.festivos where nodo_id = :'raiz' and fecha = '2028-01-01') = 'manual/confirmado',
  'uno sin revisar que pasa a repetirse queda revisado');
update public.festivos set cada_anio = false, nombre = 'Año Nuevo (solo 2028)' where nodo_id = :'raiz' and fecha = '2028-01-01';
select prueba.ok((select format('%s/%s/%s', origen, cada_anio, nombre) from public.festivos where nodo_id = :'raiz' and fecha = '2028-01-01') = 'manual/f/Año Nuevo (solo 2028)',
  'ya manual, deja de repetirse y se le cambia el nombre');
-- Los de Semana Santa se repiten con la Pascua de cada año, no en la misma fecha.
select prueba.ok(public.domingo_de_pascua(2026) = '2026-04-05' and public.domingo_de_pascua(2027) = '2027-03-28'
                 and public.domingo_de_pascua(2028) = '2028-04-16' and public.domingo_de_pascua(2038) = '2038-04-25'
                 and public.domingo_de_pascua(2019) = '2019-04-21',
  'el domingo de Pascua de cada año');
update public.festivos set cada_anio = true, pascua = -3 where nodo_id = :'raiz' and fecha = '2027-03-25';
update public.festivos set cada_anio = true, pascua = 1 where nodo_id = :'raiz' and fecha = '2027-03-29';
select prueba.ok((select string_agg(distinct format('%s %s', clase, festivo), ',') from public.cobertura(:'uci', :'med', '2028-04-17', '2028-04-17')) = 'festivo Lunes de Pascua'
                 and (select string_agg(distinct format('%s %s', clase, festivo), ',') from public.cobertura(:'uci', :'med', '2028-04-13', '2028-04-13')) = 'festivo Jueves Santo',
  'el Lunes de Pascua y el Jueves Santo que se repiten con la Pascua caen en 2028 el lunes 17 y el jueves 13 de abril');
select prueba.ok((select string_agg(distinct clase, ',') from public.cobertura(:'uci', :'med', '2028-03-29', '2028-03-29')) = 'laborable',
  'y no en la fecha de 2027: el miércoles 29 de marzo de 2028 es laborable');
select set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, false) \gset x_
set role service_role;
select prueba.ok(public.proponer_festivos(:'raiz', 2028, '[{"fecha":"2028-04-13","nombre":"Jueves Santo","ambito":"regional"},{"fecha":"2028-04-17","nombre":"Lunes de Pascua","ambito":"regional"}]', 'date-holidays (CC BY-SA 4.0)') = 0,
  'el calendario público ya no los trae: se repiten solos');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
update public.festivos set cada_anio = false where nodo_id = :'raiz' and fecha = '2027-03-25';
select prueba.ok((select pascua is null from public.festivos where nodo_id = :'raiz' and fecha = '2027-03-25'),
  'si deja de repetirse, deja de seguir la Pascua');
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
update public.festivos set ambito = 'local' where nodo_id = :'raiz' and fecha = '2027-03-01';
select prueba.ok((select ambito from public.festivos where nodo_id = :'raiz' and fecha = '2027-03-01') = 'regional', 'una médica no cambia el ámbito');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_

\echo '== 13c. Formato de la planilla: lo guarda quien importa y no lleva nombres de más'
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
insert into public.formatos_planilla (entidad_id, nodo_id, estamento_id, definicion)
  values (:'entidad', :'uci', :'med', '{"version": 1, "franjas": [{"etiqueta": "M", "nombre": "mañana", "inicio": "09:00", "fin": "15:00"}], "tipos": [], "combinar": ["N"], "otrasMarcas": "deducir", "huecos": "primero"}')
  returning id as fp_med \gset
select prueba.ok((select count(*) from public.formatos_planilla where nodo_id = :'uci') = 1, 'el jefe guarda el formato de la planilla de su unidad');
select prueba.ok((select count(*) from public.cambios where tabla = 'formatos_planilla' and fila_id = :'fp_med') = 1, 'y queda en el registro de cambios');
select prueba.error(format('insert into public.formatos_planilla (entidad_id, nodo_id, estamento_id, definicion) values (%L, %L, %L, %L)',
  :'entidad', :'uci', :'med', '{"version": 1, "franjas": [], "tipos": []}'), '23505', 'cada unidad y estamento tienen un solo formato');
select prueba.error(format('insert into public.formatos_planilla (entidad_id, nodo_id, estamento_id, definicion) values (%L, %L, %L, %L)',
  :'entidad', :'uci', :'enf', '{"franjas": []}'), '23514', 'un formato sin versión, franjas o tipos se rechaza');
insert into public.formatos_planilla (entidad_id, nodo_id, estamento_id, definicion)
  values (:'entidad', :'uci', :'enf', '{"version": 1, "franjas": [], "tipos": []}') returning id as fp_enf \gset
insert into public.nombres_planilla (entidad_id, formato_id, texto, persona_id) values (:'entidad', :'fp_med', 'Prueba Dos', :'p_bea');
insert into public.nombres_planilla (entidad_id, formato_id, texto, persona_id) values (:'entidad', :'fp_enf', 'Dani', :'p_dani');
select prueba.error(format('insert into public.nombres_planilla (entidad_id, formato_id, texto, persona_id) values (%L, %L, %L, %L)',
  :'entidad', :'fp_med', ' prueba dos', :'p_carlos'), '23505', 'un nombre de la planilla no puede ser de dos personas, aunque cambien las mayúsculas');
select prueba.ok((select count(*) from public.cambios where tabla = 'nombres_planilla') = 0, 'los nombres de la planilla no van al registro de cambios, que no se borra');
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.ok((select count(*) from public.formatos_planilla) = 0 and (select count(*) from public.nombres_planilla) = 0,
  'una médica no ve el formato ni los nombres de la planilla');
select prueba.error(format('insert into public.formatos_planilla (entidad_id, nodo_id, estamento_id, definicion) values (%L, %L, %L, %L)',
  :'entidad', :'scl', :'med', '{"version": 1, "franjas": [], "tipos": []}'), 'row-level security', 'ni puede guardar uno');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_

\echo '== 13d. Importar la planilla: días nuevos, guardia partida, lo publicado con aviso y sin pisar lo pendiente'
-- Una unidad con los turnos de Miramar (G24, D12 y M6 a las 09:00) y su cobertura con la guardia
-- doble. Semana del lunes 7 de febrero de 2028, lejos de las fechas de las otras pruebas.
reset role;
create function prueba.tr(p_persona uuid, p_inicio text, p_fin text) returns jsonb language sql as $$
  select jsonb_build_object('persona_id', p_persona, 'inicio', p_inicio, 'fin', p_fin) $$;
create function prueba.tu(p_tipo uuid, variadic p_tramos jsonb[]) returns jsonb language sql as $$
  select jsonb_build_object('tipo_turno_id', p_tipo, 'tramos', to_jsonb(p_tramos)) $$;
create function prueba.dia(p_fecha date, variadic p_turnos jsonb[]) returns jsonb language sql as $$
  select jsonb_build_object('fecha', p_fecha, 'turnos', to_jsonb(p_turnos)) $$;
grant execute on function prueba.tr(uuid, text, text), prueba.tu(uuid, jsonb[]), prueba.dia(date, jsonb[]) to authenticated;
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
insert into public.nodos (entidad_id, padre_id, nombre, tipo) values (:'entidad', :'uci', 'UCI Importada', 'unidad') returning id as im_uci \gset
insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos, nocturno, color)
  values (:'entidad', :'im_uci', :'med', 'G24', 'Guardia 24 h', '09:00', 1440, true, 'rosa') returning id as im_g24 \gset
insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos, color)
  values (:'entidad', :'im_uci', :'med', 'D12', 'Día 12 h', '09:00', 720, 'verde') returning id as im_d12 \gset
insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos, color)
  values (:'entidad', :'im_uci', :'med', 'M6', 'Mañana 6 h', '09:00', 360, 'ambar') returning id as im_m6 \gset
select public.definir_cobertura(:'im_uci', :'med', jsonb_build_array(
  jsonb_build_object('tipo_turno_id', :'im_m6', 'clase', 'laborable', 'requeridas', 1),
  jsonb_build_object('tipo_turno_id', :'im_d12', 'clase', 'laborable', 'requeridas', 1),
  jsonb_build_object('tipo_turno_id', :'im_g24', 'clase', 'laborable', 'requeridas', 1, 'reemplaza_tipo_id', :'im_d12'),
  jsonb_build_object('tipo_turno_id', :'im_m6', 'clase', 'fin_de_semana', 'requeridas', 1),
  jsonb_build_object('tipo_turno_id', :'im_d12', 'clase', 'fin_de_semana', 'requeridas', 0),
  jsonb_build_object('tipo_turno_id', :'im_g24', 'clase', 'fin_de_semana', 'requeridas', 1, 'reemplaza_tipo_id', :'im_m6')),
  '2028-01-01') \gset x_
-- lunes: los tres turnos; martes: la guardia partida (mañana Carlos, tarde y noche Jorge) y nadie
-- en el de 12 ni en el de 6; sábado: guardia doble.
select jsonb_build_array(
  prueba.dia('2028-02-07', prueba.tu(:'im_g24', prueba.tr(:'p_ana', '09:00', '09:00')),
                           prueba.tu(:'im_d12', prueba.tr(:'p_bea', '09:00', '21:00')),
                           prueba.tu(:'im_m6', prueba.tr(:'p_carlos', '09:00', '15:00'))),
  prueba.dia('2028-02-08', prueba.tu(:'im_g24', prueba.tr(:'p_carlos', '09:00', '15:00'), prueba.tr(:'p_jorge', '15:00', '09:00'))),
  prueba.dia('2028-02-12', prueba.tu(:'im_g24', prueba.tr(:'p_ana', '09:00', '09:00')),
                           prueba.tu(:'im_g24', prueba.tr(:'p_bea', '09:00', '09:00'))))::text as im_dias \gset
select '{"version": 1, "franjas": [{"etiqueta": "M", "nombre": "mañana", "inicio": "09:00", "fin": "15:00"}], "tipos": [], "combinar": ["N"], "otrasMarcas": "deducir", "huecos": "primero"}' as im_formato \gset

select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.error(format('select public.importar_turnos(%L, %L, %L)', :'im_uci', :'med', :'im_dias'), 'permiso', 'una médica no importa la planilla');

select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select public.importar_turnos(:'im_uci', :'med', :'im_dias'::jsonb, :'im_formato'::jsonb,
  jsonb_build_array(jsonb_build_object('texto', 'Prueba Dos B.', 'persona_id', :'p_bea'))) as im_r1 \gset
select prueba.ver('primera importación', :'im_r1');
select prueba.ok((:'im_r1'::jsonb ->> 'creados')::int = 6 and (:'im_r1'::jsonb ->> 'borrados')::int = 0 and (:'im_r1'::jsonb ->> 'anulados')::int = 0,
  'la primera importación crea los seis turnos de los tres días');
select prueba.ok((select count(*) from public.turnos where nodo_id = :'im_uci' and estado = 'borrador') = 7
  and (select count(*) from public.turnos where nodo_id = :'im_uci' and estado = 'fraccionado') = 1,
  'todo entra en borrador; la guardia partida, como turno fraccionado con sus dos tramos');
select prueba.ok((select (inicio at time zone 'Europe/Madrid')::text || ' ' || (fin at time zone 'Europe/Madrid')::text
  from public.turnos where nodo_id = :'im_uci' and persona_id = :'p_ana' and inicio < '2028-02-10') = '2028-02-07 09:00:00 2028-02-08 09:00:00',
  'la guardia de 24 h va de las 09:00 a las 09:00 del día siguiente');
select prueba.ok((select count(*) from public.turnos h join public.turnos o on o.id = h.turno_origen_id
  where o.nodo_id = :'im_uci' and o.estado = 'fraccionado' and h.persona_id in (:'p_carlos', :'p_jorge')) = 2,
  'cada tramo de la guardia partida apunta a su turno');
select prueba.ok((select string_agg(e ->> 'sigla' || ' falta ' || (e ->> 'falta'), ', ' order by e ->> 'sigla') from jsonb_array_elements(:'im_r1'::jsonb -> 'cobertura') e)
  = 'D12 falta 1, M6 falta 1', 'avisa sin frenar de lo que falta el martes, y la guardia doble del sábado no sobra');
select prueba.ok((select count(*) from public.formatos_planilla where nodo_id = :'im_uci') = 1
  and (select persona_id from public.nombres_planilla n join public.formatos_planilla f on f.id = n.formato_id where f.nodo_id = :'im_uci') = :'p_bea',
  'guarda el formato de la planilla y cómo llama a cada persona');

select public.importar_turnos(:'im_uci', :'med', :'im_dias'::jsonb) as im_r2 \gset
select prueba.ok((:'im_r2'::jsonb ->> 'creados')::int = 0 and (:'im_r2'::jsonb ->> 'borrados')::int = 0,
  'volver a subir la misma planilla no cambia nada');

-- el lunes cambia el de 12 h: de Bea a Jorge
select jsonb_build_array(
  prueba.dia('2028-02-07', prueba.tu(:'im_g24', prueba.tr(:'p_ana', '09:00', '09:00')),
                           prueba.tu(:'im_d12', prueba.tr(:'p_jorge', '09:00', '21:00')),
                           prueba.tu(:'im_m6', prueba.tr(:'p_carlos', '09:00', '15:00'))))::text as im_lunes \gset
select public.importar_turnos(:'im_uci', :'med', :'im_lunes'::jsonb) as im_r3 \gset
select prueba.ok((:'im_r3'::jsonb ->> 'creados')::int = 1 and (:'im_r3'::jsonb ->> 'borrados')::int = 1,
  'un día en borrador que cambia: se borra lo que sobra y entra lo nuevo; lo igual no se toca');
select prueba.ok((select count(*) from public.turnos where nodo_id = :'im_uci' and persona_id = :'p_bea' and estado = 'borrador' and inicio < '2028-02-10') = 0,
  'Bea ya no está el lunes');

select prueba.error(format('select public.importar_turnos(%L, %L, %L)', :'im_uci', :'med',
  jsonb_build_array(prueba.dia('2028-02-09', prueba.tu(:'im_g24', prueba.tr(:'p_bea', '09:00', '09:00')),
                                             prueba.tu(:'im_m6', prueba.tr(:'p_bea', '09:00', '15:00'))))),
  'se cruzan', 'una persona con dos turnos que se cruzan en la planilla se rechaza, con el día');
select prueba.ok((select count(*) from public.turnos where nodo_id = :'im_uci' and inicio::date = '2028-02-09') = 0, 'y no deja nada a medias');

select public.publicar_turnos(:'im_uci', :'med', '2028-02-07', '2028-02-13') as im_pub \gset
select prueba.ok(:'im_pub'::int = 7, 'lo importado se publica, con la guardia doble del sábado dentro de lo previsto');

-- Bea pide ceder su guardia del sábado a Jorge: mientras esté pendiente, el sábado no se cambia
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select id as im_t_bea from public.turnos where nodo_id = :'im_uci' and persona_id = :'p_bea' and estado = 'publicado' \gset
select public.proponer_traspaso(:'im_t_bea', :'p_jorge', 'Me viene mal') as im_sol \gset
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select jsonb_build_array(
  prueba.dia('2028-02-12', prueba.tu(:'im_g24', prueba.tr(:'p_ana', '09:00', '09:00')),
                           prueba.tu(:'im_g24', prueba.tr(:'p_carlos', '09:00', '09:00'))))::text as im_sabado \gset
select prueba.error(format('select public.importar_turnos(%L, %L, %L)', :'im_uci', :'med', :'im_sabado'),
  'solicitud pendiente', 'un día con una solicitud pendiente sobre lo que cambiaría no se toca');
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select public.cancelar_solicitud(:'im_sol') \gset x_
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select public.importar_turnos(:'im_uci', :'med', :'im_sabado'::jsonb) as im_r4 \gset
select prueba.ok((:'im_r4'::jsonb ->> 'anulados')::int = 1 and (:'im_r4'::jsonb ->> 'creados')::int = 1 and (:'im_r4'::jsonb ->> 'avisados')::int = 2,
  'en un día publicado, lo que sale se anula y lo que entra queda publicado, con aviso a los dos');
select prueba.ok((select estado from public.turnos where id = :'im_t_bea') = 'anulado'
  and (select estado from public.turnos where nodo_id = :'im_uci' and persona_id = :'p_carlos' and inicio::date = '2028-02-12') = 'publicado',
  'la guardia de Bea queda anulada y la de Carlos, publicada');
reset role;
select prueba.ok((select count(*) from public.avisos where persona_id = :'p_bea' and asunto = 'Cambios en el cuadrante publicado' and cuerpo like '%Ya no tienes%') = 1
  and (select count(*) from public.avisos where persona_id = :'p_carlos' and asunto = 'Cambios en el cuadrante publicado' and cuerpo like '%Tienes un%') = 1,
  'cada uno recibe un aviso con lo suyo');
set role authenticated;
select prueba.ok((select count(*) from public.cobertura(:'im_uci', :'med', '2028-02-12', '2028-02-12') where de_mas > 0 or falta > 0) = 0,
  'el sábado sigue cubierto como se prevé');

\echo '== 13e. Pase de guardia, secuencias que rellenan huecos, ausencias y cambios directos'
-- En la unidad importada de 13d, que tiene los turnos de Miramar. La guardia de 24 h paga 60
-- minutos de pase a quien la cierra; el horario sigue siendo de 09:00 a 09:00.
reset role;
update public.tipos_turno set minutos_pase = 60 where id = :'im_g24';
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado) values
  (:'entidad', :'im_uci', :'med', :'im_g24', :'p_bea', timestamp '2028-03-06 09:00' at time zone 'Europe/Madrid', timestamp '2028-03-07 09:00' at time zone 'Europe/Madrid', 'realizado')
  returning id as e_g24 \gset
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado) values
  (:'entidad', :'im_uci', :'med', :'im_d12', :'p_carlos', timestamp '2028-03-07 09:00' at time zone 'Europe/Madrid', timestamp '2028-03-07 21:00' at time zone 'Europe/Madrid', 'realizado')
  returning id as e_d12 \gset
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado) values
  (:'entidad', :'im_uci', :'med', :'im_g24', :'p_ana', timestamp '2028-03-09 09:00' at time zone 'Europe/Madrid', timestamp '2028-03-10 09:00' at time zone 'Europe/Madrid', 'publicado')
  returning id as e_partida \gset
select prueba.ok((select sum(minutos) from public.movimientos where turno_id = :'e_g24' and tipo = 'realizado') = 1500,
  'la guardia de 24 h suma 25 h: el pase de la mañana se paga a quien la cierra');
select prueba.ok((select sum(minutos) from public.movimientos where turno_id = :'e_d12' and tipo = 'realizado') = 720,
  'el de 12 h de día no lleva pase');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select public.fraccionar_turno(:'e_partida', jsonb_build_array(
  jsonb_build_object('inicio', timestamp '2028-03-09 09:00' at time zone 'Europe/Madrid', 'fin', timestamp '2028-03-09 21:00' at time zone 'Europe/Madrid', 'persona_id', :'p_carlos'),
  jsonb_build_object('inicio', timestamp '2028-03-09 21:00' at time zone 'Europe/Madrid', 'fin', timestamp '2028-03-10 09:00' at time zone 'Europe/Madrid', 'persona_id', :'p_jorge'))) \gset x_
reset role;
update public.turnos set estado = 'realizado' where turno_origen_id = :'e_partida';
select prueba.ok((select string_agg(pe.nombre || ' ' || (select sum(m.minutos) from public.movimientos m where m.turno_id = t.id and m.tipo = 'realizado'), ', ' order by t.inicio)
  from public.turnos t join public.personas pe on pe.id = t.persona_id where t.turno_origen_id = :'e_partida') = 'Carlos 720, Jorge 780',
  'en una guardia partida, el pase es de quien hace la noche y la cierra: 13 h');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select prueba.ok((select sum(minutos) from public.horas_por_clase(:'im_uci', '2028-03-06', '2028-03-10')) = 1500 + 720 + 720 + 780,
  'el informe por clase de día cuenta el pase igual que el libro de horas');

-- Secuencias: semana del lunes 3 de abril de 2028. Una G24 cada tres días para Ana, Bea y Carlos,
-- desfasadas para que cada día le toque a uno, y un D12 diario para Jorge desde el jueves. Jorge ya
-- tiene a mano la guardia del martes, Carlos una mañana el miércoles y una baja el sábado.
insert into public.ciclos (entidad_id, nodo_id, estamento_id, nombre) values (:'entidad', :'im_uci', :'med', 'G24 cada tres días') returning id as e_ciclo_g \gset
insert into public.pasos (entidad_id, ciclo_id, orden, tipo_turno_id) values
  (:'entidad', :'e_ciclo_g', 0, :'im_g24'), (:'entidad', :'e_ciclo_g', 1, null), (:'entidad', :'e_ciclo_g', 2, null);
insert into public.ciclos (entidad_id, nodo_id, estamento_id, nombre) values (:'entidad', :'im_uci', :'med', 'D12 a diario') returning id as e_ciclo_d \gset
insert into public.pasos (entidad_id, ciclo_id, orden, tipo_turno_id) values (:'entidad', :'e_ciclo_d', 0, :'im_d12');
insert into public.rotaciones (entidad_id, persona_id, ciclo_id, nodo_id, estamento_id, ancla, desde) values
  (:'entidad', :'p_ana', :'e_ciclo_g', :'im_uci', :'med', '2028-04-03', '2028-04-03'),
  (:'entidad', :'p_bea', :'e_ciclo_g', :'im_uci', :'med', '2028-04-04', '2028-04-03'),
  (:'entidad', :'p_carlos', :'e_ciclo_g', :'im_uci', :'med', '2028-04-05', '2028-04-03'),
  (:'entidad', :'p_jorge', :'e_ciclo_d', :'im_uci', :'med', '2028-04-03', '2028-04-06');
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'im_uci', :'med', :'im_g24', :'p_jorge', timestamp '2028-04-04 09:00' at time zone 'Europe/Madrid', timestamp '2028-04-05 09:00' at time zone 'Europe/Madrid')
  returning id as e_manual \gset
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'im_uci', :'med', :'im_m6', :'p_carlos', timestamp '2028-04-05 09:00' at time zone 'Europe/Madrid', timestamp '2028-04-05 15:00' at time zone 'Europe/Madrid');
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select public.pedir_ausencia(:'entidad', 'no_disponible', timestamp '2028-04-08 00:00' at time zone 'Europe/Madrid', timestamp '2028-04-09 00:00' at time zone 'Europe/Madrid') as e_baja \gset
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.ok((select count(*) from public.avisos where asunto = 'Baja' and cuerpo like 'Carlos Prueba Tres no estará disponible del 08/04/2028 al 09/04/2028. No tiene turnos%') = 1,
  'una baja sin turnos llega al jefe como aviso, sin esperar aprobación');
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select prueba.ok(public.materializar_ciclos(:'im_uci', :'med', '2028-04-03', '2028-04-09') = 6, 'las secuencias ponen seis turnos');
select prueba.ok((select string_agg(to_char(inicio at time zone 'Europe/Madrid', 'DD') || ' ' || pe.nombre, ', ' order by inicio)
  from public.turnos t join public.personas pe on pe.id = t.persona_id
  where t.nodo_id = :'im_uci' and t.tipo_turno_id = :'im_g24' and t.origen = 'ciclo') = '03 Ana, 06 Ana, 07 Bea, 09 Ana',
  'una guardia por día, solo donde falta: el martes ya estaba la de Jorge, el miércoles Carlos tiene la mañana y el sábado está de baja');
select prueba.ok((select string_agg(to_char(inicio at time zone 'Europe/Madrid', 'DD'), ',' order by inicio)
  from public.turnos where nodo_id = :'im_uci' and tipo_turno_id = :'im_d12' and origen = 'ciclo') = '06,07',
  'el de 12 h desde el jueves y solo en días laborables, como pide la cobertura');
select prueba.ok((select persona_id = :'p_jorge'::uuid and origen = 'manual' and estado = 'borrador' from public.turnos where id = :'e_manual'), 'lo que ya estaba no se toca');
select prueba.ok(public.materializar_ciclos(:'im_uci', :'med', '2028-04-03', '2028-04-09') = 0, 'repetirlo no añade nada');
select prueba.ok(public.publicar_turnos(:'im_uci', :'med', '2028-04-03', '2028-04-09') = 8, 'la semana se publica');
select prueba.ok(public.materializar_ciclos(:'im_uci', :'med', '2028-04-03', '2028-04-09') = 0, 'y sobre lo publicado tampoco');

-- Cambios directos: Carlos es coordinador de la unidad importada.
reset role;
insert into public.cargos (entidad_id, persona_id, nodo_id, estamento_id, escalon_id) values (:'entidad', :'p_carlos', :'im_uci', :'med', :'esc_coord');
set role authenticated;
select t.id as e_ana06 from public.turnos t where t.nodo_id = :'im_uci' and t.persona_id = :'p_ana' and t.inicio = timestamp '2028-04-06 09:00' at time zone 'Europe/Madrid' \gset
select t.id as e_bea07 from public.turnos t where t.nodo_id = :'im_uci' and t.persona_id = :'p_bea' and t.inicio = timestamp '2028-04-07 09:00' at time zone 'Europe/Madrid' \gset
select t.id as e_ana09 from public.turnos t where t.nodo_id = :'im_uci' and t.persona_id = :'p_ana' and t.inicio = timestamp '2028-04-09 09:00' at time zone 'Europe/Madrid' \gset
select t.id as e_jorge07 from public.turnos t where t.nodo_id = :'im_uci' and t.persona_id = :'p_jorge' and t.inicio = timestamp '2028-04-07 09:00' at time zone 'Europe/Madrid' \gset
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.error(format('select public.permutar_turnos(%L, %L)', :'e_ana06', :'e_bea07'), 'permiso', 'una médica no permuta turnos ajenos por su cuenta');
select prueba.error(format('select public.liberar_turno(%L)', :'e_ana09'), 'permiso', 'ni los libera');
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select public.permutar_turnos(:'e_ana06', :'e_bea07') \gset x_
select prueba.ok((select persona_id from public.turnos where id = :'e_ana06') = :'p_bea'::uuid and (select persona_id from public.turnos where id = :'e_bea07') = :'p_ana'::uuid
  and (select origen from public.turnos where id = :'e_ana06') = 'permuta', 'el coordinador permuta dos guardias de una vez');
select prueba.error(format('select public.reasignar_turno(%L, %L)', :'e_jorge07', :'p_bea'), 'No se puede', 'reasignar respeta las reglas: Bea saldría de la guardia y seguiría 12 h más');
select prueba.error(format('select public.reasignar_turno(%L, %L)', :'e_jorge07', :'p_ana'), 'se cruza', 'ni deja a nadie con dos turnos a la vez');
select public.reasignar_turno(:'e_jorge07', :'p_carlos') \gset x_
select prueba.ok((select persona_id = :'p_carlos'::uuid and origen = 'ajuste' and estado = 'publicado' from public.turnos where id = :'e_jorge07'), 'reasignado, sigue publicado');
select public.liberar_turno(:'e_ana09') as e_oferta \gset
select prueba.ok((select persona_id is null from public.turnos where id = :'e_ana09')
  and (select estado = 'abierta' and creada_por = :'p_carlos'::uuid from public.ofertas where id = :'e_oferta'), 'liberar deja el turno sin nadie y abierto a quien se apunte');
select prueba.error(format('select public.liberar_turno(%L)', :'e_ana09'), 'ya está libre', 'no se libera dos veces');
reset role;
select prueba.ok((select count(*) from public.avisos where persona_id = :'p_ana' and asunto = 'Te liberaron un turno') = 1
  and (select count(*) from public.avisos where asunto = 'Turno libre' and cuerpo like '%09/04/2028%') = 2
  and (select count(*) from public.avisos where asunto = 'Turno libre' and persona_id in (:'p_ana', :'p_carlos')) = 0,
  'Ana sabe que ya no lo tiene y a Bea y a Jorge les llega que está libre');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select public.apuntarse(:'e_oferta') \gset x_
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select public.asignar_oferta(:'e_oferta', :'p_bea') \gset x_
select prueba.ok((select persona_id = :'p_bea'::uuid and origen = 'oferta' from public.turnos where id = :'e_ana09'), 'y después el coordinador se lo da a quien se apuntó');

-- Ausencias: un curso avisa del cruce y la guardia sigue; unas vacaciones esperan al jefe.
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select public.pedir_ausencia(:'entidad', 'curso_congreso', timestamp '2028-04-06 15:00' at time zone 'Europe/Madrid', timestamp '2028-04-06 20:00' at time zone 'Europe/Madrid', 'Curso de ventilación') as e_curso \gset
select prueba.ok((select estado from public.ausencias where id = :'e_curso') = 'aprobada', 'un curso entra directo');
select prueba.ok((select persona_id from public.turnos where id = :'e_ana06') = :'p_bea'::uuid, 'y la guardia que se cruza sigue a nombre de Bea');
select prueba.ok((select count(*) from public.avisos where asunto = 'Se cruza con tus turnos') = 1, 'a Bea le avisa del cruce');
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select prueba.ok((select count(*) from public.avisos where asunto = 'Una ausencia se cruza con turnos' and cuerpo like 'Bea Prueba Dos registró un curso o congreso y tiene 1 turno%') = 1,
  'al coordinador también');
select prueba.ok((select count(*) from public.turnos_por_cambiar(:'im_uci', timestamp '2028-04-03' at time zone 'Europe/Madrid', timestamp '2028-04-10' at time zone 'Europe/Madrid') where turno_id = :'e_ana06') = 0,
  'un curso no deja la guardia por cubrir');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select public.pedir_ausencia(:'entidad', 'vacaciones', timestamp '2028-04-04 00:00' at time zone 'Europe/Madrid', timestamp '2028-04-05 00:00' at time zone 'Europe/Madrid') as e_vac \gset
select prueba.ok((select estado from public.ausencias where id = :'e_vac') = 'solicitada'
  and (select count(*) from public.turnos_por_cambiar(:'im_uci', timestamp '2028-04-03' at time zone 'Europe/Madrid', timestamp '2028-04-10' at time zone 'Europe/Madrid')) = 0,
  'unas vacaciones esperan aprobación y mientras tanto no cambian nada');
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select (public.resolver_ausencia(:'e_vac', true))[1] as e_vac_turno \gset
select prueba.ok(:'e_vac_turno'::uuid = :'e_manual'::uuid
  and (select count(*) from public.turnos_por_cambiar(:'im_uci', timestamp '2028-04-03' at time zone 'Europe/Madrid', timestamp '2028-04-10' at time zone 'Europe/Madrid') where turno_id = :'e_manual') = 1,
  'aprobadas, la guardia de Jorge queda por cubrir');

-- Un curso no impide que el turno pase a hecho con sus horas.
reset role;
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado) values
  (:'entidad', :'im_uci', :'med', :'im_m6', :'p_bea', now() - interval '3 days', now() - interval '3 days' + interval '6 hours', 'publicado')
  returning id as e_pasado \gset
insert into public.ausencias (entidad_id, persona_id, tipo, detalle, inicio, fin, estado)
  values (:'entidad', :'p_bea', 'curso_congreso', 'Jornada', now() - interval '3 days', now() - interval '3 days' + interval '2 hours', 'aprobada');
set role service_role;
select public.marcar_realizados() \gset x_
reset role;
select prueba.ok((select estado from public.turnos where id = :'e_pasado') = 'realizado'
  and (select sum(minutos) from public.movimientos where turno_id = :'e_pasado' and tipo = 'realizado') = 360,
  'un turno que se cruzó con un curso pasa a hecho y suma sus horas');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_

\echo '== 13f. El cuadrante en la mano: cambiar un turno de día y quitarlo'
-- En la unidad importada, mayo de 2028 y el cambio de hora de marzo. Carlos es coordinador.
reset role;
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'im_uci', :'med', :'im_g24', :'p_ana', timestamp '2028-05-02 09:00' at time zone 'Europe/Madrid', timestamp '2028-05-03 09:00' at time zone 'Europe/Madrid')
  returning id as q_borr \gset
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'im_uci', :'med', :'im_g24', :'p_jorge', timestamp '2028-03-24 09:00' at time zone 'Europe/Madrid', timestamp '2028-03-25 09:00' at time zone 'Europe/Madrid')
  returning id as q_hora \gset
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado, publicado_en) values
  (:'entidad', :'im_uci', :'med', :'im_g24', :'p_bea', timestamp '2028-05-10 09:00' at time zone 'Europe/Madrid', timestamp '2028-05-11 09:00' at time zone 'Europe/Madrid', 'publicado', now())
  returning id as q_pub \gset
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado, publicado_en) values
  (:'entidad', :'im_uci', :'med', :'im_g24', :'p_ana', timestamp '2028-05-16 09:00' at time zone 'Europe/Madrid', timestamp '2028-05-17 09:00' at time zone 'Europe/Madrid', 'publicado', now())
  returning id as q_pub2 \gset
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'im_uci', :'med', :'im_g24', :'p_carlos', timestamp '2028-05-20 09:00' at time zone 'Europe/Madrid', timestamp '2028-05-21 09:00' at time zone 'Europe/Madrid')
  returning id as q_partb \gset
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado, publicado_en) values
  (:'entidad', :'im_uci', :'med', :'im_g24', :'p_jorge', timestamp '2028-05-24 09:00' at time zone 'Europe/Madrid', timestamp '2028-05-25 09:00' at time zone 'Europe/Madrid', 'publicado', now())
  returning id as q_partp \gset
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado) values
  (:'entidad', :'im_uci', :'med', :'im_m6', :'p_bea', timestamp '2028-05-01 09:00' at time zone 'Europe/Madrid', timestamp '2028-05-01 15:00' at time zone 'Europe/Madrid', 'realizado')
  returning id as q_hecho \gset
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.error(format('select public.mover_turno(%L, %L)', :'q_borr', '2028-05-04'), 'permiso', 'una médica no cambia turnos de día');
select prueba.error(format('select public.quitar_turno(%L)', :'q_borr'), 'permiso', 'ni los quita');
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select public.mover_turno(:'q_borr', '2028-05-04') \gset x_
select prueba.ok((select format('%s %s %s', to_char(inicio at time zone 'Europe/Madrid', 'DD HH24:MI'), to_char(fin at time zone 'Europe/Madrid', 'DD HH24:MI'), estado)
                  from public.turnos where id = :'q_borr') = '04 09:00 05 09:00 borrador'
                 and (select persona_id from public.turnos where id = :'q_borr') = :'p_ana'::uuid,
  'el coordinador pasa la guardia de Ana del martes al jueves: mismo horario, misma persona, sigue en borrador');
select public.mover_turno(:'q_hora', '2028-03-25') \gset x_
select prueba.ok((select format('%s-%s %s', to_char(inicio at time zone 'Europe/Madrid', 'DD HH24:MI'), to_char(fin at time zone 'Europe/Madrid', 'DD HH24:MI'), (extract(epoch from fin - inicio) / 3600)::int)
                  from public.turnos where id = :'q_hora') = '25 09:00-26 09:00 23',
  'la que cae en el cambio de hora sigue de 09:00 a 09:00 de reloj (dura 23 h)');
select prueba.error(format('select public.mover_turno(%L, %L)', :'q_borr', '2028-05-04'), 'ya es ese día', 'al mismo día no se mueve');
select prueba.error(format('select public.mover_turno(%L, %L)', :'q_borr', '2028-05-16'), 'se cruza', 'ni encima de otra guardia de la misma persona');
select public.mover_turno(:'q_pub', '2028-05-12') \gset x_
select prueba.ok((select to_char(inicio at time zone 'Europe/Madrid', 'DD') || ' ' || estado from public.turnos where id = :'q_pub') = '12 publicado',
  'una publicada también cambia de día y sigue publicada');
reset role;
select prueba.ok((select count(*) from public.avisos where persona_id = :'p_bea' and asunto = 'Cambió un turno' and cuerpo like '%12/05/2028%') = 1,
  'y a Bea le llega el aviso con el día nuevo');
set role authenticated;
select public.fraccionar_turno(:'q_partb', jsonb_build_array(
  jsonb_build_object('inicio', timestamp '2028-05-20 09:00' at time zone 'Europe/Madrid', 'fin', timestamp '2028-05-20 15:00' at time zone 'Europe/Madrid', 'persona_id', null),
  jsonb_build_object('inicio', timestamp '2028-05-20 15:00' at time zone 'Europe/Madrid', 'fin', timestamp '2028-05-21 09:00' at time zone 'Europe/Madrid', 'persona_id', :'p_carlos'))) \gset x_
select prueba.error(format('select public.mover_turno(%L, %L)', :'q_partb', '2028-05-22'), 'repartido por tramos', 'una repartida por tramos no se cambia de día');
select public.liberar_turno(:'q_pub2') as q_oferta \gset
select prueba.error(format('select public.mover_turno(%L, %L)', :'q_pub2', '2028-05-18'), 'libre', 'ni una que está libre en Turnos libres');
select public.quitar_turno(:'q_borr') as q_n \gset
select prueba.ok(:q_n = 1 and (select count(*) from public.turnos where id = :'q_borr') = 0, 'quitar un borrador lo borra');
select public.quitar_turno((select id from public.turnos where turno_origen_id = :'q_partb' limit 1)) as q_n \gset
select prueba.ok(:q_n = 2
                 and (select count(*) from public.turnos where id = :'q_partb' or turno_origen_id = :'q_partb') = 0,
  'quitar un tramo de una repartida en borrador la quita entera, con el original');
select public.quitar_turno(:'q_pub') as q_n \gset
select prueba.ok(:q_n = 1 and (select estado from public.turnos where id = :'q_pub') = 'anulado', 'una publicada se anula');
reset role;
select prueba.ok((select count(*) from public.avisos where persona_id = :'p_bea' and asunto = 'Se quitó un turno') = 1, 'y a quien la tenía le llega el aviso');
set role authenticated;
select public.quitar_turno(:'q_pub2') as q_n \gset
select prueba.ok(:q_n = 1 and (select estado from public.ofertas where id = :'q_oferta') = 'anulada', 'si estaba libre, deja de estarlo');
select public.fraccionar_turno(:'q_partp', jsonb_build_array(
  jsonb_build_object('inicio', timestamp '2028-05-24 09:00' at time zone 'Europe/Madrid', 'fin', timestamp '2028-05-24 21:00' at time zone 'Europe/Madrid', 'persona_id', :'p_ana'),
  jsonb_build_object('inicio', timestamp '2028-05-24 21:00' at time zone 'Europe/Madrid', 'fin', timestamp '2028-05-25 09:00' at time zone 'Europe/Madrid', 'persona_id', :'p_jorge'))) \gset x_
select public.quitar_turno(:'q_partp') as q_n \gset
select prueba.ok(:q_n = 2
                 and (select string_agg(estado, ',' order by inicio) from public.turnos where turno_origen_id = :'q_partp') = 'anulado,anulado'
                 and (select estado from public.turnos where id = :'q_partp') = 'anulado',
  'una publicada por tramos se anula tramo a tramo, y el original con ellos');
reset role;
select prueba.ok((select count(*) from public.avisos where asunto = 'Se quitó un turno' and persona_id in (:'p_ana', :'p_jorge') and cuerpo like '%24/05/2028%') = 2,
  'con aviso a las dos personas');
set role authenticated;
-- El 24 le toca a Ana por la secuencia de la G24 cada tres días (13e): el día quedó libre.
select public.materializar_ciclos(:'im_uci', :'med', '2028-05-24', '2028-05-24') \gset x_
select prueba.ok((select string_agg(pe.nombre || ' ' || t.estado, ',') from public.turnos t join public.personas pe on pe.id = t.persona_id
                  where t.nodo_id = :'im_uci' and t.tipo_turno_id = :'im_g24' and t.origen = 'ciclo'
                    and (t.inicio at time zone 'Europe/Madrid')::date = '2028-05-24') = 'Ana borrador',
  'y el día queda libre: la secuencia vuelve a poner la guardia');
select prueba.error(format('select public.quitar_turno(%L)', :'q_partp'), 'ya no está', 'quitarla otra vez no hace nada');
select prueba.error(format('select public.quitar_turno(%L)', :'q_hecho'), 'ya está hecho', 'lo hecho no se quita');

\echo '== 13g. Turnos fijos con prioridad, antes que las secuencias'
-- Junio de 2028 en la unidad importada, que tiene las secuencias de 13e (una G24 cada tres días
-- para Ana, Bea y Carlos y un D12 diario para Jorge). Jorge hace todos los martes la tarde y la
-- noche de la guardia y el último sábado la guardia entera; Ana, la guardia del primer y el
-- segundo domingo con la preguardia de la mañana del sábado anterior.
reset role;
insert into public.ausencias (entidad_id, persona_id, tipo, inicio, fin, estado) values
  (:'entidad', :'p_jorge', 'vacaciones', timestamp '2028-06-13 00:00' at time zone 'Europe/Madrid', timestamp '2028-06-14 00:00' at time zone 'Europe/Madrid', 'aprobada');
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'im_uci', :'med', :'im_g24', :'p_carlos', timestamp '2028-06-20 09:00' at time zone 'Europe/Madrid', timestamp '2028-06-21 09:00' at time zone 'Europe/Madrid');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.error(format('insert into public.fijos (entidad_id, persona_id, nodo_id, estamento_id, tipo_turno_id, dia_semana, desde) values (%L, %L, %L, %L, %L, 2, %L)',
  :'entidad', :'p_bea', :'im_uci', :'med', :'im_g24', '2028-06-01'), 'row-level security', 'una médica no se pone turnos fijos');
select prueba.error(format('select public.generar_cuadrante(%L, %L, %L, %L)', :'im_uci', :'med', '2028-06-01', '2028-06-30'), 'permiso', 'ni genera el cuadrante');
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
insert into public.fijos (entidad_id, persona_id, nodo_id, estamento_id, tipo_turno_id, dia_semana, semanas, desplazamiento, desde_hora, hasta_hora, prioridad, desde) values
  (:'entidad', :'p_jorge', :'im_uci', :'med', :'im_g24', 2, null, 0, '15:00', '09:00', 1, '2028-06-01'),
  (:'entidad', :'p_jorge', :'im_uci', :'med', :'im_g24', 6, '{-1}', 0, null, null, 1, '2028-06-01'),
  (:'entidad', :'p_ana', :'im_uci', :'med', :'im_g24', 7, '{1,2}', 0, null, null, 2, '2028-06-01'),
  (:'entidad', :'p_ana', :'im_uci', :'med', :'im_m6', 7, '{1,2}', -1, null, null, 2, '2028-06-01');
select prueba.ok((select count(*) from public.fijos where nodo_id = :'im_uci') = 4, 'el coordinador apunta los turnos fijos de la unidad');
select prueba.error(format('insert into public.fijos (entidad_id, persona_id, nodo_id, estamento_id, tipo_turno_id, dia_semana, semanas, desde) values (%L, %L, %L, %L, %L, 2, %L, %L)',
  :'entidad', :'p_bea', :'im_uci', :'med', :'im_g24', '{6}', '2028-06-01'), '23514', 'no hay sexto martes en un mes');
select public.generar_cuadrante(:'im_uci', :'med', '2028-06-01', '2028-06-30') as g_jun \gset
select prueba.ok((:'g_jun'::jsonb -> 'fijos' ->> 'creados')::int = 7, 'los fijos ponen siete turnos en junio');
select prueba.ok((select string_agg(format('%s %s', o ->> 'fecha', o ->> 'motivo'), '; ' order by o ->> 'fecha') from jsonb_array_elements(:'g_jun'::jsonb -> 'fijos' -> 'omitidos') o)
  = '2028-06-13 tiene una ausencia ese día; 2028-06-20 ya hay G24 ese día',
  'y dicen por qué no ponen el martes 13 (vacaciones de Jorge) ni el 20 (ya había guardia)');
select prueba.ok((select string_agg(format('%s %s-%s', coalesce(pe.nombre, 'nadie'), to_char(t.inicio at time zone 'Europe/Madrid', 'HH24:MI'), to_char(t.fin at time zone 'Europe/Madrid', 'HH24:MI')), ', ' order by t.inicio)
                  from public.turnos t left join public.personas pe on pe.id = t.persona_id
                  where t.turno_origen_id = (select id from public.turnos where nodo_id = :'im_uci' and estado = 'fraccionado' and inicio = timestamp '2028-06-06 09:00' at time zone 'Europe/Madrid'))
  = 'nadie 09:00-15:00, Jorge 15:00-09:00',
  'el martes la guardia va por tramos: la mañana sin cubrir y la tarde y la noche para Jorge');
select prueba.ok((select string_agg(format('%s %s %s', to_char(t.inicio at time zone 'Europe/Madrid', 'DD'), tt.sigla, pe.nombre), ', ' order by t.inicio)
                  from public.turnos t join public.tipos_turno tt on tt.id = t.tipo_turno_id join public.personas pe on pe.id = t.persona_id
                  where t.nodo_id = :'im_uci' and t.estado = 'borrador' and t.turno_origen_id is null
                    and ((pe.id = :'p_ana' and (t.inicio at time zone 'Europe/Madrid')::date in ('2028-06-03', '2028-06-04', '2028-06-10', '2028-06-11')) or (pe.id = :'p_jorge' and tt.sigla = 'G24'))
                    and t.inicio >= timestamp '2028-06-01' at time zone 'Europe/Madrid' and t.inicio < timestamp '2028-07-01' at time zone 'Europe/Madrid')
  = '03 M6 Ana, 04 G24 Ana, 10 M6 Ana, 11 G24 Ana, 24 G24 Jorge',
  'la guardia del primer y el segundo domingo para Ana, con la preguardia del sábado, y el último sábado para Jorge');
select prueba.ok((select count(*) from public.turnos t where t.nodo_id = :'im_uci' and t.tipo_turno_id = :'im_g24' and t.turno_origen_id is null
                    and t.estado in ('borrador', 'fraccionado') and (t.inicio at time zone 'Europe/Madrid')::date in ('2028-06-04', '2028-06-06', '2028-06-11', '2028-06-24', '2028-06-27')) = 5,
  'las secuencias no ponen otra guardia los días de un fijo');
select prueba.ok((select count(*) filter (where t.origen = 'fijo') || '/' || count(*) from public.turnos t
                  where t.nodo_id = :'im_uci' and t.turno_origen_id is null and t.estado in ('borrador', 'fraccionado')
                    and ((t.persona_id = :'p_ana' and (t.inicio at time zone 'Europe/Madrid')::date in ('2028-06-03', '2028-06-04', '2028-06-10', '2028-06-11'))
                      or (t.persona_id = :'p_jorge' and t.tipo_turno_id = :'im_g24' and (t.inicio at time zone 'Europe/Madrid')::date = '2028-06-24')
                      or (t.estado = 'fraccionado' and (t.inicio at time zone 'Europe/Madrid')::date in ('2028-06-06', '2028-06-27')))) = '7/7'
                 and exists (select 1 from public.turnos t where t.nodo_id = :'im_uci' and t.origen = 'ciclo'
                               and t.inicio >= timestamp '2028-06-01' at time zone 'Europe/Madrid' and t.inicio < timestamp '2028-07-01' at time zone 'Europe/Madrid'),
  'lo que ponen los fijos dice que viene de un fijo, y lo de las secuencias, de una secuencia');
select prueba.ok((select count(*) from public.turnos where nodo_id = :'im_uci' and persona_id = :'p_jorge' and tipo_turno_id = :'im_d12'
                    and (inicio at time zone 'Europe/Madrid')::date in ('2028-06-06', '2028-06-27')) = 0
                 and (select count(*) from public.turnos where nodo_id = :'im_uci' and persona_id = :'p_jorge' and tipo_turno_id = :'im_d12'
                    and (inicio at time zone 'Europe/Madrid')::date = '2028-06-20') = 1,
  'ni el D12 de Jorge los martes que hace la tarde y la noche; el martes 20, sin fijo, sí');
select public.generar_cuadrante(:'im_uci', :'med', '2028-06-01', '2028-06-30') as g_jun2 \gset
select prueba.ok((:'g_jun2'::jsonb -> 'fijos' ->> 'creados')::int = 0 and (:'g_jun2'::jsonb ->> 'secuencias')::int = 0, 'generarlo otra vez no añade nada');

\echo '== 13h. Secuencias que no hacen el fin de semana y quien necesita compañía en la guardia'
-- Julio de 2028 en la unidad importada; las secuencias de 13e terminan en junio.
reset role;
update public.rotaciones set hasta = '2028-06-30' where nodo_id = :'im_uci';
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
insert into public.ciclos (entidad_id, nodo_id, estamento_id, nombre) values (:'entidad', :'im_uci', :'med', 'M6 cada 6 días') returning id as h_m6 \gset
insert into public.ciclos (entidad_id, nodo_id, estamento_id, nombre, fin_de_semana) values (:'entidad', :'im_uci', :'med', 'M6 cada 6 días sin fines de semana', false) returning id as h_m6s \gset
insert into public.pasos (entidad_id, ciclo_id, orden, tipo_turno_id)
  select :'entidad', c, o, case when o = 0 then :'im_m6'::uuid end
  from unnest(array[:'h_m6'::uuid, :'h_m6s'::uuid]) c cross join generate_series(0, 5) o;
insert into public.rotaciones (entidad_id, persona_id, ciclo_id, nodo_id, estamento_id, ancla, desde) values
  (:'entidad', :'p_ana', :'h_m6', :'im_uci', :'med', '2028-07-01', '2028-07-01'),
  (:'entidad', :'p_bea', :'h_m6s', :'im_uci', :'med', '2028-07-02', '2028-07-01');
select public.materializar_ciclos(:'im_uci', :'med', '2028-07-01', '2028-07-31') \gset x_
select prueba.ok((select string_agg(to_char(t.inicio at time zone 'Europe/Madrid', 'DD') || ' ' || pe.nombre, ', ' order by t.inicio)
                  from public.turnos t join public.personas pe on pe.id = t.persona_id
                  where t.nodo_id = :'im_uci' and t.tipo_turno_id = :'im_m6' and t.origen = 'ciclo'
                    and t.inicio >= timestamp '2028-07-01' at time zone 'Europe/Madrid' and t.inicio < timestamp '2028-08-01' at time zone 'Europe/Madrid')
  = '01 Ana, 07 Ana, 13 Ana, 14 Bea, 19 Ana, 20 Bea, 25 Ana, 26 Bea, 31 Ana',
  'la secuencia que no se hace el fin de semana deja vacantes el domingo 2 y el sábado 8; la otra hace el sábado 1');

-- Bea necesita compañía en la G24: el jefe pone la regla.
select prueba.error(format('insert into public.reglas (entidad_id, clave, nodo_id, estamento_id, valores, dureza) values (%L, %L, %L, %L, %L, %L)',
  :'entidad', 'acompanado', :'im_uci', :'med', json_build_object('tipo_turno_id', :'im_g24'), 'relativa'), 'elige a quién', 'la regla de compañía es de una persona');
select prueba.error(format('insert into public.reglas (entidad_id, clave, nodo_id, estamento_id, persona_id, valores, dureza) values (%L, %L, %L, %L, %L, %L, %L)',
  :'entidad', 'acompanado', :'im_uci', :'med', :'p_bea', '{}', 'relativa'), 'tipo de turno', 'y dice en qué turno');
insert into public.reglas (entidad_id, clave, nodo_id, estamento_id, persona_id, valores, dureza, fuente)
  values (:'entidad', 'acompanado', :'im_uci', :'med', :'p_bea', json_build_object('tipo_turno_id', :'im_g24')::jsonb, 'relativa', 'Norma de prueba');
reset role;
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'im_uci', :'med', :'im_g24', :'p_bea', timestamp '2028-07-04 09:00' at time zone 'Europe/Madrid', timestamp '2028-07-05 09:00' at time zone 'Europe/Madrid'),
  (:'entidad', :'im_uci', :'med', :'im_g24', :'p_bea', timestamp '2028-07-22 09:00' at time zone 'Europe/Madrid', timestamp '2028-07-23 09:00' at time zone 'Europe/Madrid');
set role authenticated;
select prueba.ok((select string_agg(format('%s %s/%s', tt.sigla, c.requeridas, c.falta), ', ' order by tt.sigla)
                  from public.cobertura(:'im_uci', :'med', '2028-07-04', '2028-07-04') c join public.tipos_turno tt on tt.id = c.tipo_turno_id
                  where c.tipo_turno_id in (:'im_g24', :'im_d12', :'im_m6'))
  = 'D12 0/0, G24 2/1, M6 1/1',
  'el martes que Bea tiene la guardia, la guardia pide dos (falta una) y la segunda ocupa el lugar del D12');
select prueba.ok((select string_agg(format('%s %s/%s', tt.sigla, c.requeridas, c.falta), ', ' order by tt.sigla)
                  from public.cobertura(:'im_uci', :'med', '2028-07-22', '2028-07-22') c join public.tipos_turno tt on tt.id = c.tipo_turno_id
                  where c.tipo_turno_id in (:'im_g24', :'im_d12', :'im_m6'))
  = 'D12 0/0, G24 2/1, M6 0/0',
  'el sábado, la segunda ocupa el lugar del M6');
select prueba.error(format('select public.publicar_turnos(%L, %L, %L, %L)', :'im_uci', :'med', '2028-07-22', '2028-07-22'),
  'necesita compañía en la G24', 'sola no se publica sin motivo: la regla es relativa');
select public.asignar_turno(:'im_uci', :'med', :'im_g24', '2028-07-04', :'p_jorge') \gset x_
select prueba.ok((select string_agg(format('%s %s/%s', tt.sigla, c.requeridas, c.falta), ', ' order by tt.sigla)
                  from public.cobertura(:'im_uci', :'med', '2028-07-04', '2028-07-04') c join public.tipos_turno tt on tt.id = c.tipo_turno_id
                  where c.tipo_turno_id in (:'im_g24', :'im_d12', :'im_m6'))
  = 'D12 0/0, G24 2/0, M6 1/1',
  'con Jorge de compañero, la guardia doble queda completa y el D12 sigue sin hacer falta');
select prueba.ok(public.publicar_turnos(:'im_uci', :'med', '2028-07-04', '2028-07-04') = 2, 'y se publica sin pedir nada');
select public.publicar_turnos(:'im_uci', :'med', '2028-07-22', '2028-07-22', true, 'Nadie libre ese sábado') as h_pub \gset
select prueba.ok(:h_pub = 1
                 and (select count(*) from public.incumplimientos where persona_id = :'p_bea' and detalle like 'Bea Prueba Dos necesita compañía en la G24%') = 1,
  'el sábado se publica con motivo y queda registrado');

\echo '== 13i. Propuesta del mes: puestos sin cubrir, quitarla y volver a generarla'
-- Agosto de 2028 en la unidad importada: siguen los fijos de 13g y las mañanas de 13h, y ya no hay
-- secuencia de guardias ni de D12, así que quedan puestos sin nadie.
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select public.generar_cuadrante(:'im_uci', :'med', '2028-08-01', '2028-08-31') as g_ago \gset
select (:'g_ago'::jsonb ->> 'sin_cubrir')::int as ago_huecos \gset
reset role;
select prueba.ok(:ago_huecos > 0 and :ago_huecos = (select count(*) from public.turnos where nodo_id = :'im_uci' and origen = 'generador'
                   and persona_id is null and estado = 'borrador' and inicio >= timestamp '2028-08-01' at time zone 'Europe/Madrid' and inicio < timestamp '2028-09-01' at time zone 'Europe/Madrid'),
  'generar deja un turno sin cubrir por cada puesto que nadie ocupa');
select prueba.ok((select count(*) from public._cobertura_rango(:'im_uci', :'med', '2028-08-01', '2028-08-31', array['borrador', 'publicado', 'realizado'])
                  where requeridas > ocupados + sin_cubrir) = 0,
  'y ningún día queda con menos puestos de los que pide la cobertura');
select prueba.ok((select string_agg(to_char(t.inicio at time zone 'Europe/Madrid', 'DD') || ' ' || tt.sigla, ', ' order by t.inicio, tt.sigla)
                  from public.turnos t join public.tipos_turno tt on tt.id = t.tipo_turno_id
                  where t.nodo_id = :'im_uci' and t.origen = 'generador' and t.persona_id is null
                    and (t.inicio at time zone 'Europe/Madrid')::date in ('2028-08-01', '2028-08-05'))
  = '01 D12, 05 G24',
  'el martes 1 falta el D12 (la guardia va por tramos, con la mañana sin cubrir) y el sábado 5 la guardia (el M6 es la preguardia de Ana)');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select public.generar_cuadrante(:'im_uci', :'med', '2028-08-01', '2028-08-31') as g_ago2 \gset
reset role;
select prueba.ok((:'g_ago2'::jsonb ->> 'sin_cubrir')::int = :ago_huecos
                 and (select count(*) from public.turnos where nodo_id = :'im_uci' and origen = 'generador' and persona_id is null and inicio >= timestamp '2028-08-01' at time zone 'Europe/Madrid' and inicio < timestamp '2028-09-01' at time zone 'Europe/Madrid') = :ago_huecos,
  'generarla otra vez rehace los sin cubrir sin duplicarlos');
select id as d12_1 from public.turnos where nodo_id = :'im_uci' and origen = 'generador' and persona_id is null and tipo_turno_id = :'im_d12'
  and (inicio at time zone 'Europe/Madrid')::date = '2028-08-01' \gset
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select public.reasignar_turno(:'d12_1', :'p_ana') \gset x_
select public.generar_cuadrante(:'im_uci', :'med', '2028-08-01', '2028-08-31') \gset x_
reset role;
select prueba.ok((select persona_id from public.turnos where id = :'d12_1') = :'p_ana'
                 and (select count(*) from public.turnos where nodo_id = :'im_uci' and origen = 'generador' and persona_id is null and inicio >= timestamp '2028-08-01' at time zone 'Europe/Madrid' and inicio < timestamp '2028-09-01' at time zone 'Europe/Madrid') = :ago_huecos - 1,
  'un sin cubrir se asigna y al generar otra vez ya no vuelve como hueco');

insert into public.validaciones (entidad_id, nodo_id, estamento_id, ejercicio, periodo, validado_por)
  values (:'entidad', :'im_uci', :'med', 2028, 9, :'p_jorge') returning id as val_sep \gset
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select prueba.error(format('select public.generar_cuadrante(%L, %L, %L, %L)', :'im_uci', :'med', '2028-08-25', '2028-09-05'),
  'Septiembre de 2028 ya está validado', 'no se genera sobre un mes validado');
select prueba.error(format('select public.eliminar_propuesta(%L, %L, 2028, 9)', :'im_uci', :'med'), 'está validado', 'ni se quita su propuesta');
reset role;
delete from public.validaciones where id = :'val_sep';
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_bea')::text, false) \gset x_
select prueba.error(format('select public.eliminar_propuesta(%L, %L, 2028, 8)', :'im_uci', :'med'), 'permiso', 'una médica no quita la propuesta');

-- Se publica la primera quincena y Ana pide pasar a Carlos su guardia del domingo 13.
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select public.publicar_turnos(:'im_uci', :'med', '2028-08-01', '2028-08-15') \gset x_
reset role;
select id as g24_13 from public.turnos where nodo_id = :'im_uci' and persona_id = :'p_ana' and tipo_turno_id = :'im_g24'
  and (inicio at time zone 'Europe/Madrid')::date = '2028-08-13' \gset
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select public.proponer_traspaso(:'g24_13', :'p_carlos') as sol_13 \gset
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select prueba.error(format('select public.eliminar_propuesta(%L, %L, 2028, 8)', :'im_uci', :'med'), 'cambio pendiente',
  'con un cambio pendiente no se quita nada');
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select public.cancelar_solicitud(:'sol_13') \gset x_
reset role;
select count(distinct coalesce(turno_origen_id, id)) as ago_vivos, count(*) filter (where estado = 'publicado') as ago_pub,
       (select count(*) from public.avisos) as avisos_antes
from public.turnos where nodo_id = :'im_uci' and estado in ('borrador', 'publicado') and inicio >= timestamp '2028-08-01' at time zone 'Europe/Madrid' and inicio < timestamp '2028-09-01' at time zone 'Europe/Madrid' \gset
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select public.eliminar_propuesta(:'im_uci', :'med', 2028, 8) as quitados \gset
reset role;
select prueba.ok(:quitados = :ago_vivos and :ago_pub > 0
                 and (select count(*) from public.turnos where nodo_id = :'im_uci' and estado in ('borrador', 'publicado', 'fraccionado') and inicio >= timestamp '2028-08-01' at time zone 'Europe/Madrid' and inicio < timestamp '2028-09-01' at time zone 'Europe/Madrid') = 0,
  'quitar la propuesta deja agosto vacío, también los turnos por tramos');
select prueba.ok((select count(*) from public.turnos where nodo_id = :'im_uci' and estado = 'anulado' and persona_id is not null and inicio >= timestamp '2028-08-01' at time zone 'Europe/Madrid' and inicio < timestamp '2028-09-01' at time zone 'Europe/Madrid') > 0
                 and (select count(*) from public.avisos) = :avisos_antes,
  'lo publicado queda anulado, con su registro, y sin avisos: el mes sin validar todavía es una propuesta');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select public.generar_cuadrante(:'im_uci', :'med', '2028-08-01', '2028-08-31') \gset x_
reset role;
select prueba.ok((select count(distinct coalesce(turno_origen_id, id)) from public.turnos
                  where nodo_id = :'im_uci' and estado in ('borrador', 'publicado') and inicio >= timestamp '2028-08-01' at time zone 'Europe/Madrid' and inicio < timestamp '2028-09-01' at time zone 'Europe/Madrid') = :ago_vivos,
  'y se vuelve a generar entera');

\echo '== 13j. Ausencias que bloquean y ausencias que avisan'
-- Octubre de 2028 en la unidad importada, con Carlos de coordinador. Jorge ya tenía el D12 del
-- lunes 9 cuando le dan la baja de ese día; Bea está de vacaciones del lunes 2 al viernes 6 y Ana
-- tiene un curso del miércoles 11 a las 8 al jueves 12 a las 8.
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select public.asignar_turno(:'im_uci', :'med', :'im_d12', '2028-10-09', :'p_jorge') as j_jorge9 \gset
reset role;
insert into public.ausencias (entidad_id, persona_id, tipo, inicio, fin, estado) values
  (:'entidad', :'p_bea', 'vacaciones', timestamp '2028-10-02 00:00' at time zone 'Europe/Madrid', timestamp '2028-10-07 00:00' at time zone 'Europe/Madrid', 'aprobada'),
  (:'entidad', :'p_jorge', 'no_disponible', timestamp '2028-10-09 00:00' at time zone 'Europe/Madrid', timestamp '2028-10-10 00:00' at time zone 'Europe/Madrid', 'aprobada'),
  (:'entidad', :'p_carlos', 'vacaciones', timestamp '2028-10-13 00:00' at time zone 'Europe/Madrid', timestamp '2028-10-14 00:00' at time zone 'Europe/Madrid', 'solicitada');
insert into public.ausencias (entidad_id, persona_id, tipo, detalle, inicio, fin, estado) values
  (:'entidad', :'p_ana', 'curso_congreso', 'Curso de ecografía', timestamp '2028-10-11 08:00' at time zone 'Europe/Madrid', timestamp '2028-10-12 08:00' at time zone 'Europe/Madrid', 'aprobada');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select prueba.error(format('select public.asignar_turno(%L, %L, %L, %L, %L)', :'im_uci', :'med', :'im_d12', '2028-10-03', :'p_bea'),
  'no está disponible el 03/10/2028', 'el coordinador no le puede poner un turno a quien está de vacaciones');
select prueba.error(format('select public.asignar_turno(%L, %L, %L, %L, %L)', :'im_uci', :'med', :'im_m6', '2028-10-09', :'p_jorge'),
  'no está disponible el 09/10/2028', 'ni a quien está de baja');
select public.asignar_turno(:'im_uci', :'med', :'im_d12', '2028-10-04', :'p_carlos') as j_d12 \gset
select prueba.error(format('select public.reasignar_turno(%L, %L)', :'j_d12', :'p_bea'),
  'no está disponible', 'ni dárselo después');
select public.asignar_turno(:'im_uci', :'med', :'im_d12', '2028-10-12', :'p_bea') as j_bea12 \gset
select prueba.error(format('select public.permutar_turnos(%L, %L)', :'j_d12', :'j_bea12'),
  'no está disponible', 'ni hacer una permuta que la deje trabajando en sus vacaciones');
select public.asignar_turno(:'im_uci', :'med', :'im_m6', '2028-10-11', :'p_ana') as j_ana11 \gset
select prueba.ok((select persona_id from public.turnos where id = :'j_ana11') = :'p_ana'::uuid,
  'un curso solo avisa: a quien tiene un curso se le puede poner un turno ese día');
select public.asignar_turno(:'im_uci', :'med', :'im_d12', '2028-10-13', :'p_carlos') as j_carlos13 \gset
select prueba.ok((select persona_id from public.turnos where id = :'j_carlos13') = :'p_carlos'::uuid,
  'unas vacaciones que esperan aprobación todavía no bloquean');
select prueba.ok((select persona_id from public.turnos where id = :'j_jorge9') = :'p_jorge'::uuid,
  'el turno que Jorge ya tenía sigue a su nombre, por cubrir');
reset role;
update public.turnos set estado = 'publicado' where id = :'j_jorge9';
select prueba.ok((select estado from public.turnos where id = :'j_jorge9') = 'publicado', 'y se publica igual');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select public.reasignar_turno(:'j_jorge9', :'p_carlos') \gset x_
select prueba.ok((select persona_id from public.turnos where id = :'j_jorge9') = :'p_carlos'::uuid,
  'hasta que el coordinador se lo da a otro');
reset role;
select prueba.error(format('select public._libre(%L, %L, %L, null)', :'p_bea',
    timestamp '2028-10-03 10:00' at time zone 'Europe/Madrid', timestamp '2028-10-03 12:00' at time zone 'Europe/Madrid'),
  'no está disponible en ese horario', 'un colega no le puede proponer un cambio a quien está de vacaciones');
select public._libre(:'p_ana', timestamp '2028-10-11 21:00' at time zone 'Europe/Madrid', timestamp '2028-10-11 23:00' at time zone 'Europe/Madrid', null) \gset x_
select prueba.ok(true, 'pero sí a quien tiene un curso');
-- El generador tampoco pone a nadie en sus vacaciones, y a quien tiene un curso sí.
insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos, color)
  values (:'entidad', :'im_uci', :'med', 'T1', 'Prueba de ausencias', '16:00', 120, 'gris') returning id as j_t1 \gset
insert into public.fijos (entidad_id, persona_id, nodo_id, estamento_id, tipo_turno_id, dia_semana, desde, hasta) values
  (:'entidad', :'p_bea', :'im_uci', :'med', :'j_t1', 2, '2028-10-01', '2028-10-14'),
  (:'entidad', :'p_ana', :'im_uci', :'med', :'j_t1', 3, '2028-10-01', '2028-10-14');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
select public.materializar_fijos(:'im_uci', :'med', '2028-10-01', '2028-10-14') as j_fijos \gset
reset role;
select prueba.ok((select string_agg(p.nombre || ' ' || to_char(t.inicio at time zone 'Europe/Madrid', 'DD'), ', ' order by t.inicio)
                  from public.turnos t join public.personas p on p.id = t.persona_id where t.tipo_turno_id = :'j_t1') = 'Ana 04, Bea 10, Ana 11',
  'el fijo de Bea se salta el martes de vacaciones y el de Ana cae en el día del curso');
select prueba.ok(:'j_fijos'::jsonb -> 'omitidos' @> '[{"motivo": "tiene una ausencia ese día"}]', 'y dice por qué no puso a Bea');

\echo '== 13k. Hospital público: mañana sin tope, descanso tras la guardia, reducción de jornada, petición del mes y propuesta del generador'
-- Octubre de 2029 en una UCI pública nueva, con Jorge de jefe. La mañana de 8 a 15 es la
-- jornada ordinaria y pide al menos dos; la guardia de entre semana va de 15 a 8 y la de fin
-- de semana de 8 a 8, con la hora de pase pagada; el módulo de tarde es opcional, uno por día.
insert into public.nodos (entidad_id, padre_id, nombre, tipo) values (:'entidad', :'raiz', 'UCI pública', 'unidad') returning id as up \gset
insert into public.cargos (entidad_id, persona_id, nodo_id, escalon_id) values (:'entidad', :'p_jorge', :'up', :'esc_jefe');
insert into public.contratos (entidad_id, persona_id, nodo_id, estamento_id, vigente_desde) values
  (:'entidad', :'p_bea', :'up', :'med', '2029-01-01'),
  (:'entidad', :'p_carlos', :'up', :'med', '2029-01-01'),
  (:'entidad', :'p_ana', :'up', :'med', '2029-01-01');
insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos, ordinario)
  values (:'entidad', :'up', :'med', 'M', 'Mañana', '08:00', 420, true) returning id as up_m \gset
insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos, minutos_pase, guardia, cuenta_en_jornada)
  values (:'entidad', :'up', :'med', 'G', 'Guardia', '15:00', 1020, 60, true, false) returning id as up_g \gset
insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos, minutos_pase, guardia, cuenta_en_jornada)
  values (:'entidad', :'up', :'med', 'GF', 'Guardia de fin de semana', '08:00', 1440, 60, true, false) returning id as up_gf \gset
insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos, cuenta_en_jornada)
  values (:'entidad', :'up', :'med', 'MOD', 'Módulo de tarde', '15:00', 240, false) returning id as up_mod \gset
select prueba.error(format('insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos, ordinario) values (%L, %L, %L, %L, %L, %L, 420, true)',
    :'entidad', :'up', :'med', 'M2', 'Otra mañana', '08:00'),
  '23505', 'una unidad tiene un solo turno de jornada ordinaria');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.error(format('select public.definir_cobertura(%L, %L, %L::jsonb, %L)', :'up', :'med',
    jsonb_build_array(jsonb_build_object('tipo_turno_id', :'up_m', 'clase', 'laborable', 'requeridas', 2, 'tope', 3, 'sin_tope', true)), '2029-01-01'),
  'sin tope no lleva', 'un turno sin tope no lleva número de tope');
select public.definir_cobertura(:'up', :'med', jsonb_build_array(
  jsonb_build_object('tipo_turno_id', :'up_m', 'clase', 'laborable', 'requeridas', 2, 'sin_tope', true),
  jsonb_build_object('tipo_turno_id', :'up_g', 'clase', 'laborable', 'requeridas', 1),
  jsonb_build_object('tipo_turno_id', :'up_gf', 'clase', 'fin_de_semana', 'requeridas', 1),
  jsonb_build_object('tipo_turno_id', :'up_mod', 'clase', 'laborable', 'requeridas', 0, 'tope', 1)), '2029-01-01') \gset x_
select public.asignar_turno(:'up', :'med', :'up_m', '2029-10-01', :'p_bea') \gset x_
select public.asignar_turno(:'up', :'med', :'up_m', '2029-10-01', :'p_carlos') \gset x_
select public.asignar_turno(:'up', :'med', :'up_m', '2029-10-01', :'p_ana') \gset x_
select prueba.ok((select count(*) from public.turnos where tipo_turno_id = :'up_m' and persona_id is not null) = 3,
  'la mañana sin tope pide al menos dos y admite a todos los que vienen: nadie sobra');
select public.asignar_turno(:'up', :'med', :'up_mod', '2029-10-02', :'p_carlos') \gset x_
select prueba.error(format('select public.asignar_turno(%L, %L, %L, %L, %L)', :'up', :'med', :'up_mod', '2029-10-02', :'p_bea'),
  'RG003', 'el módulo no hace falta pero tiene tope: un segundo ese día pide motivo');
reset role;

-- El descanso depende de la guardia: 24 h tras la de entre semana y 36 h tras la de fin de semana.
select prueba.error(format('insert into public.reglas (entidad_id, clave, nodo_id, estamento_id, valores, dureza) values (%L, %L, %L, %L, %L, %L)',
    :'entidad', 'descanso_tras_turno', :'up', :'med', '{"minutos": 1440}', 'relativa'),
  'necesita el tipo de turno', 'el descanso tras un turno dice tras cuál');
select prueba.error(format('insert into public.reglas (entidad_id, clave, nodo_id, estamento_id, valores, dureza) values (%L, %L, %L, %L, %L, %L)',
    :'entidad', 'maximo_al_mes', :'up', :'med', jsonb_build_object('tipo_turno_id', :'up_mod', 'veces', 0), 'relativa'),
  'entero positivo', 'y el máximo al mes es un número de veces');
insert into public.reglas (entidad_id, clave, nodo_id, estamento_id, valores, dureza) values
  (:'entidad', 'descanso_tras_turno', :'up', :'med', jsonb_build_object('tipo_turno_id', :'up_g', 'minutos', 1440, 'valorado', true), 'relativa'),
  (:'entidad', 'descanso_tras_turno', :'up', :'med', jsonb_build_object('tipo_turno_id', :'up_gf', 'minutos', 2160, 'valorado', true), 'relativa'),
  (:'entidad', 'maximo_al_mes', :'up', :'med', jsonb_build_object('tipo_turno_id', :'up_mod', 'veces', 1), 'relativa');
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'up', :'med', :'up_g', :'p_bea', timestamp '2029-10-01 15:00' at time zone 'Europe/Madrid', timestamp '2029-10-02 08:00' at time zone 'Europe/Madrid');
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'up', :'med', :'up_m', :'p_bea', timestamp '2029-10-02 08:00' at time zone 'Europe/Madrid', timestamp '2029-10-02 15:00' at time zone 'Europe/Madrid')
  returning id as k_m_bea2 \gset
select prueba.ok(exists (select 1 from public._evaluar(array[:'k_m_bea2'::uuid]) e where e.clave = 'descanso_tras_turno' and e.minutos_faltantes = 1440),
  'la mañana que sigue a la guardia de entre semana no: le faltan 24 h de descanso');
delete from public.turnos where id = :'k_m_bea2';
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'up', :'med', :'up_m', :'p_bea', timestamp '2029-10-03 08:00' at time zone 'Europe/Madrid', timestamp '2029-10-03 15:00' at time zone 'Europe/Madrid')
  returning id as k_m_bea3 \gset
select prueba.ok(not exists (select 1 from public._evaluar(array[:'k_m_bea3'::uuid]) e where e.clave like 'descanso%'),
  'la del día después del saliente sí: el descanso de 24 h termina a las 8');
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'up', :'med', :'up_gf', :'p_bea', timestamp '2029-10-06 08:00' at time zone 'Europe/Madrid', timestamp '2029-10-07 08:00' at time zone 'Europe/Madrid'),
  (:'entidad', :'up', :'med', :'up_m', :'p_bea', timestamp '2029-10-09 08:00' at time zone 'Europe/Madrid', timestamp '2029-10-09 15:00' at time zone 'Europe/Madrid');
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'up', :'med', :'up_m', :'p_bea', timestamp '2029-10-08 08:00' at time zone 'Europe/Madrid', timestamp '2029-10-08 15:00' at time zone 'Europe/Madrid')
  returning id as k_m_bea8 \gset
select prueba.ok(exists (select 1 from public._evaluar(array[:'k_m_bea8'::uuid]) e where e.clave = 'descanso_tras_turno' and e.minutos_faltantes = 720),
  'tras la guardia del sábado, el lunes tampoco: el descanso es de 36 h');
select prueba.ok(not exists (select 1 from public._evaluar(array[:'k_m_bea8'::uuid]) e where e.clave = 'descanso_tras_turno' and e.turno_id <> :'k_m_bea8'::uuid),
  'y el martes ya sí');
delete from public.turnos where id = :'k_m_bea8';
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'up', :'med', :'up_mod', :'p_carlos', timestamp '2029-10-09 15:00' at time zone 'Europe/Madrid', timestamp '2029-10-09 19:00' at time zone 'Europe/Madrid')
  returning id as k_mod2 \gset
select prueba.ok(exists (select 1 from public._evaluar(array[:'k_mod2'::uuid]) e where e.clave = 'maximo_al_mes' and e.detalle like '%2 MOD%'),
  'un segundo módulo en el mes pasa del máximo de uno');
select prueba.ok((select count(*) from public._evaluar(array(
                    select t.id from public.turnos t where t.tipo_turno_id = :'up_mod' and t.persona_id = :'p_carlos')) e
                  where e.clave = 'maximo_al_mes') = 1,
  'y al revisar los dos a la vez, como al publicar, sale un solo incumplimiento: el del último');

-- Carlos: mañana y guardia el miércoles 3, mañana el viernes 5, guardia el domingo 7 y mañana el
-- miércoles 10. El jueves 4 y el lunes 8 y martes 9 son su descanso, que cuenta como trabajado.
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'up', :'med', :'up_m', :'p_carlos', timestamp '2029-10-03 08:00' at time zone 'Europe/Madrid', timestamp '2029-10-03 15:00' at time zone 'Europe/Madrid'),
  (:'entidad', :'up', :'med', :'up_g', :'p_carlos', timestamp '2029-10-03 15:00' at time zone 'Europe/Madrid', timestamp '2029-10-04 08:00' at time zone 'Europe/Madrid'),
  (:'entidad', :'up', :'med', :'up_m', :'p_carlos', timestamp '2029-10-05 08:00' at time zone 'Europe/Madrid', timestamp '2029-10-05 15:00' at time zone 'Europe/Madrid'),
  (:'entidad', :'up', :'med', :'up_gf', :'p_carlos', timestamp '2029-10-07 08:00' at time zone 'Europe/Madrid', timestamp '2029-10-08 08:00' at time zone 'Europe/Madrid'),
  (:'entidad', :'up', :'med', :'up_m', :'p_carlos', timestamp '2029-10-10 08:00' at time zone 'Europe/Madrid', timestamp '2029-10-10 15:00' at time zone 'Europe/Madrid');

-- La reducción de jornada de Ana: 20 % en octubre, un día pedido y una semana de vacaciones.
insert into public.reducciones (entidad_id, persona_id, porcentaje, desde, hasta) values (:'entidad', :'p_ana', 20, '2029-10-01', '2029-10-31');
select prueba.error(format('insert into public.reducciones (entidad_id, persona_id, porcentaje, desde, hasta) values (%L, %L, 10, %L, %L)',
    :'entidad', :'p_ana', '2029-10-15', '2029-12-31'),
  '23P01', 'una persona no tiene dos reducciones a la vez');
insert into public.ausencias (entidad_id, persona_id, tipo, inicio, fin, estado) values
  (:'entidad', :'p_ana', 'vacaciones', timestamp '2029-10-22 00:00' at time zone 'Europe/Madrid', timestamp '2029-10-27 00:00' at time zone 'Europe/Madrid', 'aprobada');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select public.pedir_ausencia(:'entidad', 'reduccion', timestamp '2029-10-15 00:00' at time zone 'Europe/Madrid', timestamp '2029-10-16 00:00' at time zone 'Europe/Madrid') as k_rj \gset
select prueba.ok((select estado from public.ausencias where id = :'k_rj') = 'solicitada', 'un día de reducción espera al jefe, como las vacaciones');
-- Ana cambia su reducción de 2030: el año al 30 %, marzo al 50 % y después nada de mediados de
-- febrero a mediados de abril. Lo que se cruza se recorta o se parte.
select public.definir_reduccion(:'p_ana', 30, '2030-01-01', '2030-12-31') \gset x_
select public.definir_reduccion(:'p_ana', 50, '2030-03-01', '2030-03-31') \gset x_
select prueba.ok((select string_agg(desde || '/' || hasta || ' ' || porcentaje, ', ' order by desde)
                  from public.reducciones where persona_id = :'p_ana' and desde >= '2030-01-01')
                 = '2030-01-01/2030-02-28 30.00, 2030-03-01/2030-03-31 50.00, 2030-04-01/2030-12-31 30.00',
  'una reducción de un mes dentro de la del año la parte en dos');
select public.definir_reduccion(:'p_ana', 0, '2030-02-15', '2030-04-15') \gset x_
select prueba.ok((select string_agg(desde || '/' || hasta || ' ' || porcentaje, ', ' order by desde)
                  from public.reducciones where persona_id = :'p_ana' and desde >= '2030-01-01')
                 = '2030-01-01/2030-02-14 30.00, 2030-04-16/2030-12-31 30.00',
  'con 0 % quedan esas fechas sin reducción y se recortan las de los lados');
select prueba.error(format('select public.definir_reduccion(%L, 100, %L, %L)', :'p_ana', '2030-05-01', '2030-05-31'),
  'va de 0 a 99', 'la reducción no llega al 100 %');
select prueba.error(format('select public.definir_reduccion(%L, 20, %L, %L)', :'p_ana', '2030-05-31', '2030-05-01'),
  'no puede ser anterior', 'ni tiene un periodo al revés');
select set_config('request.jwt.claims', json_build_object('sub', :'u_carlos')::text, false) \gset x_
insert into public.peticiones (entidad_id, persona_id, nodo_id, estamento_id, ejercicio, periodo, guardias_min, guardias_max)
  values (:'entidad', :'p_carlos', :'up', :'med', 2029, 10, 0, 1);
select prueba.error(format('select public.definir_reduccion(%L, 10, %L, %L)', :'p_ana', '2030-05-01', '2030-05-31'),
  '42501', 'la reducción de otro no la cambia un compañero');
select prueba.ok((select guardias_max from public.peticiones where persona_id = :'p_carlos') = 1, 'cada uno pide su mínimo y su máximo de guardias del mes');
select prueba.error(format('insert into public.peticiones (entidad_id, persona_id, nodo_id, estamento_id, ejercicio, periodo, guardias_min, guardias_max) values (%L, %L, %L, %L, 2029, 10, 1, 2)',
    :'entidad', :'p_bea', :'up', :'med'),
  '42501', 'pero no por otro');
select prueba.error(format('update public.peticiones set guardias_min = 3 where persona_id = %L', :'p_carlos'),
  '23514', 'y el mínimo no pasa del máximo');
select prueba.error(format('select * from public.cuenta_mes(%L, %L, 2029, 10)', :'up', :'med'),
  'No tienes permiso', 'la cuenta del mes es para quien gestiona la unidad');
select prueba.error(format('select public.datos_sugerencia(%L, %L, 2029, 10)', :'up', :'med'),
  'No tienes permiso', 'y el generador también');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
insert into public.peticiones (entidad_id, persona_id, nodo_id, estamento_id, ejercicio, periodo, guardias_min, guardias_max)
  values (:'entidad', :'p_bea', :'up', :'med', 2029, 10, 1, 2);
select public.definir_reduccion(:'p_ana', 20, '2030-01-01', '2030-12-31') \gset x_
select prueba.ok((select count(*) = 1 and min(porcentaje) = 20 from public.reducciones where persona_id = :'p_ana' and desde >= '2030-01-01'),
  'el jefe sí la cambia, y una del año entero sustituye a las que había');
select public.definir_reduccion(:'p_ana', 0, '2030-01-01', '2030-12-31') \gset x_
select prueba.ok((select string_agg(desde || '/' || hasta || ' ' || porcentaje, ', ') from public.reducciones where persona_id = :'p_ana')
                 = '2029-10-01/2029-10-31 20.00',
  'y la quita sin tocar la de otro año');
select public.resolver_ausencia(:'k_rj', true) \gset x_
select prueba.error(format('select public.asignar_turno(%L, %L, %L, %L, %L)', :'up', :'med', :'up_m', '2029-10-15', :'p_ana'),
  'no está disponible el 15/10/2029', 'aprobado el día de reducción, ese día nadie le pone turnos');
select prueba.ok((select (laborables, minutos_jornada, trabajados, valorados, reduccion, ausencias, sin_justificar)
                    = (23, 9660, 4, 3, 0, 0, 16)
                  from public.cuenta_mes(:'up', :'med', 2029, 10) where persona_id = :'p_carlos'),
  'Carlos: cuatro mañanas y tres días de descanso tras sus guardias que cuentan como trabajados');
select prueba.ok((select (guardias, guardias_min, guardias_max, minutos_guardia, otros, minutos_otros) = (2, 0, 1, 2580, 2, 480)
                  from public.cuenta_mes(:'up', :'med', 2029, 10) where persona_id = :'p_carlos'),
  'sus dos guardias, con la hora de pase, frente a lo que pidió, y sus módulos aparte');
select prueba.ok((select (trabajados, valorados, sin_justificar, guardias, guardias_min, guardias_max) = (3, 2, 18, 2, 1, 2)
                  from public.cuenta_mes(:'up', :'med', 2029, 10) where persona_id = :'p_bea'),
  'Bea: el saliente de su guardia del lunes y el lunes tras la del sábado cuentan como trabajados');
select prueba.ok((select (trabajados, reduccion, ausencias, sin_justificar, reduccion_porcentaje, reduccion_bolsa_mes, reduccion_bolsa, reduccion_usada)
                    = (1, 1, 5, 16, 20.00, 1932, 1932, 420)
                  from public.cuenta_mes(:'up', :'med', 2029, 10) where persona_id = :'p_ana'),
  'Ana: su bolsa de reducción es el 20 % de las mañanas del mes y gastó un día');
select prueba.ok((select string_agg(p.nombre || ' ' || r.guardias || '/' || r.viernes || r.sabados || r.domingos || r.festivos, ', '
                                    order by p.nombre)
                  from public.reparto_guardias(:'up', :'med', '2029-01-01', '2029-12-31') r
                  join public.personas p on p.id = r.persona_id) = 'Bea 2/0100, Carlos 2/0010',
  'el reparto del año cuenta las guardias de viernes, sábado, domingo y festivo de cada uno');
select public.datos_sugerencia(:'up', :'med', 2029, 10) as k_datos \gset
select prueba.ok(jsonb_array_length(:'k_datos'::jsonb -> 'dias') = 31
    and (select count(*) from jsonb_array_elements(:'k_datos'::jsonb -> 'puestos') p where p ->> 'tipo_turno_id' = :'up_g') = 23
    and (select count(*) from jsonb_array_elements(:'k_datos'::jsonb -> 'puestos') p where p ->> 'tipo_turno_id' = :'up_gf') = 8
    and (select count(*) from jsonb_array_elements(:'k_datos'::jsonb -> 'personas') p where (p ->> 'guardias_max') is not null) = 2
    and jsonb_array_length(:'k_datos'::jsonb -> 'reglas') = 2,
  'el generador recibe el mes: 23 guardias entre semana, 8 de fin de semana, lo que pidió cada uno y las reglas de descanso');
select public.aplicar_sugerencia(:'up', :'med', 2029, 10, jsonb_build_array(
  jsonb_build_object('persona_id', :'p_bea', 'tipo_turno_id', :'up_g', 'fecha', '2029-10-16'))) as k_ap \gset
select prueba.ok((:'k_ap'::jsonb ->> 'turnos')::integer = 1
    and (select count(*) from public.turnos where origen = 'generador' and persona_id = :'p_bea' and tipo_turno_id = :'up_g' and estado = 'borrador') = 1,
  'la propuesta del generador entra en borrador');
select prueba.ok((:'k_ap'::jsonb ->> 'sin_cubrir')::integer > 0, 'y lo que nadie cubre queda sin cubrir, para asignarlo con un clic');
select public.aplicar_sugerencia(:'up', :'med', 2029, 10, '[]') \gset x_
select prueba.ok((select count(*) from public.turnos where nodo_id = :'up' and origen = 'generador' and persona_id is not null) = 0
    and (select count(*) from public.turnos where nodo_id = :'up' and origen <> 'generador' and persona_id = :'p_carlos') = 8,
  'generar otra vez quita la propuesta anterior y no toca lo puesto a mano');
select prueba.error(format('select public.aplicar_sugerencia(%L, %L, 2029, 10, %L)', :'up', :'med',
    jsonb_build_array(jsonb_build_object('persona_id', :'p_bea', 'tipo_turno_id', :'up_g', 'fecha', '2029-11-02'))),
  'fuera del mes', 'una propuesta no se sale de su mes');
reset role;

\echo '== 13l. Contrato a mitad de mes, puestos sin nadie, días de reducción y turnos de otra unidad'
-- Noviembre de 2029 en la UCI pública. Jorge entra en la unidad el día 15. El martes 6 hay un
-- puesto de guardia publicado sin nadie y el miércoles 7, otro en borrador.
insert into public.contratos (entidad_id, persona_id, nodo_id, estamento_id, vigente_desde) values (:'entidad', :'p_jorge', :'up', :'med', '2029-11-15');
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado) values
  (:'entidad', :'up', :'med', :'up_g', null, timestamp '2029-11-06 15:00' at time zone 'Europe/Madrid', timestamp '2029-11-07 08:00' at time zone 'Europe/Madrid', 'publicado');
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'up', :'med', :'up_g', null, timestamp '2029-11-07 15:00' at time zone 'Europe/Madrid', timestamp '2029-11-08 08:00' at time zone 'Europe/Madrid')
  returning id as l_bor \gset
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select public.datos_sugerencia(:'up', :'med', 2029, 11) as l_datos \gset
select prueba.ok((select p -> 'contratos' from jsonb_array_elements(:'l_datos'::jsonb -> 'personas') p where p ->> 'id' = :'p_jorge')
                 = '[{"desde": "2029-11-15", "hasta": null}]'::jsonb,
  'el generador sabe desde qué día tiene contrato quien entra a mitad de mes');
select prueba.ok((select string_agg(to_char((t ->> 'inicio')::timestamptz at time zone 'Europe/Madrid', 'DD') || ' ' || (t ->> 'rellenable'), ', '
                                    order by t ->> 'inicio')
                  from jsonb_array_elements(:'l_datos'::jsonb -> 'turnos') t
                  where t ->> 'persona_id' is null and (t ->> 'inicio')::timestamptz >= timestamp '2029-11-01 00:00' at time zone 'Europe/Madrid')
                 = '06 false, 07 true',
  'y qué puestos sin nadie puede ocupar la propuesta: el del borrador sí, el publicado no');
select prueba.error(format('select public.aplicar_sugerencia(%L, %L, 2029, 11, %L)', :'up', :'med',
    jsonb_build_array(jsonb_build_object('persona_id', :'p_jorge', 'tipo_turno_id', :'up_g', 'fecha', '2029-11-12'))),
  'sin contrato', 'antes de su contrato no se le pone nada');
select public.aplicar_sugerencia(:'up', :'med', 2029, 11, jsonb_build_array(
  jsonb_build_object('persona_id', :'p_bea', 'tipo_turno_id', :'up_g', 'fecha', '2029-11-07'),
  jsonb_build_object('persona_id', :'p_jorge', 'tipo_turno_id', :'up_g', 'fecha', '2029-11-20'))) as l_ap \gset
select prueba.ok((:'l_ap'::jsonb ->> 'turnos')::integer = 2
    and (select persona_id = :'p_bea' and origen = 'generador' from public.turnos where id = :'l_bor')
    and (select count(*) from public.turnos where tipo_turno_id = :'up_g' and estado <> 'anulado'
           and inicio = timestamp '2029-11-07 15:00' at time zone 'Europe/Madrid') = 1,
  'la propuesta ocupa el puesto sin nadie del borrador en lugar de poner otro al lado');
select prueba.ok((select count(*) from public.turnos where tipo_turno_id = :'up_g' and estado <> 'anulado'
                    and inicio = timestamp '2029-11-06 15:00' at time zone 'Europe/Madrid') = 1,
  'y el publicado sin nadie sigue solo, sin otro sin cubrir al lado');
select public.aplicar_sugerencia(:'up', :'med', 2029, 11, '[]') \gset x_
select prueba.ok(not exists (select 1 from public.turnos where id = :'l_bor')
    and (select count(*) from public.turnos where tipo_turno_id = :'up_g' and persona_id is null and origen = 'generador'
           and inicio = timestamp '2029-11-07 15:00' at time zone 'Europe/Madrid') = 1,
  'el puesto que ocupó es ya de la propuesta: al sugerir otra vez se va con ella y queda uno sin cubrir');
select prueba.ok((select origen from public.turnos where tipo_turno_id = :'up_g' and persona_id is null
                    and inicio = timestamp '2029-11-08 15:00' at time zone 'Europe/Madrid') = 'generador',
  'el jueves 8 nadie hace la guardia: queda el sin cubrir del generador');
select public.asignar_turno(:'up', :'med', :'up_g', '2029-11-08', :'p_carlos') as l_carlos \gset
select public.aplicar_sugerencia(:'up', :'med', 2029, 11, '[]') \gset x_
select prueba.ok((select persona_id = :'p_carlos' and origen = 'manual' from public.turnos where id = :'l_carlos'),
  'lo que pone el jefe en ese puesto es suyo: sugerir otra vez no lo quita');
reset role;

-- Bea: reducción del 10 % de octubre a noviembre. Pide el martes 2 de octubre, que ya era el
-- descanso de su guardia del lunes, el jueves 4 y el miércoles 21 de noviembre. Hace la guardia
-- del sábado 17 aquí y el lunes 19 un D12 en la otra UCI. Ana, un D12 allí el miércoles 14.
insert into public.reducciones (entidad_id, persona_id, porcentaje, desde, hasta) values (:'entidad', :'p_bea', 10, '2029-10-01', '2029-11-30');
insert into public.ausencias (entidad_id, persona_id, tipo, inicio, fin, estado) values
  (:'entidad', :'p_bea', 'reduccion', timestamp '2029-10-02 00:00' at time zone 'Europe/Madrid', timestamp '2029-10-03 00:00' at time zone 'Europe/Madrid', 'aprobada'),
  (:'entidad', :'p_bea', 'reduccion', timestamp '2029-10-04 00:00' at time zone 'Europe/Madrid', timestamp '2029-10-05 00:00' at time zone 'Europe/Madrid', 'aprobada'),
  (:'entidad', :'p_bea', 'reduccion', timestamp '2029-11-21 00:00' at time zone 'Europe/Madrid', timestamp '2029-11-22 00:00' at time zone 'Europe/Madrid', 'aprobada');
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'up', :'med', :'up_gf', :'p_bea', timestamp '2029-11-17 08:00' at time zone 'Europe/Madrid', timestamp '2029-11-18 08:00' at time zone 'Europe/Madrid'),
  (:'entidad', :'uci', :'med', :'tt_d12', :'p_ana', timestamp '2029-11-14 09:00' at time zone 'Europe/Madrid', timestamp '2029-11-14 21:00' at time zone 'Europe/Madrid');
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'uci', :'med', :'tt_d12', :'p_bea', timestamp '2029-11-19 09:00' at time zone 'Europe/Madrid', timestamp '2029-11-19 21:00' at time zone 'Europe/Madrid')
  returning id as l_d12 \gset
select prueba.ok(exists (select 1 from public._evaluar(array[:'l_d12'::uuid]) e where e.clave = 'descanso_tras_turno' and e.minutos_faltantes = 660),
  'el descanso tras la guardia de fin de semana vale aunque el turno siguiente sea en otra unidad: le faltan 11 h');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.ok((select (reduccion, reduccion_usada) = (1, 840) from public.cuenta_mes(:'up', :'med', 2029, 11) where persona_id = :'p_bea'),
  'de la bolsa de Bea salen el 4 de octubre y el 21 de noviembre: el 2 de octubre ya era su descanso tras la guardia');
select prueba.ok((select (guardias, otros) = (0, 0) from public.cuenta_mes(:'up', :'med', 2029, 11) where persona_id = :'p_ana'),
  'y el D12 de Ana en la otra UCI no se cuenta aquí como módulo');
reset role;

\echo '== 14. Lo personal es personal'
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
insert into public.turnos_externos (lugar, inicio, fin, importe, moneda) values ('Otro hospital', now() + interval '20 days', now() + interval '20 days 24 hours', 120000, 'EUR');
select public.crear_calendario(true) as token \gset
select prueba.ok((select token_hash from public.calendarios) = encode(sha256(convert_to(:'token', 'UTF8')), 'hex'), 'del enlace del calendario solo se guarda su huella');
set role anon;
select prueba.ok((select count(*) from public.calendario_ics(:'token')) > 0, 'el calendario suscrito entra sin sesión con su enlace');
select prueba.ok((select count(*) from public.calendario_ics(:'token') where unidad = 'Agenda personal' and nombre = 'Otro hospital') = 1,
  'y trae también la agenda personal, sin el importe');
select string_agg(id::text, ',') as ics_ids from public.calendario_ics(:'token') \gset
select prueba.ok((select count(*) from public.calendario_ics(repeat('0', 64))) = 0 and (select count(*) from public.calendario_ics('x')) = 0, 'con otro enlace no sale nada');
select prueba.error('select count(*) from public.calendarios', 'permission denied', 'sin sesión no se leen los enlaces');
reset role;
select prueba.ok(not exists (select 1 from public.turnos t where t.id = any (string_to_array(:'ics_ids', ',')::uuid[])
  and (t.persona_id <> :'p_ana' or t.estado not in ('publicado', 'realizado'))), 'y solo trae los turnos publicados o hechos de Ana');
set role authenticated;
select prueba.ok((select usado_en is not null from public.calendarios), 'queda apuntado cuándo se usó el enlace');
update public.calendarios set revocado_en = now();
set role anon;
select prueba.ok((select count(*) from public.calendario_ics(:'token')) = 0, 'un enlace desactivado deja de servir');
set role authenticated;
select prueba.ok((select count(*) from public.turnos_externos) = 1, 'Ana ve su agenda personal');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.ok((select count(*) from public.turnos_externos) = 0, 'el jefe no ve la agenda personal de Ana');
select prueba.ok((select count(*) from public.calendarios) = 0, 'ni su calendario');

-- Tipos propios de la agenda y avisos al apuntar algo fuera.
reset role;
insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin) values
  (:'entidad', :'uci', :'med', :'tt_g24', :'p_ana', (:'d1'::date + 200 + time '08:00') at time zone 'Europe/Madrid',
   (:'d1'::date + 201 + time '08:00') at time zone 'Europe/Madrid')
  returning id as t_fuera, inicio as t_fuera_ini, fin as t_fuera_fin \gset
select sigla as sigla_g24 from public.tipos_turno where id = :'tt_g24' \gset
set role authenticated;
select public.publicar_turnos(:'uci', :'med', :'d1'::date + 200, :'d1'::date + 200) \gset x_
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
insert into public.tipos_externos (nombre, sigla, color, lugar, inicio_local, minutos, importe, moneda)
  values ('Guardia Can Misses', 'G24 CM', 'violeta', 'Hospital Can Misses', '09:00', 1440, 45000, 'EUR') returning id as te_cm \gset
insert into public.turnos_externos (lugar, inicio, fin, tipo_externo_id)
  values ('Hospital Can Misses', :'t_fuera_fin'::timestamptz + interval '30 days', :'t_fuera_fin'::timestamptz + interval '31 days', :'te_cm')
  returning id as ext_cm \gset
select public.crear_calendario(true) as token2 \gset
set role anon;
select prueba.ok((select count(*) from public.calendario_ics(:'token2')
                  where sigla = 'G24 CM' and nombre = 'Guardia Can Misses' and unidad = 'Hospital Can Misses') = 1,
  'en el calendario suscrito, lo de fuera sale con la sigla y el nombre de su tipo');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_
select prueba.ok((select count(*) from public.tipos_externos) = 0, 'Jorge no ve los tipos de la agenda de Ana');
select prueba.error(format('insert into public.turnos_externos (lugar, inicio, fin, tipo_externo_id) values (%L, now(), now() + interval %L, %L)',
  'Otro sitio', '2 hours', :'te_cm'), 'turnos_externos_tipo_fkey', 'ni puede usarlos en su agenda');
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select prueba.ok((select string_agg(clase || ' ' || sigla, ', ') from public.avisos_agenda(
                   :'t_fuera_ini'::timestamptz + interval '2 hours', :'t_fuera_ini'::timestamptz + interval '5 hours'))
                 = 'cruce ' || :'sigla_g24', 'avisa si lo de fuera se cruza con un turno publicado');
select prueba.ok((select format('%s %s %s/%s', clase, sigla, medida, limite) from public.avisos_agenda(
                   :'t_fuera_fin'::timestamptz + interval '4 hours', :'t_fuera_fin'::timestamptz + interval '16 hours'))
                 = 'descanso ' || :'sigla_g24' || ' 240/720', 'y si deja menos descanso que la regla de la unidad');
select prueba.ok(not exists (select 1 from public.avisos_agenda(
                   :'t_fuera_fin'::timestamptz + interval '4 hours', :'t_fuera_fin'::timestamptz + interval '16 hours', false)),
  'lo que no cuenta como trabajo no avisa del descanso');
select prueba.ok((select format('%s %s %s/%s', clase, sigla, medida, limite) from public.avisos_agenda(
                   :'t_fuera_fin'::timestamptz, :'t_fuera_fin'::timestamptz + interval '12 hours'))
                 = 'continuo ' || :'sigla_g24' || ' 2160/1440', 'pegado a la guardia, avisa de las horas seguidas');
select prueba.ok(not exists (select 1 from public.avisos_agenda(
                   :'t_fuera_fin'::timestamptz + interval '2 days', :'t_fuera_fin'::timestamptz + interval '3 days')),
  'lejos de sus turnos no avisa de nada');
select prueba.ok((select string_agg(clase || ' ' || nombre, ', ') from public.avisos_agenda(
                   :'t_fuera_fin'::timestamptz + interval '30 days 2 hours', :'t_fuera_fin'::timestamptz + interval '30 days 5 hours'))
                 = 'cruce_agenda Guardia Can Misses', 'avisa si se cruza con otra cosa de su agenda');
select prueba.ok(not exists (select 1 from public.avisos_agenda(
                   :'t_fuera_fin'::timestamptz + interval '30 days 2 hours', :'t_fuera_fin'::timestamptz + interval '30 days 5 hours', true, :'ext_cm')),
  'pero no consigo misma al cambiarla');
select prueba.error(format('select * from public.avisos_agenda(%L, %L)', :'t_fuera_fin', :'t_fuera_ini'), 'posterior al inicio', 'un final antes del inicio se rechaza');
delete from public.tipos_externos where id = :'te_cm';
select prueba.ok((select tipo_externo_id is null from public.turnos_externos where id = :'ext_cm'),
  'al borrar el tipo, lo apuntado se queda y vuelve a salir como «Fuera»');
select set_config('request.jwt.claims', json_build_object('sub', :'u_jorge')::text, false) \gset x_

\echo '== 15. Otra organización y accesos sin sesión'
set role service_role;
select public.crear_entidad('Otra Clínica', 'Europe/Madrid', 'Otra Clínica', 'centro') as otra \gset
insert into public.personas (entidad_id, nombre, apellidos) values (:'otra', 'Olga', 'Externa') returning id as p_olga \gset
insert into public.correos (entidad_id, persona_id, correo) values (:'otra', :'p_olga', 'olga@otra.test');
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_olga')::text, false) \gset x_
select prueba.ok(public.vincular_cuenta() = 1, 'Olga entra en la suya');
select prueba.ok((select count(*) from public.turnos) = 0 and (select count(*) from public.personas) = 1, 'Olga solo ve lo suyo');
select prueba.ok((select count(*) from public.formatos_planilla) = 0 and (select count(*) from public.nombres_planilla) = 0, 'ni el formato de la planilla de otra organización');
select prueba.error(format('select public.proponer_traspaso(%L, %L)', :'t_ana_dom', :'p_bea'), 'perteneces', 'Olga no puede pedir cambios en otra organización');
select prueba.error(format('insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, inicio, fin) values (%L,%L,%L,%L,%L,%L)',
  :'entidad', :'uci', :'med', :'tt_m', now() + interval '90 days', now() + interval '90 days 7 hours'), 'row-level security', 'Olga no puede escribir en otra organización');
select prueba.error('select public._aplicar_solicitud(gen_random_uuid(), true, ''x'')', 'permission denied', 'las funciones internas no se pueden llamar');
select prueba.error('select public.marcar_realizados()', 'permission denied', 'la tarea periódica tampoco');
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select prueba.ok((select count(*) from public.personas where entidad_id = :'otra') = 1, 'la administración de Relevo ve el centro nuevo');
select set_config('request.headers', json_build_object('x-relevo-perfil', 'u:' || :'uci' || ':' || :'med')::text, false) \gset x_
select prueba.ok((select count(*) from public.personas where entidad_id = :'otra') = 0, 'con su perfil de médica, no');
select set_config('request.headers', '', false) \gset x_
select prueba.ok(not exists (select 1 from public.mis_perfiles() where entidad_id = :'otra'), 'donde no tiene ficha, su administración todavía no abre perfil');
set role anon;
select prueba.error('select count(*) from public.turnos', 'permission denied', 'sin sesión no se lee nada');
select prueba.error('select public.crear_entidad(''a'',''Europe/Madrid'',''a'',''a'')', 'permission denied', 'sin sesión no se crea nada');

\echo '== 16. Supresión de datos y borrado de una organización'
set role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', :'u_ana')::text, false) \gset x_
select public.anonimizar_persona(:'p_dani') \gset x_
reset role;
select prueba.ok((select nombre || ' ' || apellidos from public.personas where id = :'p_dani') = 'Persona dada de baja', 'Dani deja de ser identificable');
select prueba.ok((select count(*) from public.correos where persona_id = :'p_dani') = 0, 'su correo se borra');
select prueba.ok((select count(*) from public.nombres_planilla where persona_id = :'p_dani') = 0, 'y su nombre en la planilla de la unidad');
select prueba.ok((select count(*) from public.turnos where persona_id = :'p_dani') = 1, 'su turno queda para el centro');
delete from public.entidades where id = :'entidad';
delete from public.cambios where entidad_id = :'entidad';
select prueba.ok((select count(*) from public.turnos where entidad_id = :'entidad') = 0 and (select count(*) from public.movimientos where entidad_id = :'entidad') = 0, 'borrar la organización la borra entera, sin choques');

\echo '== Todas las pruebas pasaron'
