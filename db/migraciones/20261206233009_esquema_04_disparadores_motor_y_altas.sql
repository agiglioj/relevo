
create trigger movimientos_cierre before insert on public.movimientos
  for each row execute function public._movimientos_cierre();

-- «noviembre de 2026», para los mensajes.
create or replace function public._nombre_mes(p_ejercicio integer, p_periodo integer)
returns text
language sql immutable
set search_path = public, extensions, pg_temp
as $$
  select (array['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre',
                'octubre', 'noviembre', 'diciembre'])[p_periodo] || ' de ' || p_ejercicio
$$;

create or replace function public._mayuscula(p_texto text)
returns text
language sql immutable
set search_path = public, extensions, pg_temp
as $$
  select upper(left(p_texto, 1)) || substr(p_texto, 2)
$$;

-- Un mes no se cierra sin validar: cada turno de ese mes en el nodo que se cierra (y lo que
-- cuelga de él) tiene que estar en una unidad con el mes validado.
create or replace function public._cierre_validado()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if exists (
    select 1
    from public.turnos t
    join public.nodos tn on tn.id = t.nodo_id
    join public.nodos cn on cn.id = new.nodo_id
    where tn.ruta <@ cn.ruta
      and t.estamento_id = new.estamento_id
      and t.estado <> 'anulado'
      and extract(year from t.inicio at time zone tn.zona_horaria) = new.ejercicio
      and extract(month from t.inicio at time zone tn.zona_horaria) = new.periodo
      and not exists (
        select 1
        from public.validaciones v
        join public.nodos vn on vn.id = v.nodo_id
        where tn.ruta <@ vn.ruta
          and v.estamento_id = new.estamento_id
          and v.ejercicio = new.ejercicio
          and v.periodo = new.periodo)) then
    raise exception 'El jefe tiene que validar % antes de cerrarlo.', public._nombre_mes(new.ejercicio, new.periodo);
  end if;
  return new;
end
$$;

create trigger cierre_validado before insert on public.cierres
  for each row execute function public._cierre_validado();

-- Una validación se puede quitar mientras el mes siga abierto.
create or replace function public._validacion_abierta()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if exists (
    select 1 from public.cierres c
    where c.nodo_id = old.nodo_id and c.estamento_id = old.estamento_id
      and c.ejercicio = old.ejercicio and c.periodo = old.periodo) then
    raise exception '% está cerrado: hay que reabrirlo antes de quitar la validación.', public._mayuscula(public._nombre_mes(old.ejercicio, old.periodo));
  end if;
  return old;
end
$$;

create trigger validacion_abierta before delete on public.validaciones
  for each row execute function public._validacion_abierta();

-- El jefe valida el mes publicado de su unidad y estamento: deja de salir como tentativo y ya
-- se puede cerrar cuando termine. No se valida con turnos en borrador ni sin nada publicado.
create or replace function public.validar_mes(p_nodo uuid, p_estamento uuid, p_ejercicio integer, p_periodo integer)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_entidad uuid;
  v_zona text;
  v_persona uuid;
  v_borradores integer;
  v_publicados integer;
  v_id uuid;
begin
  if not public.puede('validar', p_nodo, p_estamento) then
    raise exception 'Solo el jefe de la unidad puede validar el mes.';
  end if;
  select entidad_id, zona_horaria into v_entidad, v_zona from public.nodos where id = p_nodo;
  v_persona := public.mi_persona(v_entidad);
  select count(*) filter (where t.estado = 'borrador'),
         count(*) filter (where t.estado in ('publicado', 'realizado'))
  into v_borradores, v_publicados
  from public.turnos t
  join public.nodos tn on tn.id = t.nodo_id
  join public.nodos n on n.id = p_nodo
  where tn.ruta <@ n.ruta
    and t.estamento_id = p_estamento
    and extract(year from t.inicio at time zone tn.zona_horaria) = p_ejercicio
    and extract(month from t.inicio at time zone tn.zona_horaria) = p_periodo;
  if v_borradores > 0 then
    raise exception '% en borrador en %: publícalos antes de validar el mes.',
      case when v_borradores = 1 then 'Queda 1 turno' else 'Quedan ' || v_borradores || ' turnos' end, public._nombre_mes(p_ejercicio, p_periodo);
  end if;
  if v_publicados = 0 then
    raise exception 'No hay turnos publicados en %.', public._nombre_mes(p_ejercicio, p_periodo);
  end if;
  insert into public.validaciones (entidad_id, nodo_id, estamento_id, ejercicio, periodo, validado_por)
  values (v_entidad, p_nodo, p_estamento, p_ejercicio, p_periodo, v_persona)
  on conflict (nodo_id, estamento_id, ejercicio, periodo) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception '% ya está validado.', public._mayuscula(public._nombre_mes(p_ejercicio, p_periodo));
  end if;
  return v_id;
end
$$;

create or replace function public._ofertas_antes()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
begin
  select t.entidad_id, t.nodo_id, t.estamento_id
  into new.entidad_id, new.nodo_id, new.estamento_id
  from public.turnos t where t.id = new.turno_id;
  if new.nodo_id is null then
    raise exception 'El turno de la oferta no existe.';
  end if;
  return new;
end
$$;

create trigger ofertas_antes before insert on public.ofertas
  for each row execute function public._ofertas_antes();

create or replace function public._reglas_validar()
returns trigger
language plpgsql
set search_path = public, extensions, pg_temp
as $$
begin
  if new.clave in ('descanso_entre_turnos', 'trabajo_continuo') then
    if jsonb_typeof(new.valores -> 'minutos') is distinct from 'number' then
      raise exception 'Esta regla necesita "minutos" como número entero positivo.';
    end if;
    if (new.valores ->> 'minutos')::numeric <= 0
       or (new.valores ->> 'minutos')::numeric <> trunc((new.valores ->> 'minutos')::numeric) then
      raise exception 'Esta regla necesita "minutos" como número entero positivo.';
    end if;
  end if;
  return new;
end
$$;

create trigger reglas_validar before insert or update on public.reglas
  for each row execute function public._reglas_validar();

-- Festivos: lo que escribe una persona es manual y queda revisado con su nombre.
-- Uno del calendario público no se edita: se confirma o se marca que no se aplica.
create or replace function public._festivos_antes()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if (select auth.uid()) is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.origen := 'manual';
    new.estado := 'confirmado';
    new.fuente := null;
  elsif new.origen <> old.origen or new.fuente is distinct from old.fuente
     or (old.origen = 'calendario_publico'
         and (new.fecha <> old.fecha or new.nombre <> old.nombre or new.ambito is distinct from old.ambito
              or new.nodo_id is distinct from old.nodo_id)) then
    raise exception 'Un festivo del calendario público no se edita: se confirma o se marca que no se aplica.';
  end if;
  if tg_op = 'INSERT' or new.estado <> old.estado then
    new.revisado_por := public.mi_persona(new.entidad_id);
    new.revisado_en := now();
  end if;
  return new;
end
$$;

create trigger festivos_antes before insert or update on public.festivos
  for each row execute function public._festivos_antes();

create or replace function public._auditar()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_fila jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and (to_jsonb(old) - 'updated_at') = (to_jsonb(new) - 'updated_at') then
    return null;
  end if;
  insert into public.cambios (entidad_id, nodo_id, estamento_id, tabla, fila_id, evento, previo, nuevo, autor)
  values (
    (v_fila ->> 'entidad_id')::uuid,
    (v_fila ->> 'nodo_id')::uuid,
    (v_fila ->> 'estamento_id')::uuid,
    tg_table_name,
    (v_fila ->> 'id')::uuid,
    case tg_op when 'INSERT' then 'alta' when 'UPDATE' then 'cambio' else 'baja' end,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end,
    (select auth.uid()));
  return null;
end
$$;

do $$
declare
  t text;
begin
  foreach t in array array['turnos', 'solicitudes', 'ofertas', 'ausencias', 'reglas', 'contratos',
                           'cargos', 'tarifas', 'cierres', 'validaciones', 'ajustes', 'nodos', 'rotaciones',
                           'coberturas', 'festivos', 'formatos_planilla']
  loop
    execute format(
      'create trigger auditar after insert or update or delete on public.%I
         for each row execute function public._auditar()', t);
  end loop;
  for t in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables tb
      on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'updated_at'
  loop
    execute format(
      'create trigger poner_updated_at before update on public.%I
         for each row execute function public.poner_updated_at()', t);
  end loop;
end
$$;


-- 10. Motor de reglas -----------------------------------------------------
-- Un solo motor con tres usos: validar cada cambio (dentro de la misma
-- transacción, así nadie se lo salta), sugerir reemplazos y revisar lo que
-- proponga el generador. Los turnos pegados cuentan como un solo bloque de
-- trabajo. Solo se informan incumplimientos en los que participa algún turno
-- cambiado, y no se repiten los que ya quedaron registrados.

create or replace function public._evaluar(p_cambiados uuid[])
returns table (
  regla_id uuid, clave text, dureza text, compensable boolean,
  persona_id uuid, turno_id uuid, minutos_faltantes integer, detalle text)
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
#variable_conflict use_column
declare
  v_desde timestamptz;
  v_hasta timestamptz;
  v_personas uuid[];
begin
  select min(t.inicio) - interval '8 days', max(t.fin) + interval '8 days',
         array_agg(distinct t.persona_id) filter (where t.persona_id is not null)
  into v_desde, v_hasta, v_personas
  from public.turnos t
  where t.id = any (p_cambiados) and t.estado in ('borrador', 'publicado', 'realizado');

  if v_personas is null then
    return;
  end if;

  return query
  with t as (
    select tu.id, tu.persona_id, tu.inicio, tu.fin
    from public.turnos tu
    where tu.persona_id = any (v_personas)
      and tu.estado in ('borrador', 'publicado', 'realizado')
      and tu.fin > v_desde and tu.inicio < v_hasta
  ),
  marcas as (
    select t.*,
      case when t.inicio <= lag(t.fin) over (partition by t.persona_id order by t.inicio) then 0 else 1 end as nuevo
    from t
  ),
  grupos as (
    select m.*, sum(m.nuevo) over (partition by m.persona_id order by m.inicio rows unbounded preceding) as bloque
    from marcas m
  ),
  bloques as (
    select g.persona_id, g.bloque, min(g.inicio) as b_inicio, max(g.fin) as b_fin,
           array_agg(g.id order by g.inicio) as ids
    from grupos g
    group by g.persona_id, g.bloque
  ),
  seguidos as (
    select b.*,
      lag(b.b_fin) over w as fin_previo,
      lag(b.ids) over w as ids_previos
    from bloques b
    window w as (partition by b.persona_id order by b.b_inicio)
  ),
  hechos as (
    select s.persona_id, s.ids[1] as turno_id, s.ids || s.ids_previos as implicados,
           'descanso_entre_turnos'::text as clave,
           round(extract(epoch from (s.b_inicio - s.fin_previo)) / 60)::integer as medida
    from seguidos s
    where s.fin_previo is not null
    union all
    select s.persona_id, s.ids[cardinality(s.ids)], s.ids,
           'trabajo_continuo'::text,
           round(extract(epoch from (s.b_fin - s.b_inicio)) / 60)::integer
    from seguidos s
  ),
  aplicables as (
    select h.persona_id, h.turno_id, h.implicados, h.clave, h.medida,
           r.id as r_id, r.dureza as r_dureza, r.compensable as r_compensable,
           (r.valores ->> 'minutos')::integer as limite
    from hechos h
    join public.turnos tu on tu.id = h.turno_id
    join public.nodos tn on tn.id = tu.nodo_id
    join public.reglas r on r.entidad_id = tu.entidad_id and r.activa and r.clave = h.clave
    join public.nodos rn on rn.id = r.nodo_id
    where tn.ruta <@ rn.ruta
      and (r.estamento_id is null or r.estamento_id = tu.estamento_id)
      and (r.persona_id is null or r.persona_id = tu.persona_id)
      and (r.vigente_desde is null or (tu.inicio at time zone tn.zona_horaria)::date >= r.vigente_desde)
      and (r.vigente_hasta is null or (tu.inicio at time zone tn.zona_horaria)::date <= r.vigente_hasta)
      and h.implicados && p_cambiados
  )
  select a.r_id, a.clave, a.r_dureza, a.r_compensable, a.persona_id, a.turno_id,
    case when a.clave = 'descanso_entre_turnos' then a.limite - a.medida end,
    case a.clave
      when 'descanso_entre_turnos' then
        format('%s: descanso de %s antes de su %s; el mínimo es %s.',
          public._nombre(a.persona_id), public._horas(a.medida), public._describir_turno(a.turno_id), public._horas(a.limite))
      else
        format('%s: %s seguidas de trabajo hasta su %s; el máximo es %s.',
          public._nombre(a.persona_id), public._horas(a.medida), public._describir_turno(a.turno_id), public._horas(a.limite))
    end
  from aplicables a
  where ((a.clave = 'descanso_entre_turnos' and a.medida < a.limite)
      or (a.clave = 'trabajo_continuo' and a.medida > a.limite))
    and not exists (
      select 1 from public.incumplimientos i
      where i.regla_id = a.r_id and i.turno_id = a.turno_id and i.persona_id = a.persona_id);
end
$$;

-- Aplica el veredicto: una absoluta bloquea; una relativa pide forzar con
-- motivo y queda registrada; una preferencia no frena. Devuelve cuántos
-- incumplimientos quedaron registrados.
create or replace function public._aplicar_reglas(p_cambiados uuid[], p_forzar boolean, p_motivo text)
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v record;
  v_absolutas jsonb := '[]';
  v_relativas jsonb := '[]';
  v_actor uuid;
  v_n integer := 0;
begin
  if p_cambiados is null or cardinality(p_cambiados) = 0 then
    return 0;
  end if;
  for v in select * from public._evaluar(p_cambiados) loop
    if v.dureza in ('absoluta', 'relativa') then
      if v.dureza = 'absoluta' then
        v_absolutas := v_absolutas || jsonb_build_array(to_jsonb(v));
      else
        v_relativas := v_relativas || jsonb_build_array(to_jsonb(v));
      end if;
    end if;
  end loop;

  if jsonb_array_length(v_absolutas) > 0 then
    raise exception using
      errcode = 'RG001',
      message = 'No se puede: ' || (select string_agg(e ->> 'detalle', ' ') from jsonb_array_elements(v_absolutas) e),
      detail = v_absolutas::text,
      hint = 'Esta regla no admite excepciones.';
  end if;

  if jsonb_array_length(v_relativas) > 0 then
    if not coalesce(p_forzar, false) or char_length(btrim(coalesce(p_motivo, ''))) < 3 then
      raise exception using
        errcode = 'RG002',
        message = 'Se incumple una regla: ' || (select string_agg(e ->> 'detalle', ' ') from jsonb_array_elements(v_relativas) e),
        detail = v_relativas::text,
        hint = 'Se puede seguir indicando un motivo; quedará registrado.';
    end if;
    select public.mi_persona(t.entidad_id) into v_actor
    from public.turnos t where t.id = (v_relativas -> 0 ->> 'turno_id')::uuid;
    insert into public.incumplimientos
      (entidad_id, regla_id, persona_id, turno_id, dureza, minutos_faltantes, detalle, forzado_por, motivo, compensable)
    select t.entidad_id, (e ->> 'regla_id')::uuid, (e ->> 'persona_id')::uuid, t.id, 'relativa',
           (e ->> 'minutos_faltantes')::integer, e ->> 'detalle', v_actor, btrim(p_motivo),
           (e ->> 'compensable')::boolean
    from jsonb_array_elements(v_relativas) e
    join public.turnos t on t.id = (e ->> 'turno_id')::uuid;
    get diagnostics v_n = row_count;
  end if;
  return v_n;
end
$$;

-- Revisión de turnos (por ejemplo, un borrador en el editor) sin cambiar nada.
create or replace function public.revisar_turnos(p_turnos uuid[])
returns table (
  regla_id uuid, clave text, dureza text, compensable boolean,
  persona_id uuid, turno_id uuid, minutos_faltantes integer, detalle text)
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if exists (
    select 1 from public.turnos t
    where t.id = any (p_turnos) and not public.puede('gestionar', t.nodo_id, t.estamento_id)) then
    raise exception 'No tienes permiso para revisar alguno de esos turnos.';
  end if;
  return query select * from public._evaluar(p_turnos);
end
$$;


-- 11. Funciones de cambios ------------------------------------------------

-- Alta de una organización: la entidad, su nodo raíz y quien la crea como
-- administrador. Lo demás (árbol, estamentos, sistemas de turno) lo pregunta
-- el asistente de alta.
create or replace function public.crear_entidad(
  p_nombre text, p_zona_horaria text, p_nodo_raiz text, p_tipo_raiz text,
  p_mi_nombre text, p_mis_apellidos text)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_correo text;
  v_entidad uuid;
  v_nodo uuid;
  v_persona uuid;
begin
  if v_uid is null then
    raise exception 'Hace falta iniciar sesión.';
  end if;
  select u.email into v_correo from auth.users u where u.id = v_uid;
  if v_correo is null then
    raise exception 'La cuenta no tiene correo.';
  end if;
  insert into public.entidades (nombre) values (btrim(p_nombre)) returning id into v_entidad;
  insert into public.nodos (entidad_id, nombre, tipo, zona_horaria)
  values (v_entidad, btrim(p_nodo_raiz), coalesce(nullif(btrim(p_tipo_raiz), ''), 'centro'), p_zona_horaria)
  returning id into v_nodo;
  insert into public.personas (entidad_id, usuario_id, nombre, apellidos)
  values (v_entidad, v_uid, btrim(p_mi_nombre), btrim(p_mis_apellidos))
  returning id into v_persona;
  insert into public.correos (entidad_id, persona_id, correo) values (v_entidad, v_persona, lower(v_correo));
  insert into public.cargos (entidad_id, persona_id, nodo_id, rol) values (v_entidad, v_persona, v_nodo, 'administrador');
  return v_entidad;
end
$$;

-- Da de alta a una persona en un nodo y estamento, con su jornada. Si el
-- correo ya existe en la entidad, solo añade el contrato.
create or replace function public.invitar_persona(
  p_nodo uuid, p_estamento uuid, p_nombre text, p_apellidos text, p_correo text,
  p_jornada_minutos integer default 0, p_jornada_periodo text default 'ejercicio', p_desde date default null)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_entidad uuid;
  v_persona uuid;
begin
  if not public.puede('configurar', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para dar de alta personas en este nodo.';
  end if;
  select entidad_id into v_entidad from public.nodos where id = p_nodo;
  select c.persona_id into v_persona
  from public.correos c
  where c.entidad_id = v_entidad and lower(c.correo) = lower(btrim(p_correo));
  if v_persona is null then
    insert into public.personas (entidad_id, nombre, apellidos)
    values (v_entidad, btrim(p_nombre), btrim(p_apellidos))
    returning id into v_persona;
    insert into public.correos (entidad_id, persona_id, correo)
    values (v_entidad, v_persona, lower(btrim(p_correo)));
  end if;
  insert into public.contratos (entidad_id, persona_id, nodo_id, estamento_id, jornada_minutos, jornada_periodo, vigente_desde)
  values (v_entidad, v_persona, p_nodo, p_estamento, coalesce(p_jornada_minutos, 0),
          coalesce(p_jornada_periodo, 'ejercicio'), coalesce(p_desde, current_date));
  return v_persona;
end
$$;

-- Al entrar por primera vez con un correo verificado, la cuenta se une a las
-- personas dadas de alta con ese correo.
create or replace function public.vincular_cuenta()
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_correo text;
  v_n integer;
begin
  select u.email into v_correo
  from auth.users u
  where u.id = v_uid and u.email_confirmed_at is not null;
  if v_correo is null then
    return 0;
  end if;
  update public.personas p
  set usuario_id = v_uid
  from public.correos c
  where c.persona_id = p.id and lower(c.correo) = lower(v_correo)
    and p.usuario_id is null and p.activo;
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

-- Supresión de datos: la persona deja de ser identificable, pero sus turnos y
-- horas quedan para el centro (registro de jornada).
create or replace function public.anonimizar_persona(p_persona uuid)
returns void
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_entidad uuid;
begin
  select entidad_id into v_entidad from public.personas where id = p_persona;
  if v_entidad is null or not public.es_administrador(v_entidad) then
    raise exception 'Solo un administrador de la entidad puede hacerlo.';
  end if;
  update public.personas
  set nombre = 'Persona', apellidos = 'dada de baja', usuario_id = null, activo = false
  where id = p_persona;
  delete from public.correos where persona_id = p_persona;
  delete from public.consentimientos where persona_id = p_persona;
  delete from public.avisos where persona_id = p_persona;
  delete from public.cargos where persona_id = p_persona;
  delete from public.nombres_planilla where persona_id = p_persona;
  update public.contratos
  set vigente_hasta = greatest(vigente_desde, current_date)
  where persona_id = p_persona and (vigente_hasta is null or vigente_hasta > current_date);
end
$$;
