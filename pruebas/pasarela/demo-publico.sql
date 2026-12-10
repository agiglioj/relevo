-- Un segundo centro ficticio para probar en local cómo trabaja una UCI de hospital público: la
-- mañana de 8 a 15 es la jornada ordinaria, las guardias se reparten según el mínimo y el máximo
-- que pide cada médico para el mes, hay reducciones de jornada y módulos de tarde. Enero de 2027.
-- El hospital y las personas son inventados.

do $$
declare
  v_entidad uuid; v_centro uuid; v_uci uuid; v_med uuid; v_jefa uuid; v_persona uuid; r record;
  t_m uuid; t_g uuid; t_gf uuid; t_mod uuid;
begin
  insert into public.entidades (nombre) values ('Hospital Público de Prueba') returning id into v_entidad;
  insert into public.nodos (entidad_id, nombre, tipo, zona_horaria, pais, region)
  values (v_entidad, 'Hospital Público de Prueba', 'centro', 'Europe/Madrid', 'ES', 'IB') returning id into v_centro;
  insert into public.nodos (entidad_id, padre_id, nombre, tipo) values (v_entidad, v_centro, 'Medicina Intensiva', 'unidad') returning id into v_uci;
  insert into public.estamentos (entidad_id, nombre) values (v_entidad, 'Medicina') returning id into v_med;
  insert into public.escalones (entidad_id, nombre, altura, capacidades)
  values (v_entidad, 'Jefa de servicio', 20, '{ver,gestionar,configurar,validar,cobertura}') returning id into v_jefa;
  insert into public.escalones (entidad_id, nombre, altura, base, reporta_a) values (v_entidad, 'Médico adjunto', 0, true, v_jefa);

  -- Quién pide cuántas guardias en enero (null: hace módulos, no guardias) y su reducción de jornada.
  create temp table equipo_publico (nombre text, apellidos text, correo text, gmin int, gmax int, rj numeric) on commit drop;
  insert into equipo_publico values
    ('Teresa', 'Amengual', 'amengual@publico.test', 1, 2, 50),
    ('Lidia', 'Fiol', 'fiol@publico.test', 4, 5, 20),
    ('Miguel', 'Pascual', 'pascual@publico.test', 4, 5, null),
    ('Carmen', 'Vives', 'vives@publico.test', 4, 5, null),
    ('Javier', 'Sureda', 'sureda@publico.test', 4, 5, 30),
    ('Lucía', 'Riutort', 'riutort@publico.test', 4, 5, null),
    ('Pablo', 'Moll', 'moll@publico.test', 4, 5, null),
    ('Elena', 'Rigo', 'rigo@publico.test', 4, 5, null),
    ('Sergio', 'Cerdà', 'cerda@publico.test', 8, 9, null),
    ('Mónica', 'Bonet', 'bonet@publico.test', 8, 9, null),
    ('Jordi', 'Obrador', 'obrador@publico.test', 8, 9, null),
    ('Rosa', 'Salvà', 'salva@publico.test', null, null, null),
    ('Tomeu', 'Gelabert', 'gelabert@publico.test', null, null, null),
    ('Pilar', 'Lladó', 'llado@publico.test', null, null, null),
    ('Jaume', 'Bestard', 'bestard@publico.test', null, null, null),
    ('Isabel', 'Crespí', 'crespi@publico.test', null, null, null);
  for r in select * from equipo_publico loop
    insert into public.personas (entidad_id, nombre, apellidos) values (v_entidad, r.nombre, r.apellidos) returning id into v_persona;
    insert into public.correos (entidad_id, persona_id, correo) values (v_entidad, v_persona, r.correo);
    insert into public.contratos (entidad_id, persona_id, nodo_id, estamento_id, vigente_desde)
    values (v_entidad, v_persona, v_uci, v_med, date '2026-12-01');
    if r.nombre = 'Mónica' then
      insert into public.cargos (entidad_id, persona_id, nodo_id, escalon_id) values (v_entidad, v_persona, v_uci, v_jefa);
    end if;
  end loop;

  -- La mañana es la jornada ordinaria; la guardia de entre semana va de 15 a 8 y la de fin de
  -- semana o festivo de 8 a 8, con la hora de pase pagada; el módulo de tarde, de 15 a 19.
  insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos, ordinario, color)
  values (v_entidad, v_uci, v_med, 'M', 'Mañana', '08:00', 420, true, 'azul') returning id into t_m;
  insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos, minutos_pase, guardia, cuenta_en_jornada, color)
  values (v_entidad, v_uci, v_med, 'G', 'Guardia', '15:00', 1020, 60, true, false, 'violeta') returning id into t_g;
  insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos, minutos_pase, guardia, cuenta_en_jornada, color)
  values (v_entidad, v_uci, v_med, 'GF', 'Guardia de fin de semana', '08:00', 1440, 60, true, false, 'rosa') returning id into t_gf;
  insert into public.tipos_turno (entidad_id, nodo_id, estamento_id, sigla, nombre, inicio_local, minutos, cuenta_en_jornada, color)
  values (v_entidad, v_uci, v_med, 'MOD', 'Módulo de tarde', '15:00', 240, false, 'verde') returning id into t_mod;
  -- Al menos 6 de mañana y sin tope, dos de guardia cada día y hasta dos módulos por tarde.
  insert into public.coberturas (entidad_id, nodo_id, estamento_id, tipo_turno_id, clase, requeridas, tope, sin_tope) values
    (v_entidad, v_uci, v_med, t_m, 'laborable', 6, null, true),
    (v_entidad, v_uci, v_med, t_g, 'laborable', 2, null, false),
    (v_entidad, v_uci, v_med, t_gf, 'fin_de_semana', 2, null, false),
    (v_entidad, v_uci, v_med, t_mod, 'laborable', 0, 2, false);
  insert into public.reglas (entidad_id, clave, nodo_id, estamento_id, valores, dureza, fuente) values
    (v_entidad, 'descanso_tras_turno', v_uci, v_med, jsonb_build_object('tipo_turno_id', t_g, 'minutos', 1440, 'valorado', true), 'relativa', 'Descanso tras la guardia'),
    (v_entidad, 'descanso_tras_turno', v_uci, v_med, jsonb_build_object('tipo_turno_id', t_gf, 'minutos', 2160, 'valorado', true), 'relativa', 'Descanso tras la guardia de fin de semana'),
    (v_entidad, 'maximo_al_mes', v_uci, v_med, jsonb_build_object('tipo_turno_id', t_mod, 'veces', 3), 'relativa', 'Módulos de tarde');
  insert into public.festivos (entidad_id, nodo_id, fecha, nombre, ambito) values
    (v_entidad, v_centro, '2027-01-01', 'Año Nuevo', 'nacional'),
    (v_entidad, v_centro, '2027-01-06', 'Epifanía del Señor', 'nacional');

  insert into public.peticiones (entidad_id, persona_id, nodo_id, estamento_id, ejercicio, periodo, guardias_min, guardias_max)
  select v_entidad, p.id, v_uci, v_med, 2027, 1, e.gmin, e.gmax
  from equipo_publico e join public.personas p on p.entidad_id = v_entidad and p.nombre = e.nombre
  where e.gmin is not null;
  -- Teresa y Lidia, para todo el año; Javier, solo enero.
  insert into public.reducciones (entidad_id, persona_id, porcentaje, desde, hasta)
  select v_entidad, p.id, e.rj, '2027-01-01', case when e.nombre = 'Javier' then date '2027-01-31' else date '2027-12-31' end
  from equipo_publico e join public.personas p on p.entidad_id = v_entidad and p.nombre = e.nombre
  where e.rj is not null;
  -- Sus días de reducción de enero, ya aprobados: Teresa los lunes y martes, Lidia los viernes y
  -- Javier los jueves. El 28 de Javier todavía espera a la jefa.
  insert into public.ausencias (entidad_id, persona_id, tipo, inicio, fin, estado)
  select v_entidad, p.id, 'reduccion', (x.d::date)::timestamp at time zone 'Europe/Madrid', (x.d::date + 1)::timestamp at time zone 'Europe/Madrid', x.estado
  from (values ('Teresa', '2027-01-04', 'aprobada'), ('Teresa', '2027-01-05', 'aprobada'), ('Teresa', '2027-01-11', 'aprobada'), ('Teresa', '2027-01-12', 'aprobada'),
               ('Teresa', '2027-01-18', 'aprobada'), ('Teresa', '2027-01-19', 'aprobada'), ('Teresa', '2027-01-25', 'aprobada'), ('Teresa', '2027-01-26', 'aprobada'),
               ('Lidia', '2027-01-08', 'aprobada'), ('Lidia', '2027-01-15', 'aprobada'), ('Lidia', '2027-01-22', 'aprobada'), ('Lidia', '2027-01-29', 'aprobada'),
               ('Javier', '2027-01-07', 'aprobada'), ('Javier', '2027-01-14', 'aprobada'), ('Javier', '2027-01-21', 'aprobada'), ('Javier', '2027-01-28', 'solicitada')) x (nombre, d, estado)
  join public.personas p on p.entidad_id = v_entidad and p.nombre = x.nombre;
  insert into public.ausencias (entidad_id, persona_id, tipo, inicio, fin, estado)
  select v_entidad, p.id, 'vacaciones', timestamp '2027-01-11 00:00' at time zone 'Europe/Madrid', timestamp '2027-01-16 00:00' at time zone 'Europe/Madrid', 'aprobada'
  from public.personas p where p.entidad_id = v_entidad and p.nombre = 'Miguel';
  -- Los módulos se ponen a mano en tardes sueltas, como haría la jefa con un clic.
  insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado, origen)
  select v_entidad, v_uci, v_med, t_mod, p.id, (x.d::date + time '15:00') at time zone 'Europe/Madrid', (x.d::date + time '19:00') at time zone 'Europe/Madrid', 'borrador', 'manual'
  from (values ('Rosa', '2027-01-13'), ('Rosa', '2027-01-27'), ('Tomeu', '2027-01-20'), ('Pilar', '2027-01-13'),
               ('Jaume', '2027-01-21'), ('Isabel', '2027-01-19')) x (nombre, d)
  join public.personas p on p.entidad_id = v_entidad and p.nombre = x.nombre;
end
$$;
