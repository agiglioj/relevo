
-- Turnos en borrador a partir de las rotaciones de un nodo y estamento.
-- Las horas se calculan en reloj local del nodo; lo que choca con un turno ya
-- existente de la misma persona se salta.
create or replace function public.materializar_ciclos(p_nodo uuid, p_estamento uuid, p_desde date, p_hasta date)
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_n integer;
begin
  if not public.puede('gestionar', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para gestionar este cuadrante.';
  end if;
  if p_hasta < p_desde or p_hasta - p_desde > 400 then
    raise exception 'El rango de fechas no es válido (máximo 400 días).';
  end if;
  if exists (
    select 1 from public.rotaciones r
    join lateral (select count(*) as n, max(pa.orden) as m from public.pasos pa where pa.ciclo_id = r.ciclo_id) x on true
    where r.nodo_id = p_nodo and r.estamento_id = p_estamento and (x.n = 0 or x.m <> x.n - 1)) then
    raise exception 'Hay un ciclo vacío o con pasos que no van seguidos desde 0.';
  end if;

  with r as (
    select ro.*, n.zona_horaria as zona,
           (select count(*) from public.pasos pa where pa.ciclo_id = ro.ciclo_id) as largo
    from public.rotaciones ro
    join public.nodos n on n.id = ro.nodo_id
    where ro.nodo_id = p_nodo and ro.estamento_id = p_estamento
      and ro.desde <= p_hasta and (ro.hasta is null or ro.hasta >= p_desde)
  ),
  d as (
    select r.*, g::date as fecha
    from r
    cross join lateral generate_series(
      greatest(r.desde, p_desde)::timestamp,
      least(coalesce(r.hasta, p_hasta), p_hasta)::timestamp,
      interval '1 day') g
  ),
  t as (
    select d.entidad_id, d.nodo_id, d.estamento_id, d.persona_id, d.zona, d.fecha,
           tt.id as tipo_turno_id, tt.inicio_local, tt.minutos
    from d
    join public.pasos pa on pa.ciclo_id = d.ciclo_id
      and pa.orden = (((d.fecha - d.ancla) % d.largo) + d.largo) % d.largo
    join public.tipos_turno tt on tt.id = pa.tipo_turno_id
  ),
  ins as (
    insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado, origen)
    select t.entidad_id, t.nodo_id, t.estamento_id, t.tipo_turno_id, t.persona_id,
           (t.fecha + t.inicio_local) at time zone t.zona,
           (t.fecha + t.inicio_local + make_interval(mins => t.minutos)) at time zone t.zona,
           'borrador', 'ciclo'
    from t
    on conflict do nothing
    returning 1
  )
  select count(*) into v_n from ins;
  return v_n;
end
$$;

-- Publica los borradores de un rango y avisa a cada persona. Revisa las
-- reglas sobre lo publicado. Si algún turno lleva gente de más sin motivo, no
-- publica nada: eso se arregla en el cuadrante (motivo o quitar la asignación),
-- porque el motivo de un refuerzo no es el de saltarse una regla.
create or replace function public.publicar_turnos(
  p_nodo uuid, p_estamento uuid, p_desde date, p_hasta date,
  p_forzar boolean default false, p_motivo text default null)
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_zona text;
  v_ids uuid[];
  v_personas uuid[];
  v_excesos jsonb;
begin
  if not public.puede('gestionar', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para publicar este cuadrante.';
  end if;
  select zona_horaria into v_zona from public.nodos where id = p_nodo;
  with u as (
    update public.turnos t
    set estado = 'publicado', publicado_en = now(), persona_publicada_id = t.persona_id
    where t.nodo_id = p_nodo and t.estamento_id = p_estamento and t.estado = 'borrador'
      and (t.inicio at time zone v_zona)::date between p_desde and p_hasta
    returning t.id, t.persona_id
  )
  select coalesce(array_agg(u.id), '{}'),
         coalesce(array_agg(distinct u.persona_id) filter (where u.persona_id is not null), '{}')
  into v_ids, v_personas
  from u;

  select coalesce(jsonb_agg(to_jsonb(e)), '[]') into v_excesos from public._excesos(v_ids) e;
  if jsonb_array_length(v_excesos) > 0 then
    raise exception using
      errcode = 'RG003',
      message = 'No se publicó: ' || (select string_agg(e ->> 'detalle', ' ') from jsonb_array_elements(v_excesos) e),
      detail = v_excesos::text,
      hint = 'En el cuadrante, indica el motivo de cada persona de más o quita la asignación, y vuelve a publicar.';
  end if;
  perform public._aplicar_reglas(v_ids, p_forzar, p_motivo);
  perform public._avisar(v_personas, 'cuadrante', 'Cuadrante publicado',
    format('Ya puedes ver tus turnos del %s al %s.', to_char(p_desde, 'DD/MM/YYYY'), to_char(p_hasta, 'DD/MM/YYYY')),
    '/mi-horario');
  return cardinality(v_ids);
end
$$;

-- Comprobaciones comunes de quien propone un cambio sobre su turno.
create or replace function public._puede_proponer(p_turno public.turnos, p_yo uuid)
returns void
language plpgsql stable
set search_path = public, extensions, pg_temp
as $$
begin
  if p_yo is null then
    raise exception 'No perteneces a esta organización.';
  end if;
  if p_turno.persona_id is distinct from p_yo then
    raise exception 'Solo puedes proponer cambios sobre tus turnos.';
  end if;
  if p_turno.estado <> 'publicado' then
    raise exception 'Solo se pueden cambiar turnos publicados.';
  end if;
  if p_turno.inicio <= now() then
    raise exception 'Ese turno ya empezó.';
  end if;
end
$$;

-- Una sola solicitud pendiente por turno.
create or replace function public._sin_pendientes(p_turnos uuid[])
returns void
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if exists (
    select 1
    from public.partes pa
    join public.solicitudes s on s.id = pa.solicitud_id
    where pa.turno_id = any (p_turnos) and s.estado in ('pendiente_colega', 'pendiente_jefe')) then
    raise exception 'Ya hay una solicitud pendiente sobre ese turno.';
  end if;
end
$$;

-- ¿Está libre esa persona en ese horario? p_excepto: turnos que va a soltar.
create or replace function public._libre(p_persona uuid, p_inicio timestamptz, p_fin timestamptz, p_excepto uuid[])
returns void
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if exists (
    select 1 from public.turnos t
    where t.persona_id = p_persona
      and t.estado in ('borrador', 'publicado', 'realizado')
      and tstzrange(t.inicio, t.fin, '[)') && tstzrange(p_inicio, p_fin, '[)')
      and not (t.id = any (coalesce(p_excepto, '{}')))) then
    raise exception '% ya tiene otro turno que se cruza con ese horario.', public._nombre(p_persona);
  end if;
  if exists (
    select 1 from public.ausencias a
    where a.persona_id = p_persona and a.estado = 'aprobada'
      and tstzrange(a.inicio, a.fin, '[)') && tstzrange(p_inicio, p_fin, '[)')) then
    raise exception '% no está disponible en ese horario.', public._nombre(p_persona);
  end if;
end
$$;

create or replace function public._nueva_solicitud(p_turno public.turnos, p_tipo text, p_yo uuid, p_mensaje text)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_aj public.ajustes := public.ajustes_de(p_turno.nodo_id);
  v_id uuid;
begin
  insert into public.solicitudes (entidad_id, nodo_id, estamento_id, tipo, solicitante_id, mensaje, caduca_en)
  values (
    p_turno.entidad_id, p_turno.nodo_id, p_turno.estamento_id, p_tipo, p_yo, nullif(btrim(p_mensaje), ''),
    case when p_tipo = 'horas' then null
         else least(now() + make_interval(hours => v_aj.horas_para_responder), p_turno.inicio) end)
  returning id into v_id;
  return v_id;
end
$$;

-- Comprueba que los tramos vayan seguidos y cubran el turno entero.
-- Devuelve los tramos ordenados.
create or replace function public._validar_tramos(p_turno public.turnos, p_tramos jsonb, p_permite_hueco boolean)
returns jsonb
language plpgsql stable
set search_path = public, extensions, pg_temp
as $$
declare
  v_previo timestamptz := p_turno.inicio;
  v_tramo jsonb;
  v_inicio timestamptz;
  v_fin timestamptz;
  v_salida jsonb := '[]';
begin
  if p_tramos is null or jsonb_typeof(p_tramos) <> 'array' or jsonb_array_length(p_tramos) < 2 then
    raise exception 'Para fraccionar hacen falta al menos dos tramos.';
  end if;
  for v_tramo in
    select value from jsonb_array_elements(p_tramos) order by (value ->> 'inicio')::timestamptz
  loop
    v_inicio := (v_tramo ->> 'inicio')::timestamptz;
    v_fin := (v_tramo ->> 'fin')::timestamptz;
    if v_inicio is null or v_fin is null then
      raise exception 'Cada tramo necesita inicio y fin.';
    end if;
    if v_inicio <> v_previo then
      raise exception 'Los tramos tienen que ir seguidos, sin huecos ni solapes, desde el inicio del turno.';
    end if;
    if v_fin <= v_inicio then
      raise exception 'Cada tramo tiene que terminar después de empezar.';
    end if;
    if nullif(v_tramo ->> 'persona_id', '') is null and not p_permite_hueco then
      raise exception 'Cada tramo necesita una persona.';
    end if;
    v_salida := v_salida || jsonb_build_array(jsonb_build_object(
      'inicio', v_inicio, 'fin', v_fin, 'persona_id', nullif(v_tramo ->> 'persona_id', '')));
    v_previo := v_fin;
  end loop;
  if v_previo <> p_turno.fin then
    raise exception 'Los tramos tienen que cubrir el turno completo, hasta su fin.';
  end if;
  return v_salida;
end
$$;

-- Divide un turno: el original queda como "fraccionado" (historia) y cada
-- tramo es un turno nuevo que apunta a él. Devuelve los turnos nuevos.
create or replace function public._fraccionar(p_turno uuid, p_tramos jsonb)
returns uuid[]
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_t public.turnos;
  v_tramo jsonb;
  v_id uuid;
  v_ids uuid[] := '{}';
begin
  select * into v_t from public.turnos where id = p_turno for update;
  if v_t.estado not in ('borrador', 'publicado') then
    raise exception 'Solo se puede fraccionar un turno en borrador o publicado.';
  end if;
  perform public._validar_tramos(v_t, p_tramos, true);
  update public.turnos set estado = 'fraccionado' where id = v_t.id;
  for v_tramo in select value from jsonb_array_elements(p_tramos) loop
    insert into public.turnos (
      entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, persona_publicada_id,
      inicio, fin, estado, origen, turno_origen_id, publicado_en, nota, exceso_motivo, exceso_por)
    values (
      v_t.entidad_id, v_t.nodo_id, v_t.estamento_id, v_t.tipo_turno_id,
      nullif(v_tramo ->> 'persona_id', '')::uuid, v_t.persona_publicada_id,
      (v_tramo ->> 'inicio')::timestamptz, (v_tramo ->> 'fin')::timestamptz,
      v_t.estado, 'fraccionamiento', v_t.id, v_t.publicado_en, v_t.nota, v_t.exceso_motivo, v_t.exceso_por)
    returning id into v_id;
    v_ids := v_ids || v_id;
  end loop;
  return v_ids;
end
$$;

-- Aplica los cambios de una solicitud (sin reglas) y devuelve los turnos
-- tocados. Comprueba que nada haya cambiado desde que se pidió.
create or replace function public._cambios_solicitud(p_solicitud uuid)
returns uuid[]
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_s public.solicitudes;
  v_turno uuid;
  v_t public.turnos;
  v_pa public.partes;
  v_n integer;
  v_enteros uuid[] := '{}';
  v_cambiados uuid[] := '{}';
begin
  select * into v_s from public.solicitudes where id = p_solicitud for update;
  -- bloquea los turnos en orden fijo para no cruzarse con otra transacción
  perform t.id from public.turnos t
  where t.id in (select pa.turno_id from public.partes pa where pa.solicitud_id = p_solicitud)
  order by t.id
  for update;

  begin
    for v_turno in select distinct pa.turno_id from public.partes pa where pa.solicitud_id = p_solicitud loop
      select * into v_t from public.turnos where id = v_turno;
      if exists (
        select 1 from public.partes pa
        where pa.solicitud_id = p_solicitud and pa.turno_id = v_turno
          and pa.cede_id is distinct from v_t.persona_id) then
        raise exception 'El turno % cambió desde que se pidió el cambio.', public._describir_turno(v_turno);
      end if;
      select count(*) into v_n from public.partes pa where pa.solicitud_id = p_solicitud and pa.turno_id = v_turno;

      if v_s.tipo = 'horas' then
        select * into v_pa from public.partes pa where pa.solicitud_id = p_solicitud and pa.turno_id = v_turno;
        if v_t.estado not in ('publicado', 'realizado') or v_t.fin > now() then
          raise exception 'Solo se corrigen las horas de turnos ya trabajados.';
        end if;
        update public.turnos set inicio = v_pa.inicio, fin = v_pa.fin where id = v_turno;
        v_cambiados := v_cambiados || v_turno;
      elsif v_n = 1 then
        select * into v_pa from public.partes pa where pa.solicitud_id = p_solicitud and pa.turno_id = v_turno;
        if v_t.estado <> 'publicado' or v_t.inicio <= now() then
          raise exception 'El turno % ya no se puede cambiar.', public._describir_turno(v_turno);
        end if;
        if v_pa.inicio <> v_t.inicio or v_pa.fin <> v_t.fin then
          raise exception 'El turno % cambió de horario desde que se pidió el cambio.', public._describir_turno(v_turno);
        end if;
        v_enteros := v_enteros || v_turno;
      else
        if v_t.estado <> 'publicado' or v_t.inicio <= now() then
          raise exception 'El turno % ya no se puede cambiar.', public._describir_turno(v_turno);
        end if;
        v_cambiados := v_cambiados || public._fraccionar(v_turno, (
          select jsonb_agg(jsonb_build_object('inicio', pa.inicio, 'fin', pa.fin, 'persona_id', pa.recibe_id) order by pa.inicio)
          from public.partes pa
          where pa.solicitud_id = p_solicitud and pa.turno_id = v_turno));
      end if;
    end loop;

    if cardinality(v_enteros) > 0 then
      -- en dos pasos, para que una permuta entre turnos que se cruzan no choque consigo misma
      update public.turnos set persona_id = null where id = any (v_enteros);
      update public.turnos t
      set persona_id = pa.recibe_id, origen = v_s.tipo
      from public.partes pa
      where pa.solicitud_id = p_solicitud and pa.turno_id = t.id and t.id = any (v_enteros);
      v_cambiados := v_cambiados || v_enteros;
    end if;
  exception
    when exclusion_violation then
      raise exception 'Una de las personas ya tiene otro turno que se cruza con este horario.';
  end;
  return v_cambiados;
end
$$;

create or replace function public._aplicar_solicitud(p_solicitud uuid, p_forzar boolean, p_motivo text)
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_n integer;
begin
  v_n := public._aplicar_reglas(public._cambios_solicitud(p_solicitud), p_forzar, p_motivo);
  update public.solicitudes
  set estado = 'aprobada', resuelta_en = now(), forzada = v_n > 0,
      motivo = case when v_n > 0 then btrim(p_motivo) else motivo end
  where id = p_solicitud;
  return v_n;
end
$$;

create or replace function public._participantes(p_solicitud uuid)
returns uuid[]
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select coalesce(array_agg(distinct x), '{}')
  from (
    select s.solicitante_id as x from public.solicitudes s where s.id = p_solicitud
    union select pa.cede_id from public.partes pa where pa.solicitud_id = p_solicitud
    union select pa.recibe_id from public.partes pa where pa.solicitud_id = p_solicitud) y
$$;

create or replace function public._nombre_tipo(p_tipo text)
returns text
language sql immutable
set search_path = public, extensions, pg_temp
as $$
  select case p_tipo
    when 'permuta' then 'permuta'
    when 'traspaso' then 'cesión de turno'
    when 'fraccionamiento' then 'reparto de turno por tramos'
    when 'horas' then 'corrección de horas'
    else p_tipo end
$$;

create or replace function public.proponer_permuta(p_mi_turno uuid, p_su_turno uuid, p_mensaje text default null)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_x public.turnos;
  v_y public.turnos;
  v_yo uuid;
  v_s uuid;
begin
  perform t.id from public.turnos t where t.id in (p_mi_turno, p_su_turno) order by t.id for update;
  select * into v_x from public.turnos where id = p_mi_turno;
  select * into v_y from public.turnos where id = p_su_turno;
  if v_x.id is null or v_y.id is null then
    raise exception 'No encuentro alguno de los dos turnos.';
  end if;
  v_yo := public.mi_persona(v_x.entidad_id);
  perform public._puede_proponer(v_x, v_yo);
  if v_y.entidad_id <> v_x.entidad_id or v_y.persona_id is null or v_y.persona_id = v_yo then
    raise exception 'El otro turno tiene que ser de un colega.';
  end if;
  if v_y.estado <> 'publicado' or v_y.inicio <= now() then
    raise exception 'El turno del colega ya no se puede cambiar.';
  end if;
  if v_y.nodo_id <> v_x.nodo_id or v_y.estamento_id <> v_x.estamento_id then
    raise exception 'La permuta es entre turnos de la misma unidad y estamento.';
  end if;
  perform public._sin_pendientes(array[v_x.id, v_y.id]);
  perform public._libre(v_yo, v_y.inicio, v_y.fin, array[v_x.id]);
  perform public._libre(v_y.persona_id, v_x.inicio, v_x.fin, array[v_y.id]);
  v_s := public._nueva_solicitud(v_x, 'permuta', v_yo, p_mensaje);
  update public.solicitudes set caduca_en = least(caduca_en, v_y.inicio) where id = v_s;
  insert into public.partes (entidad_id, solicitud_id, turno_id, inicio, fin, cede_id, recibe_id)
  values (v_x.entidad_id, v_s, v_x.id, v_x.inicio, v_x.fin, v_yo, v_y.persona_id),
         (v_x.entidad_id, v_s, v_y.id, v_y.inicio, v_y.fin, v_y.persona_id, v_yo);
  perform public._avisar(array[v_y.persona_id], 'permuta', 'Te proponen una permuta',
    format('%s te propone cambiar su %s por tu %s.', public._nombre(v_yo),
           public._describir_turno(v_x.id), public._describir_turno(v_y.id)),
    '/solicitudes/' || v_s);
  return v_s;
end
$$;

create or replace function public.proponer_traspaso(p_turno uuid, p_persona uuid, p_mensaje text default null)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_t public.turnos;
  v_yo uuid;
  v_s uuid;
begin
  select * into v_t from public.turnos where id = p_turno for update;
  if not found then
    raise exception 'No encuentro ese turno.';
  end if;
  v_yo := public.mi_persona(v_t.entidad_id);
  perform public._puede_proponer(v_t, v_yo);
  if p_persona = v_yo then
    raise exception 'No puedes cederte un turno a ti mismo.';
  end if;
  if not public._es_integrante_de(p_persona, v_t.nodo_id, v_t.estamento_id) then
    raise exception 'Esa persona no pertenece a la unidad y estamento del turno.';
  end if;
  perform public._sin_pendientes(array[p_turno]);
  perform public._libre(p_persona, v_t.inicio, v_t.fin, null);
  v_s := public._nueva_solicitud(v_t, 'traspaso', v_yo, p_mensaje);
  insert into public.partes (entidad_id, solicitud_id, turno_id, inicio, fin, cede_id, recibe_id)
  values (v_t.entidad_id, v_s, v_t.id, v_t.inicio, v_t.fin, v_yo, p_persona);
  perform public._avisar(array[p_persona], 'traspaso', 'Te ofrecen un turno',
    format('%s te ofrece su %s.', public._nombre(v_yo), public._describir_turno(v_t.id)),
    '/solicitudes/' || v_s);
  return v_s;
end
$$;

-- p_tramos: [{"inicio": ..., "fin": ..., "persona_id": ...}, ...]. Quien
-- propone puede quedarse con algún tramo. Cada receptor acepta lo suyo.
create or replace function public.proponer_fraccionamiento(p_turno uuid, p_tramos jsonb, p_mensaje text default null)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_t public.turnos;
  v_yo uuid;
  v_s uuid;
  v_tramos jsonb;
  v_tramo jsonb;
  v_persona uuid;
  v_receptores uuid[] := '{}';
begin
  select * into v_t from public.turnos where id = p_turno for update;
  if not found then
    raise exception 'No encuentro ese turno.';
  end if;
  v_yo := public.mi_persona(v_t.entidad_id);
  perform public._puede_proponer(v_t, v_yo);
  v_tramos := public._validar_tramos(v_t, p_tramos, false);
  for v_tramo in select value from jsonb_array_elements(v_tramos) loop
    v_persona := (v_tramo ->> 'persona_id')::uuid;
    if v_persona <> v_yo then
      if not public._es_integrante_de(v_persona, v_t.nodo_id, v_t.estamento_id) then
        raise exception 'Una de las personas no pertenece a la unidad y estamento del turno.';
      end if;
      perform public._libre(v_persona, (v_tramo ->> 'inicio')::timestamptz, (v_tramo ->> 'fin')::timestamptz, null);
      v_receptores := v_receptores || v_persona;
    end if;
  end loop;
  if cardinality(v_receptores) = 0 then
    raise exception 'Asigna al menos un tramo a otra persona.';
  end if;
  perform public._sin_pendientes(array[p_turno]);
  v_s := public._nueva_solicitud(v_t, 'fraccionamiento', v_yo, p_mensaje);
  insert into public.partes (entidad_id, solicitud_id, turno_id, inicio, fin, cede_id, recibe_id, aceptada_en)
  select v_t.entidad_id, v_s, v_t.id, (e ->> 'inicio')::timestamptz, (e ->> 'fin')::timestamptz, v_yo,
         (e ->> 'persona_id')::uuid,
         case when (e ->> 'persona_id')::uuid = v_yo then now() end
  from jsonb_array_elements(v_tramos) e;
  perform public._avisar(array(select distinct unnest(v_receptores)), 'fraccionamiento', 'Te ofrecen un tramo de turno',
    format('%s quiere repartir su %s por tramos y te ofrece una parte.', public._nombre(v_yo), public._describir_turno(v_t.id)),
    '/solicitudes/' || v_s);
  return v_s;
end
$$;

-- Corrección del horario de un turno ya trabajado.
create or replace function public.proponer_ajuste_horas(p_turno uuid, p_inicio timestamptz, p_fin timestamptz, p_mensaje text default null)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_t public.turnos;
  v_yo uuid;
  v_s uuid;
begin
  select * into v_t from public.turnos where id = p_turno for update;
  if not found then
    raise exception 'No encuentro ese turno.';
  end if;
  v_yo := public.mi_persona(v_t.entidad_id);
  if v_yo is null or v_t.persona_id is distinct from v_yo then
    raise exception 'Solo puedes corregir las horas de tus turnos.';
  end if;
  if v_t.estado not in ('publicado', 'realizado') or v_t.fin > now() then
    raise exception 'Solo se corrigen las horas de turnos ya trabajados.';
  end if;
  if p_fin <= p_inicio then
    raise exception 'El fin tiene que ser posterior al inicio.';
  end if;
  perform public._sin_pendientes(array[p_turno]);
  v_s := public._nueva_solicitud(v_t, 'horas', v_yo, p_mensaje);
  insert into public.partes (entidad_id, solicitud_id, turno_id, inicio, fin, cede_id, recibe_id, aceptada_en)
  values (v_t.entidad_id, v_s, v_t.id, p_inicio, p_fin, v_yo, v_yo, now());
  perform public._pasar_al_jefe(v_s);
  return v_s;
end
$$;
