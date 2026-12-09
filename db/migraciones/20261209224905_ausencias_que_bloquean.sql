-- Ausencias que bloquean y ausencias que avisan (9 de diciembre de 2026).
--
-- La baja (en Chile, licencia médica), las vacaciones y los permisos aprobados bloquean: en
-- esos días nadie le pone turnos a la persona, venga de donde venga el cambio (el jefe, un
-- colega, el generador o la planilla). Lo que ya tenía sigue a su nombre, por cubrir, hasta
-- que otro lo haga. Un curso, un congreso u otra ausencia solo avisan: ya no cierran la
-- permuta, la cesión ni apuntarse a un turno libre, y el generador los pone igual.

-- Nadie entra en un turno durante una baja, unas vacaciones o un permiso aprobados, venga
-- de donde venga: el jefe, un colega, el generador o la planilla. Lo que ya tenía sigue a
-- su nombre, por cambiar, hasta que otro lo haga. Un curso o un congreso no bloquean.
create or replace function public._turnos_disponible()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_zona text;
begin
  if new.persona_id is null or new.estado not in ('borrador', 'publicado') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.persona_id is not distinct from old.persona_id
     and new.inicio = old.inicio and new.fin = old.fin then
    return new;
  end if;
  if exists (
    select 1 from public.ausencias a
    where a.persona_id = new.persona_id and a.estado = 'aprobada' and public._ausencia_bloquea(a.tipo)
      and a.inicio < new.fin and a.fin > new.inicio) then
    select n.zona_horaria into v_zona from public.nodos n where n.id = new.nodo_id;
    raise exception '% no está disponible el %.', public._nombre(new.persona_id),
      to_char(new.inicio at time zone v_zona, 'DD/MM/YYYY');
  end if;
  return new;
end
$$;

-- Turnos en borrador a partir de las rotaciones de un nodo y estamento.
-- Las horas se calculan en reloj local del nodo. Solo rellena huecos: cada día
-- pone de cada tipo los que faltan para la cobertura (uno si la unidad no la
-- define), sin contar lo que ya hay, sea borrador, publicado o hecho. Lo que
-- choca con un turno ya existente de la misma persona, o cae en una ausencia
-- aprobada, se salta. Nunca cambia ni borra nada.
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
    select d.entidad_id, d.nodo_id, d.estamento_id, d.persona_id, d.zona, d.fecha, d.ancla,
           tt.id as tipo_turno_id, tt.inicio_local, tt.minutos
    from d
    join public.ciclos ci on ci.id = d.ciclo_id
    join public.pasos pa on pa.ciclo_id = d.ciclo_id
      and pa.orden = (((d.fecha - d.ancla) % d.largo) + d.largo) % d.largo
    join public.tipos_turno tt on tt.id = pa.tipo_turno_id
    where (ci.fin_de_semana or extract(isodow from d.fecha) < 6)
      and not exists (
      select 1 from public.ausencias a
      where a.persona_id = d.persona_id and a.estado = 'aprobada' and public._ausencia_bloquea(a.tipo)
        and a.inicio < ((d.fecha + tt.inicio_local + make_interval(mins => tt.minutos)) at time zone d.zona)
        and a.fin > ((d.fecha + tt.inicio_local) at time zone d.zona))
  ),
  cobertura as (
    select c.fecha, c.tipo_turno_id, max(c.requeridas) as requeridas
    from public._cobertura_rango(p_nodo, p_estamento, p_desde, p_hasta, array['borrador', 'publicado', 'realizado']) c
    group by c.fecha, c.tipo_turno_id
  ),
  ya as (
    -- Puestos vivos que ya hay cada día por tipo, como los cuenta la cobertura:
    -- un turno por tramos cuenta una vez, y uno con todos sus tramos quitados, ninguna.
    select p.fecha, p.tipo_turno_id, count(*) as n
    from public._puestos(p_nodo, p_estamento, p_desde, p_hasta, array['borrador', 'publicado', 'realizado']) p
    group by 1, 2
  ),
  candidatos as (
    select t.*,
           row_number() over (partition by t.fecha, t.tipo_turno_id order by t.ancla, t.persona_id) as puesto,
           coalesce(c.requeridas, 1) - coalesce(y.n, 0) as hueco
    from t
    left join cobertura c on c.fecha = t.fecha and c.tipo_turno_id = t.tipo_turno_id
    left join ya y on y.fecha = t.fecha and y.tipo_turno_id = t.tipo_turno_id
  ),
  ins as (
    insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado, origen)
    select c.entidad_id, c.nodo_id, c.estamento_id, c.tipo_turno_id, c.persona_id,
           (c.fecha + c.inicio_local) at time zone c.zona,
           (c.fecha + c.inicio_local + make_interval(mins => c.minutos)) at time zone c.zona,
           'borrador', 'ciclo'
    from candidatos c
    where c.puesto <= c.hueco
    on conflict do nothing
    returning 1
  )
  select count(*) into v_n from ins;
  return v_n;
end
$$;

-- Turnos en borrador a partir de los turnos fijos de un nodo y estamento, por
-- prioridad. Cada fijo cae en los días que dice (el día de la semana, cuáles del
-- mes y, si hace falta, el día antes) y pone su turno si ese día falta: no toca lo
-- que ya hay, no pone a quien está ausente ni a quien ya tiene algo que se cruza.
-- Si el fijo es de una parte del turno (la tarde y la noche de la guardia), el
-- turno se crea por tramos y el resto queda sin cubrir. Devuelve cuántos puso y,
-- de los que no, el día, la persona, el turno y por qué.
create or replace function public.materializar_fijos(p_nodo uuid, p_estamento uuid, p_desde date, p_hasta date)
returns jsonb
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_f record;
  v_zona text;
  v_ancla date;
  v_dia date;
  v_semana integer;
  v_ultima boolean;
  v_ini timestamptz;
  v_fin timestamptz;
  v_pi timestamptz;
  v_pf timestamptz;
  v_req integer;
  v_ya integer;
  v_id uuid;
  v_tramos jsonb;
  v_motivo text;
  v_creados integer := 0;
  v_omitidos jsonb := '[]';
begin
  if not public.puede('gestionar', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para gestionar este cuadrante.';
  end if;
  if p_hasta < p_desde or p_hasta - p_desde > 400 then
    raise exception 'El rango de fechas no es válido (máximo 400 días).';
  end if;
  select n.zona_horaria into v_zona from public.nodos n where n.id = p_nodo;
  for v_f in
    select f.*, tt.inicio_local, tt.minutos, tt.sigla, pe.nombre || ' ' || pe.apellidos as quien
    from public.fijos f
    join public.tipos_turno tt on tt.id = f.tipo_turno_id
    join public.personas pe on pe.id = f.persona_id
    where f.nodo_id = p_nodo and f.estamento_id = p_estamento and f.activo and pe.activo
      and f.desde <= p_hasta and (f.hasta is null or f.hasta >= p_desde)
    order by f.prioridad, f.created_at, f.id
  loop
    for v_ancla in
      select g::date from generate_series((p_desde - 6)::timestamp, (p_hasta + 6)::timestamp, interval '1 day') g
    loop
      v_dia := v_ancla + v_f.desplazamiento;
      continue when extract(isodow from v_ancla) <> v_f.dia_semana
        or v_dia < greatest(p_desde, v_f.desde) or v_dia > least(p_hasta, coalesce(v_f.hasta, p_hasta));
      v_semana := (extract(day from v_ancla)::integer + 6) / 7;
      v_ultima := extract(month from v_ancla + 7) <> extract(month from v_ancla);
      continue when v_f.semanas is not null
        and not (v_semana = any (v_f.semanas) or (v_ultima and -1 = any (v_f.semanas)));
      v_ini := (v_dia + v_f.inicio_local) at time zone v_zona;
      v_fin := (v_dia + v_f.inicio_local + make_interval(mins => v_f.minutos)) at time zone v_zona;
      v_pi := v_ini;
      v_pf := v_fin;
      if v_f.desde_hora is not null then
        v_pi := (v_dia + case when v_f.desde_hora >= v_f.inicio_local then 0 else 1 end + v_f.desde_hora) at time zone v_zona;
        v_pf := ((v_pi at time zone v_zona)::date + case when v_f.hasta_hora > v_f.desde_hora then 0 else 1 end + v_f.hasta_hora) at time zone v_zona;
      end if;
      v_motivo := null;
      if v_pi < v_ini or v_pf > v_fin then
        v_motivo := 'la parte que hace no cae dentro del turno';
      elsif exists (
        select 1 from public.ausencias a
        where a.persona_id = v_f.persona_id and a.estado = 'aprobada' and public._ausencia_bloquea(a.tipo)
          and a.inicio < v_pf and a.fin > v_pi) then
        v_motivo := 'tiene una ausencia ese día';
      elsif exists (
        select 1 from public.turnos x
        where x.nodo_id = p_nodo and x.estamento_id = p_estamento and x.tipo_turno_id = v_f.tipo_turno_id
          and x.persona_id = v_f.persona_id and x.estado in ('borrador', 'publicado', 'realizado')
          and (x.inicio at time zone v_zona)::date = v_dia) then
        continue;
      else
        select count(*) into v_ya
        from public._puestos(p_nodo, p_estamento, v_dia, v_dia, array['borrador', 'publicado', 'realizado']) p
        where p.tipo_turno_id = v_f.tipo_turno_id;
        select max(c.requeridas) into v_req
        from public._cobertura_rango(p_nodo, p_estamento, v_dia, v_dia, array['borrador', 'publicado', 'realizado']) c
        where c.tipo_turno_id = v_f.tipo_turno_id;
        if coalesce(v_req, 1) - v_ya <= 0 then
          v_motivo := case when v_ya > 0 then format('ya hay %s ese día', v_f.sigla) else 'ese día no hace falta' end;
        end if;
      end if;
      if v_motivo is null then
        begin
          if v_pi = v_ini and v_pf = v_fin then
            insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado, origen)
            values (v_f.entidad_id, p_nodo, p_estamento, v_f.tipo_turno_id, v_f.persona_id, v_ini, v_fin, 'borrador', 'fijo');
          else
            insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado, origen)
            values (v_f.entidad_id, p_nodo, p_estamento, v_f.tipo_turno_id, null, v_ini, v_fin, 'borrador', 'fijo')
            returning id into v_id;
            v_tramos := '[]';
            if v_pi > v_ini then
              v_tramos := v_tramos || jsonb_build_array(jsonb_build_object('inicio', v_ini, 'fin', v_pi, 'persona_id', null));
            end if;
            v_tramos := v_tramos || jsonb_build_array(jsonb_build_object('inicio', v_pi, 'fin', v_pf, 'persona_id', v_f.persona_id));
            if v_pf < v_fin then
              v_tramos := v_tramos || jsonb_build_array(jsonb_build_object('inicio', v_pf, 'fin', v_fin, 'persona_id', null));
            end if;
            perform public._fraccionar(v_id, v_tramos);
          end if;
          v_creados := v_creados + 1;
        exception
          when exclusion_violation then
            v_motivo := 'ya tiene otro turno que se cruza';
        end;
      end if;
      if v_motivo is not null then
        v_omitidos := v_omitidos || jsonb_build_array(jsonb_build_object(
          'fecha', v_dia, 'persona', v_f.quien, 'sigla', v_f.sigla, 'motivo', v_motivo));
      end if;
    end loop;
  end loop;
  return jsonb_build_object('creados', v_creados, 'omitidos', v_omitidos);
end
$$;

-- ¿Está libre esa persona en ese horario? p_excepto: turnos que va a soltar. Un curso
-- o un congreso no la ocupan: solo avisan.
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
    where a.persona_id = p_persona and a.estado = 'aprobada' and public._ausencia_bloquea(a.tipo)
      and tstzrange(a.inicio, a.fin, '[)') && tstzrange(p_inicio, p_fin, '[)')) then
    raise exception '% no está disponible en ese horario.', public._nombre(p_persona);
  end if;
end
$$;

create trigger turnos_disponible before insert or update of persona_id, inicio, fin on public.turnos
  for each row execute function public._turnos_disponible();

revoke all on function public._turnos_disponible() from public, anon, authenticated;
