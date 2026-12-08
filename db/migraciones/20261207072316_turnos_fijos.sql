-- Turnos fijos con prioridad: lo que una persona hace siempre que se da un día
-- (todos los martes la tarde y la noche de la guardia, el último sábado de cada mes,
-- el primer y el segundo domingo con la preguardia del sábado anterior). Se ponen
-- antes que las secuencias, que solo rellenan lo que falta.
--
-- 1. Tabla fijos, con registro de cambios, reglas de acceso (la ve la persona y
--    quien ve el cuadrante; la escribe quien lo gestiona) y permisos.
-- 2. materializar_fijos: los borradores de un rango, por prioridad, con lo que no
--    puso y por qué.
-- 3. generar_cuadrante: primero los fijos y después las secuencias.

-- Turnos fijos: lo que una persona hace siempre que se da un día, con prioridad
-- sobre las secuencias. En Miramar, quien hace todos los martes la tarde y la noche
-- de la guardia y el último sábado de cada mes la guardia entera, o quien hace la
-- guardia del primer y el segundo domingo de cada mes con la preguardia de la
-- mañana del sábado anterior.
create table public.fijos (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  persona_id uuid not null,
  nodo_id uuid not null,
  estamento_id uuid not null,
  tipo_turno_id uuid not null,
  dia_semana smallint not null check (dia_semana between 1 and 7),
  semanas smallint[] check (semanas is null or (cardinality(semanas) between 1 and 6 and semanas <@ array[-1, 1, 2, 3, 4, 5]::smallint[])),
  desplazamiento smallint not null default 0 check (desplazamiento between -6 and 6),
  desde_hora time,
  hasta_hora time,
  prioridad smallint not null default 1 check (prioridad between 1 and 99),
  desde date not null,
  hasta date,
  nota text check (char_length(nota) <= 300),
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (hasta is null or hasta >= desde),
  check ((desde_hora is null) = (hasta_hora is null) and (desde_hora is null or desde_hora <> hasta_hora)),
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete no action,
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action,
  foreign key (tipo_turno_id, entidad_id) references public.tipos_turno (id, entidad_id) on delete no action
);
comment on column public.fijos.dia_semana is 'Día de la semana que manda, de 1 (lunes) a 7 (domingo).';
comment on column public.fijos.semanas is
  'Cuáles de ese día en el mes: 1 a 5 (el primero, el segundo...) y -1 (el último). Vacío: todos.';
comment on column public.fijos.desplazamiento is
  'Días respecto del día que manda: -1 es el día antes (la preguardia del sábado de un domingo de guardia).';
comment on column public.fijos.desde_hora is
  'Con hasta_hora, la parte del turno que hace la persona (en la guardia de 09:00, la tarde y la noche son de 15:00 a 09:00); el resto queda sin cubrir. Vacías: el turno entero.';
comment on column public.fijos.prioridad is 'Se ponen antes los de número más bajo; todos van antes que las secuencias.';
create index fijos_nodo_idx on public.fijos (nodo_id, estamento_id);
create index fijos_persona_idx on public.fijos (persona_id);
create index fijos_tipo_idx on public.fijos (tipo_turno_id);

create trigger auditar after insert or update or delete on public.fijos
  for each row execute function public._auditar();
create trigger poner_updated_at before update on public.fijos
  for each row execute function public.poner_updated_at();
alter table public.fijos enable row level security;
create policy fijos_ver on public.fijos for select to authenticated
  using (persona_id in (select public.mis_personas()) or public.puede('ver', nodo_id, estamento_id));
create policy fijos_escribir on public.fijos for all to authenticated
  using (public.puede('gestionar', nodo_id, estamento_id))
  with check (public.puede('gestionar', nodo_id, estamento_id));
revoke all on public.fijos from anon, authenticated;
grant select, insert, update, delete on public.fijos to authenticated;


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
        where a.persona_id = v_f.persona_id and a.estado = 'aprobada' and a.inicio < v_pf and a.fin > v_pi) then
        v_motivo := 'tiene una ausencia ese día';
      elsif exists (
        select 1 from public.turnos x
        where x.nodo_id = p_nodo and x.estamento_id = p_estamento and x.tipo_turno_id = v_f.tipo_turno_id
          and x.persona_id = v_f.persona_id and x.estado in ('borrador', 'publicado', 'realizado')
          and (x.inicio at time zone v_zona)::date = v_dia) then
        continue;
      else
        select count(*) into v_ya from public.turnos x
        where x.nodo_id = p_nodo and x.estamento_id = p_estamento and x.tipo_turno_id = v_f.tipo_turno_id
          and x.turno_origen_id is null and x.estado in ('borrador', 'publicado', 'realizado', 'fraccionado')
          and (x.inicio at time zone v_zona)::date = v_dia;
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
            values (v_f.entidad_id, p_nodo, p_estamento, v_f.tipo_turno_id, v_f.persona_id, v_ini, v_fin, 'borrador', 'ciclo');
          else
            insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado, origen)
            values (v_f.entidad_id, p_nodo, p_estamento, v_f.tipo_turno_id, null, v_ini, v_fin, 'borrador', 'ciclo')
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

-- El cuadrante en borrador de un rango: primero los turnos fijos, por prioridad,
-- y después las secuencias, que solo rellenan lo que falta.
create or replace function public.generar_cuadrante(p_nodo uuid, p_estamento uuid, p_desde date, p_hasta date)
returns jsonb
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_fijos jsonb;
begin
  v_fijos := public.materializar_fijos(p_nodo, p_estamento, p_desde, p_hasta);
  return jsonb_build_object(
    'fijos', v_fijos,
    'secuencias', public.materializar_ciclos(p_nodo, p_estamento, p_desde, p_hasta));
end
$$;

revoke all on function public.materializar_fijos(uuid, uuid, date, date) from public, anon, authenticated;
revoke all on function public.generar_cuadrante(uuid, uuid, date, date) from public, anon, authenticated;
grant execute on function public.materializar_fijos(uuid, uuid, date, date), public.generar_cuadrante(uuid, uuid, date, date) to authenticated;
