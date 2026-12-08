

-- 8. Funciones de acceso --------------------------------------------------

create or replace function public.mis_personas()
returns setof uuid
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select p.id from public.personas p
  where p.usuario_id = (select auth.uid()) and p.activo
$$;

create or replace function public.mi_persona(p_entidad uuid)
returns uuid
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select p.id from public.personas p
  where p.usuario_id = (select auth.uid()) and p.activo and p.entidad_id = p_entidad
$$;

create or replace function public.es_de_entidad(p_entidad uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1 from public.personas p
    where p.usuario_id = (select auth.uid()) and p.activo and p.entidad_id = p_entidad)
$$;

create or replace function public.es_administrador(p_entidad uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1 from public.cargos c
    join public.personas p on p.id = c.persona_id and p.activo
    where p.usuario_id = (select auth.uid()) and c.entidad_id = p_entidad and c.rol = 'administrador')
$$;

-- Qué roles dan cada capacidad. Ver: todos los cargos. Gestionar (cuadrante,
-- solicitudes, ausencias, horas): sin el director. Configurar (estructura,
-- reglas, tipos de turno, tarifas): administrador y jefes. Cobertura (cuántas
-- personas lleva cada turno, y revisar los festivos): administrador, director y jefes.
create or replace function public.roles_para(p_capacidad text)
returns text[]
language sql immutable
set search_path = public, extensions, pg_temp
as $$
  select case p_capacidad
    when 'ver' then array['administrador', 'director', 'jefe_estamento', 'jefe_servicio', 'coordinador']
    when 'gestionar' then array['administrador', 'jefe_estamento', 'jefe_servicio', 'coordinador']
    when 'configurar' then array['administrador', 'jefe_estamento', 'jefe_servicio']
    when 'cobertura' then array['administrador', 'director', 'jefe_estamento', 'jefe_servicio']
    when 'validar' then array['administrador', 'jefe_estamento', 'jefe_servicio']
    else array[]::text[]
  end
$$;

-- ¿Tengo esta capacidad sobre el nodo (o un ancestro) y el estamento?
-- Con p_estamento vacío solo valen cargos sin estamento.
create or replace function public.puede(p_capacidad text, p_nodo uuid, p_estamento uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1
    from public.cargos c
    join public.personas p on p.id = c.persona_id and p.activo
    join public.nodos cn on cn.id = c.nodo_id
    join public.nodos t on t.id = p_nodo
    where p.usuario_id = (select auth.uid())
      and t.ruta <@ cn.ruta
      and (c.estamento_id is null or c.estamento_id = p_estamento)
      and c.rol = any (public.roles_para(p_capacidad)))
$$;

-- Igual, pero con cualquier estamento.
create or replace function public.puede_algo(p_capacidad text, p_nodo uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1
    from public.cargos c
    join public.personas p on p.id = c.persona_id and p.activo
    join public.nodos cn on cn.id = c.nodo_id
    join public.nodos t on t.id = p_nodo
    where p.usuario_id = (select auth.uid())
      and t.ruta <@ cn.ruta
      and c.rol = any (public.roles_para(p_capacidad)))
$$;

-- ¿Trabajo en este nodo o en uno que lo contiene? Lo da un contrato vigente.
create or replace function public.es_integrante(p_nodo uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1
    from public.contratos k
    join public.personas p on p.id = k.persona_id and p.activo
    join public.nodos kn on kn.id = k.nodo_id
    join public.nodos t on t.id = p_nodo
    where p.usuario_id = (select auth.uid())
      and t.ruta <@ kn.ruta
      and (k.vigente_hasta is null or k.vigente_hasta >= current_date))
$$;

-- Las dos siguientes devuelven todo el alcance de una vez. En las tablas
-- grandes (turnos, movimientos) las reglas de acceso las usan con "in (select ...)",
-- que Postgres calcula una sola vez por consulta en vez de fila por fila.
create or replace function public.nodos_de_mi_equipo()
returns setof uuid
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select distinct t.id
  from public.contratos k
  join public.personas p on p.id = k.persona_id and p.activo
  join public.nodos kn on kn.id = k.nodo_id
  join public.nodos t on t.entidad_id = kn.entidad_id and t.ruta <@ kn.ruta
  where p.usuario_id = (select auth.uid())
    and (k.vigente_hasta is null or k.vigente_hasta >= current_date)
$$;

-- Pares nodo y estamento sobre los que tengo una capacidad; estamento vacío: todos.
create or replace function public.alcance(p_capacidad text)
returns table (nodo_id uuid, estamento_id uuid)
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select distinct t.id, c.estamento_id
  from public.cargos c
  join public.personas p on p.id = c.persona_id and p.activo
  join public.nodos cn on cn.id = c.nodo_id
  join public.nodos t on t.entidad_id = cn.entidad_id and t.ruta <@ cn.ruta
  where p.usuario_id = (select auth.uid())
    and c.rol = any (public.roles_para(p_capacidad))
$$;

create or replace function public._es_integrante_de(p_persona uuid, p_nodo uuid, p_estamento uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1
    from public.contratos k
    join public.personas p on p.id = k.persona_id and p.activo
    join public.nodos kn on kn.id = k.nodo_id
    join public.nodos t on t.id = p_nodo
    where k.persona_id = p_persona
      and k.estamento_id = p_estamento
      and t.ruta <@ kn.ruta
      and (k.vigente_hasta is null or k.vigente_hasta >= current_date))
$$;

-- ¿Tengo esta capacidad sobre alguno de los contratos de esa persona?
create or replace function public._puede_sobre_persona(p_capacidad text, p_persona uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
      select 1 from public.contratos k
      where k.persona_id = p_persona and public.puede(p_capacidad, k.nodo_id, k.estamento_id))
    or exists (
      select 1 from public.personas p
      where p.id = p_persona and public.es_administrador(p.entidad_id))
$$;

create or replace function public._puedo_ver_solicitud(p_solicitud uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1 from public.solicitudes s
    where s.id = p_solicitud
      and (s.solicitante_id in (select public.mis_personas())
        or exists (
          select 1 from public.partes pa
          where pa.solicitud_id = s.id
            and (pa.cede_id in (select public.mis_personas()) or pa.recibe_id in (select public.mis_personas())))
        or public.puede('ver', s.nodo_id, s.estamento_id)))
$$;

create or replace function public._gestiona_oferta(p_oferta uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1 from public.ofertas o
    where o.id = p_oferta and public.puede('gestionar', o.nodo_id, o.estamento_id))
$$;

create or replace function public._es_destinatario(p_oferta uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1 from public.destinatarios d
    where d.oferta_id = p_oferta and d.persona_id in (select public.mis_personas()))
$$;

-- Ajustes que valen para un nodo: los del nodo más cercano hacia arriba.
create or replace function public.ajustes_de(p_nodo uuid)
returns public.ajustes
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select a.*
  from public.ajustes a
  join public.nodos an on an.id = a.nodo_id
  join public.nodos n on n.id = p_nodo
  where n.ruta <@ an.ruta
  order by nlevel(an.ruta) desc
  limit 1
$$;

-- Nodo del que salen los festivos de otro: el más cercano hacia arriba que dice su país.
create or replace function public.calendario_de(p_nodo uuid)
returns uuid
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select an.id
  from public.nodos an
  join public.nodos n on n.id = p_nodo
  where n.ruta <@ an.ruta and an.pais is not null
  order by nlevel(an.ruta) desc
  limit 1
$$;

-- ¿Puedo revisar los festivos de este nodo? Quien define la cobertura en él, más
-- arriba o en algo que cuelga de él: un festivo de Palma vale para todas sus unidades.
create or replace function public._puede_calendario(p_nodo uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1
    from public.cargos c
    join public.personas p on p.id = c.persona_id and p.activo
    join public.nodos cn on cn.id = c.nodo_id
    join public.nodos t on t.id = p_nodo
    where p.usuario_id = (select auth.uid())
      and (t.ruta <@ cn.ruta or cn.ruta <@ t.ruta)
      and c.rol = any (public.roles_para('cobertura')))
$$;

-- A quién se le pide revisar los festivos de un nodo: los mismos, por persona.
create or replace function public._responsables_calendario(p_nodo uuid)
returns uuid[]
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select coalesce(array_agg(distinct c.persona_id), '{}')
  from public.cargos c
  join public.personas p on p.id = c.persona_id and p.activo
  join public.nodos cn on cn.id = c.nodo_id
  join public.nodos t on t.id = p_nodo
  where (t.ruta <@ cn.ruta or cn.ruta <@ t.ruta)
    and c.rol = any (public.roles_para('cobertura'))
$$;

-- El festivo que vale un día en un nodo: suyo o de más arriba (el más cercano
-- gana), salvo los descartados. Uno que se repite cada año cae el mismo día de
-- los años siguientes. Un festivo propuesto ya cuenta.
create or replace function public._festivo_de(p_nodo uuid, p_fecha date)
returns table (nombre text, estado text)
language sql stable security definer rows 1
set search_path = public, extensions, pg_temp
as $$
  select fe.nombre, fe.estado
  from public.festivos fe
  join public.nodos n on n.id = p_nodo
  left join public.nodos fn on fn.id = fe.nodo_id
  where fe.entidad_id = n.entidad_id and fe.estado <> 'descartado'
    and (fe.fecha = p_fecha
         or (fe.cada_anio and fe.fecha < p_fecha and to_char(fe.fecha, 'MMDD') = to_char(p_fecha, 'MMDD')))
    and (fe.nodo_id is null or n.ruta <@ fn.ruta)
  order by nlevel(fn.ruta) desc nulls last, fe.fecha = p_fecha desc
  limit 1
$$;

-- Clase de un día en un nodo: festivo, fin de semana o laborable.
create or replace function public._clase_dia(p_nodo uuid, p_fecha date)
returns text
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select case
    when exists (select 1 from public._festivo_de(p_nodo, p_fecha)) then 'festivo'
    when extract(isodow from p_fecha) in (6, 7) then 'fin_de_semana'
    else 'laborable'
  end
$$;

-- Lo previsto para un tipo de turno un día de una clase dada: personas
-- requeridas, tope y el turno cuyo lugar ocupan las personas de más. Vale la
-- fila de esa clase; un festivo sin fila propia usa la del fin de semana, y
-- después la que vale para cualquier día. Sin ninguna, no hay límite (vacío).
create or replace function public._cobertura_clase(p_nodo uuid, p_estamento uuid, p_tipo uuid, p_fecha date, p_clase text)
returns table (requeridas integer, tope integer, reemplaza uuid)
language sql stable security definer rows 1
set search_path = public, extensions, pg_temp
as $$
  select co.requeridas, coalesce(co.tope, co.requeridas), co.reemplaza_tipo_id
  from public.coberturas co
  where co.nodo_id = p_nodo and co.estamento_id = p_estamento and co.tipo_turno_id = p_tipo
    and (co.vigente_desde is null or co.vigente_desde <= p_fecha)
    and (co.vigente_hasta is null or co.vigente_hasta >= p_fecha)
    and (co.clase = p_clase or (p_clase = 'festivo' and co.clase = 'fin_de_semana') or co.clase is null)
  order by case when co.clase = p_clase then 0 when co.clase is null then 2 else 1 end
  limit 1
$$;

-- «martes 02/03/2027»
create or replace function public._dia_texto(p_fecha date)
returns text
language sql immutable
set search_path = public, extensions, pg_temp
as $$
  select (array['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'])[extract(isodow from p_fecha)::integer]
    || ' ' || to_char(p_fecha, 'DD/MM/YYYY')
$$;

-- Quienes gestionan ese nodo y estamento desde el nivel más cercano.
create or replace function public._gestores(p_nodo uuid, p_estamento uuid)
returns uuid[]
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  with c as (
    select c.persona_id, nlevel(cn.ruta) as nivel
    from public.cargos c
    join public.personas p on p.id = c.persona_id and p.activo
    join public.nodos cn on cn.id = c.nodo_id
    join public.nodos t on t.id = p_nodo
    where t.ruta <@ cn.ruta
      and (c.estamento_id is null or c.estamento_id = p_estamento)
      and c.rol = any (public.roles_para('gestionar')))
  select coalesce(array_agg(distinct c.persona_id), '{}')
  from c
  where c.nivel = (select max(nivel) from c)
$$;

create or replace function public._gestores_de_persona(p_persona uuid)
returns uuid[]
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select coalesce(array_agg(distinct g), '{}')
  from public.contratos k
  cross join lateral unnest(public._gestores(k.nodo_id, k.estamento_id)) g
  where k.persona_id = p_persona
    and (k.vigente_hasta is null or k.vigente_hasta >= current_date)
$$;

create or replace function public._nombre(p_persona uuid)
returns text
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select concat_ws(' ', p.nombre, p.apellidos) from public.personas p where p.id = p_persona
$$;

create or replace function public._describir_tramo(p_turno uuid, p_inicio timestamptz, p_fin timestamptz)
returns text
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select format('%s del %s a las %s',
    tt.nombre,
    to_char(p_inicio at time zone n.zona_horaria, 'DD/MM/YYYY HH24:MI'),
    to_char(p_fin at time zone n.zona_horaria, 'HH24:MI'))
  from public.turnos t
  join public.tipos_turno tt on tt.id = t.tipo_turno_id
  join public.nodos n on n.id = t.nodo_id
  where t.id = p_turno
$$;

create or replace function public._describir_turno(p_turno uuid)
returns text
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select public._describir_tramo(t.id, t.inicio, t.fin) from public.turnos t where t.id = p_turno
$$;

-- Zona horaria con la que se le escriben fechas a una persona: la de su contrato vigente.
create or replace function public._zona_de_persona(p_persona uuid)
returns text
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select coalesce((
    select n.zona_horaria
    from public.contratos k
    join public.nodos n on n.id = k.nodo_id
    where k.persona_id = p_persona
    order by (k.vigente_hasta is null or k.vigente_hasta >= current_date) desc, k.vigente_desde desc
    limit 1), 'UTC')
$$;

create or replace function public._avisar(p_personas uuid[], p_tipo text, p_asunto text, p_cuerpo text, p_enlace text)
returns void
language sql security definer
set search_path = public, extensions, pg_temp
as $$
  insert into public.avisos (entidad_id, persona_id, tipo, asunto, cuerpo, enlace)
  select p.entidad_id, p.id, p_tipo, p_asunto, left(p_cuerpo, 1000), p_enlace
  from public.personas p
  where p.id = any (p_personas) and p.activo
$$;


-- 9. Disparadores ---------------------------------------------------------

create or replace function public._nodos_antes()
returns trigger
language plpgsql
set search_path = public, extensions, pg_temp
as $$
declare
  v_padre public.nodos;
begin
  -- actualización en cascada desde _nodos_despues: la ruta ya viene calculada
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.entidad_id <> old.entidad_id then
    raise exception 'Un nodo no puede cambiar de entidad.';
  end if;
  if tg_op = 'UPDATE' and new.padre_id is not distinct from old.padre_id then
    new.ruta := old.ruta;
  elsif new.padre_id is null then
    new.ruta := text2ltree(replace(new.id::text, '-', '_'));
  else
    select * into v_padre from public.nodos where id = new.padre_id;
    if not found then
      raise exception 'El nodo padre no existe.';
    end if;
    if tg_op = 'UPDATE' and v_padre.ruta <@ old.ruta then
      raise exception 'Un nodo no puede quedar dentro de sí mismo.';
    end if;
    new.ruta := v_padre.ruta || text2ltree(replace(new.id::text, '-', '_'));
    new.zona_horaria := coalesce(new.zona_horaria, v_padre.zona_horaria);
  end if;
  if new.zona_horaria is null then
    raise exception 'Falta la zona horaria del nodo.';
  end if;
  if not exists (select 1 from pg_timezone_names where name = new.zona_horaria) then
    raise exception 'Zona horaria desconocida: %.', new.zona_horaria;
  end if;
  return new;
end
$$;

create trigger nodos_antes before insert or update on public.nodos
  for each row execute function public._nodos_antes();

create or replace function public._nodos_despues()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if new.padre_id is null then
      insert into public.ajustes (entidad_id, nodo_id) values (new.entidad_id, new.id)
      on conflict (nodo_id) do nothing;
    end if;
  elsif new.ruta is distinct from old.ruta then
    update public.nodos
    set ruta = new.ruta || subpath(ruta, nlevel(old.ruta))
    where ruta <@ old.ruta and id <> new.id;
  end if;
  return null;
end
$$;

create trigger nodos_despues after insert or update on public.nodos
  for each row execute function public._nodos_despues();

create or replace function public._turnos_validar()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if tg_op = 'INSERT'
     or new.tipo_turno_id <> old.tipo_turno_id
     or new.nodo_id <> old.nodo_id
     or new.estamento_id <> old.estamento_id then
    if not exists (
      select 1
      from public.tipos_turno tt
      join public.nodos tn on tn.id = tt.nodo_id
      join public.nodos n on n.id = new.nodo_id
      where tt.id = new.tipo_turno_id
        and n.ruta <@ tn.ruta
        and (tt.estamento_id is null or tt.estamento_id = new.estamento_id)) then
      raise exception 'Ese tipo de turno no corresponde a este nodo o estamento.';
    end if;
  end if;
  return new;
end
$$;

create trigger turnos_validar before insert or update on public.turnos
  for each row execute function public._turnos_validar();

-- Libro de horas: cada turno realizado deja dos apuntes posibles. "realizado"
-- con los minutos de reloj local y "cambio_hora" con la hora de más o de menos
-- si el turno cruzó un cambio de hora. Si el turno cambia, se revierte lo
-- anterior y se apunta lo nuevo.
create or replace function public._registrar_horas(t public.turnos, p_signo integer)
returns void
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_zona text;
  v_en_jornada boolean;
  v_pared integer;
  v_real integer;
  v_fecha date;
  v_motivo text;
begin
  select n.zona_horaria into v_zona from public.nodos n where n.id = t.nodo_id;
  select tt.cuenta_en_jornada into v_en_jornada from public.tipos_turno tt where tt.id = t.tipo_turno_id;
  v_pared := round(extract(epoch from ((t.fin at time zone v_zona) - (t.inicio at time zone v_zona))) / 60);
  v_real := round(extract(epoch from (t.fin - t.inicio)) / 60);
  v_fecha := (t.inicio at time zone v_zona)::date;
  v_motivo := case when p_signo < 0 then 'Reversión: el turno cambió o dejó de estar realizado' end;
  if v_pared <> 0 then
    insert into public.movimientos
      (entidad_id, persona_id, nodo_id, estamento_id, fecha, tipo, minutos, en_jornada, turno_id, motivo)
    values
      (t.entidad_id, t.persona_id, t.nodo_id, t.estamento_id, v_fecha, 'realizado',
       p_signo * v_pared, v_en_jornada, t.id, v_motivo);
  end if;
  if v_real <> v_pared then
    insert into public.movimientos
      (entidad_id, persona_id, nodo_id, estamento_id, fecha, tipo, minutos, en_jornada, turno_id, motivo)
    values
      (t.entidad_id, t.persona_id, t.nodo_id, t.estamento_id, v_fecha, 'cambio_hora',
       p_signo * (v_real - v_pared), v_en_jornada, t.id,
       coalesce(v_motivo, 'Cambio de hora durante el turno'));
  end if;
end
$$;

create or replace function public._turnos_horas()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_viejo boolean := tg_op = 'UPDATE' and old.estado = 'realizado' and old.persona_id is not null;
  v_nuevo boolean := tg_op in ('INSERT', 'UPDATE') and new.estado = 'realizado' and new.persona_id is not null;
begin
  if tg_op = 'UPDATE' and v_viejo and v_nuevo
     and old.persona_id = new.persona_id and old.inicio = new.inicio and old.fin = new.fin
     and old.tipo_turno_id = new.tipo_turno_id and old.nodo_id = new.nodo_id
     and old.estamento_id = new.estamento_id then
    return null;
  end if;
  if v_viejo then
    perform public._registrar_horas(old, -1);
  end if;
  if v_nuevo then
    perform public._registrar_horas(new, 1);
  end if;
  return null;
end
$$;

-- Sin borrados: un turno realizado solo desaparece al borrar la entidad entera.
create trigger turnos_horas after insert or update on public.turnos
  for each row execute function public._turnos_horas();

-- Mes cerrado: lo que llega del turno se anota en el mes en curso, con motivo.
-- Un saldo, pago o ajuste manual sobre un mes cerrado se rechaza.
create or replace function public._movimientos_cierre()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_zona text;
begin
  if exists (
    select 1
    from public.cierres c
    join public.nodos cn on cn.id = c.nodo_id
    join public.nodos mn on mn.id = new.nodo_id
    where mn.ruta <@ cn.ruta
      and c.estamento_id = new.estamento_id
      and c.ejercicio = extract(year from new.fecha)
      and c.periodo = extract(month from new.fecha)) then
    if new.tipo in ('realizado', 'cambio_hora') then
      select zona_horaria into v_zona from public.nodos where id = new.nodo_id;
      new.motivo := concat_ws('. ', new.motivo, format('Corrige %s, mes ya cerrado', to_char(new.fecha, 'MM/YYYY')));
      new.fecha := (now() at time zone v_zona)::date;
      if exists (
        select 1
        from public.cierres c
        join public.nodos cn on cn.id = c.nodo_id
        join public.nodos mn on mn.id = new.nodo_id
        where mn.ruta <@ cn.ruta
          and c.estamento_id = new.estamento_id
          and c.ejercicio = extract(year from new.fecha)
          and c.periodo = extract(month from new.fecha)) then
        raise exception 'El mes en curso también está cerrado: hay que reabrirlo para anotar esta corrección.';
      end if;
    else
      raise exception 'El mes %/% ya está cerrado.', extract(month from new.fecha), extract(year from new.fecha);
    end if;
  end if;
  return new;
end
$$;
