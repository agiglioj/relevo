
-- El jefe registra una ausencia ya aprobada (por ejemplo, una baja avisada por
-- teléfono, que va como no disponible).
create or replace function public.registrar_ausencia(
  p_persona uuid, p_tipo text, p_inicio timestamptz, p_fin timestamptz, p_detalle text default null)
returns uuid[]
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_entidad uuid;
  v_id uuid;
begin
  if not public._puede_sobre_persona('gestionar', p_persona) then
    raise exception 'No tienes permiso para registrar ausencias de esta persona.';
  end if;
  select entidad_id into v_entidad from public.personas where id = p_persona;
  insert into public.ausencias (entidad_id, persona_id, tipo, detalle, inicio, fin, estado, resuelta_por, resuelta_en)
  values (v_entidad, p_persona, p_tipo, nullif(btrim(p_detalle), ''), p_inicio, p_fin, 'aprobada', public.mi_persona(v_entidad), now())
  returning id into v_id;
  return public._aplicar_ausencia(v_id);
end
$$;

-- Lo que ven los compañeros: que no está disponible, sin el tipo.
create or replace function public.no_disponibles(p_nodo uuid, p_desde timestamptz, p_hasta timestamptz)
returns table (persona_id uuid, inicio timestamptz, fin timestamptz)
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if not (public.es_integrante(p_nodo) or public.puede_algo('ver', p_nodo)) then
    raise exception 'No puedes ver este nodo.';
  end if;
  return query
  select a.persona_id, a.inicio, a.fin
  from public.ausencias a
  where a.estado = 'aprobada' and a.fin > p_desde and a.inicio < p_hasta
    and exists (
      select 1
      from public.contratos k
      join public.nodos kn on kn.id = k.nodo_id
      join public.nodos t on t.id = p_nodo
      where k.persona_id = a.persona_id
        and (kn.ruta <@ t.ruta or t.ruta <@ kn.ruta)
        and (k.vigente_hasta is null or k.vigente_hasta >= current_date));
end
$$;

-- Turnos que siguen a nombre de alguien con una ausencia aprobada en esas
-- horas: hay que cambiarlos. El equipo ve los publicados de su unidad, sin el
-- motivo, como turnos que necesitan a alguien; los jefes ven también los borradores.
create or replace function public.turnos_por_cambiar(p_nodo uuid, p_desde timestamptz, p_hasta timestamptz)
returns table (turno_id uuid, persona_id uuid, inicio timestamptz, fin timestamptz)
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if not (public.es_integrante(p_nodo) or public.puede_algo('ver', p_nodo)) then
    raise exception 'No puedes ver este nodo.';
  end if;
  return query
  select t.id, t.persona_id, t.inicio, t.fin
  from public.turnos t
  join public.nodos tn on tn.id = t.nodo_id
  join public.nodos n on n.id = p_nodo
  where tn.entidad_id = n.entidad_id and tn.ruta <@ n.ruta
    and t.persona_id is not null
    and t.estado in ('borrador', 'publicado')
    and t.fin > p_desde and t.inicio < p_hasta
    and ((t.estado = 'publicado' and t.nodo_id in (select public.nodos_de_mi_equipo()))
         or public.puede('ver', t.nodo_id, t.estamento_id))
    and exists (
      select 1 from public.ausencias a
      where a.persona_id = t.persona_id and a.estado = 'aprobada'
        and tstzrange(a.inicio, a.fin, '[)') && tstzrange(t.inicio, t.fin, '[)'))
  order by t.inicio;
end
$$;

-- Reemplazos para un turno: quienes están libres, con lo que incumpliría cada
-- uno. Primero los que no incumplen nada y, entre ellos, quien lleva menos horas.
create or replace function public.sugerir_reemplazos(p_turno uuid)
returns table (persona_id uuid, nombre text, apellidos text, bloqueado boolean, avisos jsonb, minutos_ejercicio integer)
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
#variable_conflict use_column
declare
  v_t public.turnos;
  v_zona text;
  v_c record;
  v_avisos jsonb;
  v_bloqueado boolean;
begin
  select * into v_t from public.turnos where id = p_turno;
  if not found or not public.puede('gestionar', v_t.nodo_id, v_t.estamento_id) then
    raise exception 'No tienes permiso para buscar reemplazos de este turno.';
  end if;
  select n.zona_horaria into v_zona from public.nodos n where n.id = v_t.nodo_id;
  create temporary table if not exists _candidatos (
    persona_id uuid, nombre text, apellidos text, bloqueado boolean, avisos jsonb, minutos_ejercicio integer
  ) on commit drop;
  truncate _candidatos;

  for v_c in
    select p.id, p.nombre, p.apellidos
    from public.personas p
    where p.entidad_id = v_t.entidad_id and p.activo
      and p.id is distinct from v_t.persona_id
      and public._es_integrante_de(p.id, v_t.nodo_id, v_t.estamento_id)
      and not exists (
        select 1 from public.ausencias a
        where a.persona_id = p.id and a.estado = 'aprobada'
          and tstzrange(a.inicio, a.fin, '[)') && tstzrange(v_t.inicio, v_t.fin, '[)'))
      and not exists (
        select 1 from public.turnos o
        where o.persona_id = p.id and o.estado in ('borrador', 'publicado', 'realizado')
          and tstzrange(o.inicio, o.fin, '[)') && tstzrange(v_t.inicio, v_t.fin, '[)'))
  loop
    v_avisos := '[]';
    v_bloqueado := false;
    begin
      update public.turnos set persona_id = v_c.id where id = p_turno;
      select coalesce(jsonb_agg(jsonb_build_object('dureza', e.dureza, 'detalle', e.detalle)), '[]'),
             coalesce(bool_or(e.dureza = 'absoluta'), false)
      into v_avisos, v_bloqueado
      from public._evaluar(array[p_turno]) e;
      raise exception using errcode = 'SIM01';
    exception
      when sqlstate 'SIM01' then null;
    end;
    insert into _candidatos values (
      v_c.id, v_c.nombre, v_c.apellidos, v_bloqueado, v_avisos,
      (select coalesce(sum(m.minutos), 0)::integer from public.movimientos m
       where m.persona_id = v_c.id and m.en_jornada
         and m.ejercicio = extract(year from v_t.inicio at time zone v_zona)));
  end loop;

  return query
  select c.persona_id, c.nombre, c.apellidos, c.bloqueado, c.avisos, c.minutos_ejercicio
  from _candidatos c
  order by c.bloqueado, jsonb_array_length(c.avisos), c.minutos_ejercicio, c.apellidos;
end
$$;

-- Enlace secreto para suscribir el calendario. Se devuelve una sola vez.
create or replace function public.crear_calendario(p_incluir_externos boolean default false)
returns text
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if auth.uid() is null then
    raise exception 'Hace falta iniciar sesión.';
  end if;
  insert into public.calendarios (usuario_id, token_hash, incluir_externos)
  values (auth.uid(), encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), coalesce(p_incluir_externos, false));
  return v_token;
end
$$;


-- 11b. Cobertura y festivos -----------------------------------------------
-- La cobertura dice cuántas personas lleva cada tipo de turno de una unidad y
-- estamento según la clase de día. Cada turno vivo es un puesto; los tramos de
-- un turno fraccionado son uno solo, con la fecha y el tipo del turno original.
-- Un puesto cuyo titular tiene una ausencia aprobada (por cambiar) sigue
-- ocupado, pero no cuenta como cubierto. Si un tipo dice a quién reemplaza, sus
-- personas por encima de lo requerido ocupan el lugar de las de ese otro tipo:
-- ese día al otro le hace falta menos gente y a este le cabe más.

-- 1 -> "1 persona"; 3 -> "3 personas"
create or replace function public._n_personas(p_n integer)
returns text
language sql immutable
set search_path = public, extensions, pg_temp
as $$
  select p_n || case when p_n = 1 then ' persona' else ' personas' end
$$;

-- "Guardia 24 h" -> "turno de guardia 24 h"
create or replace function public._turno_de(p_tipo uuid)
returns text
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select 'turno de ' || lower(left(tt.nombre, 1)) || substr(tt.nombre, 2)
  from public.tipos_turno tt where tt.id = p_tipo
$$;

create or replace function public._puestos(
  p_nodo uuid, p_estamento uuid, p_desde date, p_hasta date, p_estados text[])
returns table (
  puesto uuid, tipo_turno_id uuid, fecha date, turnos uuid[], personas uuid[], ausentes uuid[],
  cubierto boolean, ocupado boolean, justificado boolean, creado timestamptz)
language sql stable security definer rows 100
set search_path = public, extensions, pg_temp
as $$
  with z as (select n.zona_horaria as zona from public.nodos n where n.id = p_nodo),
  t as (
    select tu.id, tu.persona_id, tu.exceso_motivo, tu.created_at,
           coalesce(tu.turno_origen_id, tu.id) as puesto,
           coalesce(o.tipo_turno_id, tu.tipo_turno_id) as tipo,
           (coalesce(o.inicio, tu.inicio) at time zone z.zona)::date as fecha,
           tu.persona_id is not null and exists (
             select 1 from public.ausencias a
             where a.persona_id = tu.persona_id and a.estado = 'aprobada'
               and tstzrange(a.inicio, a.fin, '[)') && tstzrange(tu.inicio, tu.fin, '[)')) as ausente
    from public.turnos tu
    cross join z
    left join public.turnos o on o.id = tu.turno_origen_id
    where tu.nodo_id = p_nodo and tu.estamento_id = p_estamento
      and tu.estado = any (p_estados)
      -- un tramo empieza dentro de su turno original, que dura como mucho 48 h:
      -- este rango deja usar el índice, y el de abajo decide
      and tu.inicio >= p_desde::timestamp at time zone z.zona
      and tu.inicio < (p_hasta + 3)::timestamp at time zone z.zona
      and coalesce(o.inicio, tu.inicio) >= p_desde::timestamp at time zone z.zona
      and coalesce(o.inicio, tu.inicio) < (p_hasta + 1)::timestamp at time zone z.zona
  )
  select t.puesto, t.tipo, t.fecha,
         array_agg(t.id order by t.created_at, t.id),
         coalesce(array_agg(t.persona_id order by t.created_at, t.id) filter (where t.persona_id is not null), '{}'),
         coalesce(array_agg(t.persona_id order by t.created_at, t.id) filter (where t.ausente), '{}'),
         bool_or(t.persona_id is not null and not t.ausente),
         bool_or(t.persona_id is not null),
         bool_or(t.exceso_motivo is not null),
         min(t.created_at)
  from t
  group by t.puesto, t.tipo, t.fecha
$$;

-- Cobertura día por día y tipo de turno, sin mirar quién pregunta: lo previsto
-- (con los reemplazos de ese día), lo que hay y quiénes. p_sin deja fuera unos
-- puestos, para ver cómo estaba el día antes de un cambio.
create or replace function public._cobertura_rango(
  p_nodo uuid, p_estamento uuid, p_desde date, p_hasta date, p_estados text[], p_sin uuid[] default '{}')
returns table (
  fecha date, clase text, festivo text, festivo_sin_revisar boolean,
  tipo_turno_id uuid, inicio_local time, minutos integer,
  requeridas_base integer, tope_base integer, requeridas integer, tope integer,
  en_lugar_de uuid, cubierto_por uuid, reemplazos integer,
  ocupados integer, cubiertas integer, por_cambiar integer, sin_cubrir integer, justificados integer)
language sql stable security definer
set search_path = public, extensions, pg_temp
set jit = off
as $$
  with dias as materialized (
    select g::date as fecha, fe.nombre as festivo, fe.estado as festivo_estado,
           case when fe.nombre is not null then 'festivo'
                when extract(isodow from g) in (6, 7) then 'fin_de_semana'
                else 'laborable' end as clase
    from generate_series(p_desde::timestamp, p_hasta::timestamp, interval '1 day') g
    left join lateral public._festivo_de(p_nodo, g::date) fe on true
  ),
  tipos as (
    select tt.id, tt.inicio_local, tt.minutos
    from public.tipos_turno tt
    join public.nodos tn on tn.id = tt.nodo_id
    join public.nodos n on n.id = p_nodo
    where n.ruta <@ tn.ruta and tt.activo
      and (tt.estamento_id is null or tt.estamento_id = p_estamento)
  ),
  previsto as materialized (
    select d.fecha, d.clase, d.festivo, d.festivo_estado, ti.id as tipo, ti.inicio_local, ti.minutos,
           c.requeridas, c.tope, c.reemplaza
    from dias d
    cross join tipos ti
    left join lateral public._cobertura_clase(p_nodo, p_estamento, ti.id, d.fecha, d.clase) c on true
  ),
  p as materialized (
    select pu.* from public._puestos(p_nodo, p_estamento, p_desde, p_hasta, p_estados) pu
    where not (pu.puesto = any (coalesce(p_sin, '{}')))
  ),
  base as materialized (
    select pr.fecha, pr.clase, pr.festivo, pr.festivo_estado, pr.tipo, pr.inicio_local, pr.minutos,
           pr.requeridas, pr.tope, pr.reemplaza,
           (count(p.puesto) filter (where p.ocupado))::integer as ocupados,
           (count(p.puesto) filter (where p.cubierto))::integer as cubiertas,
           (count(p.puesto) filter (where p.ocupado and not p.cubierto))::integer as por_cambiar,
           (count(p.puesto) filter (where not p.ocupado))::integer as sin_cubrir,
           (count(p.puesto) filter (where p.ocupado and p.justificado))::integer as justificados
    from previsto pr
    left join p on p.fecha = pr.fecha and p.tipo_turno_id = pr.tipo
    group by pr.fecha, pr.clase, pr.festivo, pr.festivo_estado, pr.tipo, pr.inicio_local, pr.minutos,
             pr.requeridas, pr.tope, pr.reemplaza
  ),
  -- las personas de un tipo por encima de lo requerido ocupan el lugar de las
  -- del tipo que reemplaza, hasta lo que ese requiere
  sust as (
    select a.fecha, a.tipo as tipo_a, b.tipo as tipo_b,
           least(greatest(a.ocupados - a.requeridas, 0), b.requeridas) as n
    from base a
    join base b on b.fecha = a.fecha and b.tipo = a.reemplaza
    where a.requeridas is not null and b.requeridas is not null
  ),
  sa as (
    select s.fecha, s.tipo_a as tipo, sum(s.n)::integer as n, min(s.tipo_b::text)::uuid as otro
    from sust s where s.n > 0 group by s.fecha, s.tipo_a
  ),
  sb as (
    select s.fecha, s.tipo_b as tipo, sum(s.n)::integer as n, min(s.tipo_a::text)::uuid as otro
    from sust s where s.n > 0 group by s.fecha, s.tipo_b
  )
  select b.fecha, b.clase, b.festivo, b.festivo_estado = 'propuesto',
         b.tipo, b.inicio_local, b.minutos,
         b.requeridas, b.tope,
         case when b.requeridas is null then null else greatest(b.requeridas - coalesce(sb.n, 0), 0) end,
         case when b.tope is null then null else greatest(b.tope - coalesce(sb.n, 0), 0) + coalesce(sa.n, 0) end,
         sa.otro, sb.otro, coalesce(sa.n, 0) + coalesce(sb.n, 0),
         b.ocupados, b.cubiertas, b.por_cambiar, b.sin_cubrir, b.justificados
  from base b
  left join sa on sa.fecha = b.fecha and sa.tipo = b.tipo
  left join sb on sb.fecha = b.fecha and sb.tipo = b.tipo
$$;

-- Cobertura de una unidad y estamento, día por día y tipo de turno: lo previsto
-- (requeridas y tope, ya con los reemplazos del día) y lo que hay. en_lugar_de
-- dice qué turno cubren las personas de más de este; cubierto_por, qué turno
-- cubre a este. El equipo ve lo publicado; quien tiene cargo, también los borradores.
create or replace function public.cobertura(p_nodo uuid, p_estamento uuid, p_desde date, p_hasta date)
returns table (
  fecha date, clase text, festivo text, festivo_sin_revisar boolean,
  tipo_turno_id uuid, requeridas integer, tope integer,
  cubiertas integer, por_cambiar integer, sin_cubrir integer,
  falta integer, de_mas integer, de_mas_sin_motivo integer,
  en_lugar_de uuid, cubierto_por uuid, reemplazos integer)
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
set jit = off
as $$
#variable_conflict use_column
declare
  v_estados text[];
begin
  if public.puede('ver', p_nodo, p_estamento) then
    v_estados := array['borrador', 'publicado', 'realizado'];
  elsif public.es_integrante(p_nodo) then
    v_estados := array['publicado', 'realizado'];
  else
    raise exception 'No puedes ver este nodo.';
  end if;
  if p_hasta < p_desde or p_hasta - p_desde > 92 then
    raise exception 'El rango de fechas no es válido (máximo 93 días).';
  end if;
  return query
  select r.fecha, r.clase, r.festivo, r.festivo_sin_revisar,
         r.tipo_turno_id, r.requeridas, r.tope,
         r.cubiertas, r.por_cambiar, r.sin_cubrir,
         greatest(coalesce(r.requeridas, 0) - r.cubiertas, 0),
         case when r.tope is null then 0 else greatest(r.ocupados - r.tope, 0) end,
         case when r.tope is null then 0 else greatest(r.ocupados - r.tope - r.justificados, 0) end,
         r.en_lugar_de, r.cubierto_por, r.reemplazos
  from public._cobertura_rango(p_nodo, p_estamento, p_desde, p_hasta, v_estados) r
  order by r.fecha, r.inicio_local, r.minutos;
end
$$;
