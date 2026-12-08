-- Secuencias que no hacen el fin de semana y quien necesita compañía en la guardia.
--
-- 1. ciclos.fin_de_semana: si es false, lo que a la secuencia le toca en sábado o
--    domingo queda vacante y la secuencia sigue (la diagonal del D12 de Miramar,
--    cada 6 días sin sábados ni domingos). materializar_ciclos lo respeta.
-- 2. Regla «Necesita compañía en el turno» (acompanado), de una persona y un tipo
--    de turno: al validar y publicar, si esa persona tiene el turno sin nadie más
--    del mismo tipo a la vez, se incumple. En la cobertura, ese día el turno pide
--    dos y la segunda ocupa el lugar del turno al que reemplaza (en Miramar, el
--    D12 entre semana y el M6 el fin de semana), aunque todavía no esté.

alter table public.ciclos add column fin_de_semana boolean not null default true;
comment on column public.ciclos.fin_de_semana is
  'Si la secuencia se hace el fin de semana. Si no, lo que le toca en sábado o domingo queda vacante y la secuencia sigue: la diagonal del D12 de Miramar, cada 6 días sin sábados ni domingos.';

insert into public.reglas_catalogo (clave, nombre, ayuda, formato) values
  ('acompanado', 'Necesita compañía en el turno',
   'La persona no hace ese tipo de turno sin nadie más. El día que lo tiene, el turno pide dos personas y la segunda ocupa el lugar del turno al que reemplaza (en Miramar, el D12 entre semana y el M6 el fin de semana).',
   '{"tipo_turno_id": "tipo de turno"}')
on conflict (clave) do nothing;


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
  elsif new.clave = 'acompanado' then
    if new.persona_id is null then
      raise exception 'Esta regla es de una persona: elige a quién.';
    end if;
    if not exists (
      select 1 from public.tipos_turno tt
      where tt.entidad_id = new.entidad_id and tt.id::text = new.valores ->> 'tipo_turno_id') then
      raise exception 'Esta regla necesita el tipo de turno.';
    end if;
  end if;
  return new;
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

  -- Quien necesita compañía en un tipo de turno y lo tiene sin nadie más del
  -- mismo tipo que coincida en el tiempo.
  return query
  select r.id, r.clave, r.dureza, r.compensable, tu.persona_id, tu.id, null::integer,
         format('%s necesita compañía en la %s: en su %s no hay nadie más.',
           public._nombre(tu.persona_id), tt.sigla, public._describir_turno(tu.id))
  from public.turnos tu
  join public.tipos_turno tt on tt.id = tu.tipo_turno_id
  join public.nodos tn on tn.id = tu.nodo_id
  join public.reglas r on r.entidad_id = tu.entidad_id and r.activa and r.clave = 'acompanado'
    and r.persona_id = tu.persona_id and r.valores ->> 'tipo_turno_id' = tu.tipo_turno_id::text
  join public.nodos rn on rn.id = r.nodo_id
  where tu.id = any (p_cambiados) and tu.estado in ('borrador', 'publicado', 'realizado')
    and tn.ruta <@ rn.ruta
    and (r.estamento_id is null or r.estamento_id = tu.estamento_id)
    and (r.vigente_desde is null or (tu.inicio at time zone tn.zona_horaria)::date >= r.vigente_desde)
    and (r.vigente_hasta is null or (tu.inicio at time zone tn.zona_horaria)::date <= r.vigente_hasta)
    and not exists (
      select 1 from public.turnos o
      where o.nodo_id = tu.nodo_id and o.estamento_id = tu.estamento_id and o.tipo_turno_id = tu.tipo_turno_id
        and o.estado in ('borrador', 'publicado', 'realizado')
        and o.persona_id is not null and o.persona_id <> tu.persona_id
        and o.inicio < tu.fin and o.fin > tu.inicio)
    and not exists (
      select 1 from public.incumplimientos i
      where i.regla_id = r.id and i.turno_id = tu.id and i.persona_id = tu.persona_id);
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
      where a.persona_id = d.persona_id and a.estado = 'aprobada'
        and a.inicio < ((d.fecha + tt.inicio_local + make_interval(mins => tt.minutos)) at time zone d.zona)
        and a.fin > ((d.fecha + tt.inicio_local) at time zone d.zona))
  ),
  cobertura as (
    select c.fecha, c.tipo_turno_id, max(c.requeridas) as requeridas
    from public._cobertura_rango(p_nodo, p_estamento, p_desde, p_hasta, array['borrador', 'publicado', 'realizado']) c
    group by c.fecha, c.tipo_turno_id
  ),
  ya as (
    -- Puestos que ya hay cada día por tipo: un turno por tramos cuenta una vez.
    select (x.inicio at time zone n.zona_horaria)::date as fecha, x.tipo_turno_id, count(*) as n
    from public.turnos x
    join public.nodos n on n.id = x.nodo_id
    where x.nodo_id = p_nodo and x.estamento_id = p_estamento
      and x.turno_origen_id is null
      and x.estado in ('borrador', 'publicado', 'realizado', 'fraccionado')
      and x.inicio >= (p_desde::timestamp at time zone n.zona_horaria) - interval '1 day'
      and x.inicio < ((p_hasta + 1)::timestamp at time zone n.zona_horaria) + interval '1 day'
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
  -- quien necesita compañía en un tipo de turno hace que ese día la segunda
  -- persona no sea opcional: el turno pide al menos dos
  comp as (
    select b.fecha, b.tipo, greatest(2 - b.requeridas, 0) as extra
    from base b
    join public.nodos n on n.id = p_nodo
    where b.requeridas is not null and exists (
      select 1
      from p
      join public.reglas r on r.clave = 'acompanado' and r.activa and r.persona_id = any (p.personas)
        and r.valores ->> 'tipo_turno_id' = p.tipo_turno_id::text
        and (r.estamento_id is null or r.estamento_id = p_estamento)
        and (r.vigente_desde is null or r.vigente_desde <= p.fecha)
        and (r.vigente_hasta is null or r.vigente_hasta >= p.fecha)
      join public.nodos rn on rn.id = r.nodo_id
      where p.fecha = b.fecha and p.tipo_turno_id = b.tipo and n.ruta <@ rn.ruta)
  ),
  -- las personas de un tipo por encima de lo requerido ocupan el lugar de las
  -- del tipo que reemplaza, hasta lo que ese requiere; la que pide quien necesita
  -- compañía lo ocupa aunque todavía no esté
  sust as (
    select a.fecha, a.tipo as tipo_a, b.tipo as tipo_b,
           least(greatest(a.ocupados - a.requeridas, coalesce(cp.extra, 0), 0), b.requeridas) as n
    from base a
    join base b on b.fecha = a.fecha and b.tipo = a.reemplaza
    left join comp cp on cp.fecha = a.fecha and cp.tipo = a.tipo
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
         case when b.requeridas is null then null
              else greatest(b.requeridas - coalesce(sb.n, 0), 0) + coalesce(cp.extra, 0) end,
         case when b.tope is null then null
              else greatest(b.tope - coalesce(sb.n, 0), 0) + greatest(coalesce(sa.n, 0), coalesce(cp.extra, 0)) end,
         sa.otro, sb.otro, coalesce(sa.n, 0) + coalesce(sb.n, 0),
         b.ocupados, b.cubiertas, b.por_cambiar, b.sin_cubrir, b.justificados
  from base b
  left join sa on sa.fecha = b.fecha and sa.tipo = b.tipo
  left join sb on sb.fecha = b.fecha and sb.tipo = b.tipo
  left join comp cp on cp.fecha = b.fecha and cp.tipo = b.tipo
$$;
