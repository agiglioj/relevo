-- Revisión del hospital público (10 de diciembre de 2026): la propuesta del mes respeta los
-- días de contrato de quien entra o sale a mitad de mes y ocupa los puestos sin nadie que siguen
-- en borrador (los publicados o en oferta siguen como están); lo que pone el jefe en un puesto
-- que dejó el generador ya no se va al volver a sugerir; el generador recibe solo lo que usa; la
-- bolsa de la reducción no gasta un día que ya era descanso tras una guardia; la cuenta del mes
-- no suma turnos de otra unidad; y el descanso tras un turno se revisa con la regla de la unidad
-- de ese turno, aunque el siguiente sea en otra.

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
    select tu.id, tu.persona_id, tu.inicio, tu.fin, tu.tipo_turno_id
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
           array_agg(g.id order by g.inicio) as ids,
           array_agg(g.tipo_turno_id order by g.inicio) as tipos
    from grupos g
    group by g.persona_id, g.bloque
  ),
  seguidos as (
    select b.*,
      lag(b.b_fin) over w as fin_previo,
      lag(b.ids) over w as ids_previos,
      lag(b.tipos) over w as tipos_previos
    from bloques b
    window w as (partition by b.persona_id order by b.b_inicio)
  ),
  hechos as (
    select s.persona_id, s.ids[1] as turno_id, s.ids || s.ids_previos as implicados,
           'descanso_entre_turnos'::text as clave,
           round(extract(epoch from (s.b_inicio - s.fin_previo)) / 60)::integer as medida,
           null::uuid[] as tipos_previos, null::uuid as previo_id
    from seguidos s
    where s.fin_previo is not null
    union all
    select s.persona_id, s.ids[cardinality(s.ids)], s.ids,
           'trabajo_continuo'::text,
           round(extract(epoch from (s.b_fin - s.b_inicio)) / 60)::integer,
           null::uuid[], null::uuid
    from seguidos s
    union all
    -- el descanso tras un tipo de turno se mide desde el fin de ese turno hasta el
    -- siguiente de la persona, aunque vaya pegado (entonces el descanso es cero)
    select a.persona_id, n.id, array[n.id, a.id], 'descanso_tras_turno'::text,
           round(extract(epoch from (n.inicio - a.fin)) / 60)::integer,
           array[a.tipo_turno_id], a.id
    from t a
    join lateral (
      select t2.id, t2.inicio from t t2
      where t2.persona_id = a.persona_id and t2.inicio >= a.fin and t2.id <> a.id
      order by t2.inicio limit 1) n on true
  ),
  -- la regla se busca donde está el turno que la pide: el descanso tras un turno, en la unidad
  -- de ese turno (aunque el siguiente sea en otra); lo demás, en la del turno que se mide
  aplicables as (
    select h.persona_id, h.turno_id, h.implicados, h.clave, h.medida, h.previo_id,
           r.id as r_id, r.dureza as r_dureza, r.compensable as r_compensable,
           (r.valores ->> 'minutos')::integer as limite
    from hechos h
    join public.turnos tu on tu.id = coalesce(h.previo_id, h.turno_id)
    join public.nodos tn on tn.id = tu.nodo_id
    join public.reglas r on r.entidad_id = tu.entidad_id and r.activa and r.clave = h.clave
    join public.nodos rn on rn.id = r.nodo_id
    where tn.ruta <@ rn.ruta
      and (r.estamento_id is null or r.estamento_id = tu.estamento_id)
      and (r.persona_id is null or r.persona_id = tu.persona_id)
      and (r.vigente_desde is null or (tu.inicio at time zone tn.zona_horaria)::date >= r.vigente_desde)
      and (r.vigente_hasta is null or (tu.inicio at time zone tn.zona_horaria)::date <= r.vigente_hasta)
      and h.implicados && p_cambiados
      and (h.clave <> 'descanso_tras_turno' or (r.valores ->> 'tipo_turno_id')::uuid = any (h.tipos_previos))
  )
  select a.r_id, a.clave, a.r_dureza, a.r_compensable, a.persona_id, a.turno_id,
    case when a.clave in ('descanso_entre_turnos', 'descanso_tras_turno') then a.limite - a.medida end,
    case a.clave
      when 'descanso_entre_turnos' then
        format('%s: descanso de %s antes de su %s; el mínimo es %s.',
          public._nombre(a.persona_id), public._horas(a.medida), public._describir_turno(a.turno_id), public._horas(a.limite))
      when 'descanso_tras_turno' then
        format('%s: descanso de %s entre su %s y su %s; el mínimo después de ese turno es %s.',
          public._nombre(a.persona_id), public._horas(a.medida), public._describir_turno(a.previo_id),
          public._describir_turno(a.turno_id), public._horas(a.limite))
      else
        format('%s: %s seguidas de trabajo hasta su %s; el máximo es %s.',
          public._nombre(a.persona_id), public._horas(a.medida), public._describir_turno(a.turno_id), public._horas(a.limite))
    end
  from aplicables a
  where ((a.clave in ('descanso_entre_turnos', 'descanso_tras_turno') and a.medida < a.limite)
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

  -- Quien pasa del máximo de un tipo de turno en el mes (por ejemplo, tres módulos de tarde). Un
  -- incumplimiento por persona y mes en cada cambio, en el último de sus turnos cambiados: al
  -- publicar un mes con cuatro módulos de alguien no salen cuatro.
  return query
  select distinct on (r.id, tu.persona_id, date_trunc('month', tu.inicio at time zone tn.zona_horaria))
         r.id, r.clave, r.dureza, r.compensable, tu.persona_id, tu.id, null::integer,
         format('%s: %s %s en %s; el máximo es %s.', public._nombre(tu.persona_id), x.n, tt.sigla,
           public._nombre_mes(extract(year from tu.inicio at time zone tn.zona_horaria)::integer,
                              extract(month from tu.inicio at time zone tn.zona_horaria)::integer),
           r.valores ->> 'veces')
  from public.turnos tu
  join public.tipos_turno tt on tt.id = tu.tipo_turno_id
  join public.nodos tn on tn.id = tu.nodo_id
  join public.reglas r on r.entidad_id = tu.entidad_id and r.activa and r.clave = 'maximo_al_mes'
    and r.valores ->> 'tipo_turno_id' = tu.tipo_turno_id::text
  join public.nodos rn on rn.id = r.nodo_id
  cross join lateral (
    select count(*)::integer as n
    from public.turnos o
    where o.persona_id = tu.persona_id and o.tipo_turno_id = tu.tipo_turno_id
      and o.estado in ('borrador', 'publicado', 'realizado')
      and date_trunc('month', o.inicio at time zone tn.zona_horaria) = date_trunc('month', tu.inicio at time zone tn.zona_horaria)) x
  where tu.id = any (p_cambiados) and tu.estado in ('borrador', 'publicado', 'realizado') and tu.persona_id is not null
    and tn.ruta <@ rn.ruta
    and (r.estamento_id is null or r.estamento_id = tu.estamento_id)
    and (r.persona_id is null or r.persona_id = tu.persona_id)
    and (r.vigente_desde is null or (tu.inicio at time zone tn.zona_horaria)::date >= r.vigente_desde)
    and (r.vigente_hasta is null or (tu.inicio at time zone tn.zona_horaria)::date <= r.vigente_hasta)
    and x.n > (r.valores ->> 'veces')::integer
    and not exists (
      select 1 from public.incumplimientos i
      where i.regla_id = r.id and i.turno_id = tu.id and i.persona_id = tu.persona_id)
  order by r.id, tu.persona_id, date_trunc('month', tu.inicio at time zone tn.zona_horaria), tu.inicio desc;
end
$$;

-- Lo que necesita el generador para proponer un mes: los días, los tipos de turno (cuáles son
-- guardia y cuál es la jornada ordinaria), los puestos que pide la cobertura cada día con su
-- hora de inicio y de fin, el equipo con lo que cada uno pidió para el mes y los días de su
-- contrato en la unidad, las ausencias aprobadas (el generador no pone a nadie en ellas, aunque
-- un curso solo avise y el jefe pueda hacerlo a mano), los turnos que ya hay (para el generador
-- son fijos; la propuesta anterior del generador no cuenta, y un puesto sin nadie que sigue en
-- borrador lo puede ocupar la propuesta), las reglas de descanso y el reparto de guardias del
-- año hasta el mes anterior. Mira tres días antes y después del mes, por los descansos que
-- cruzan de un mes a otro.
create or replace function public.datos_sugerencia(p_nodo uuid, p_estamento uuid, p_ejercicio integer, p_periodo integer)
returns jsonb
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_n public.nodos;
  v_ini date := make_date(p_ejercicio, p_periodo, 1);
  v_fin date := (make_date(p_ejercicio, p_periodo, 1) + interval '1 month - 1 day')::date;
  v_desde timestamptz;
  v_hasta timestamptz;
  v_equipo uuid[];
begin
  if not public.puede('gestionar', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para gestionar este cuadrante.';
  end if;
  select * into v_n from public.nodos where id = p_nodo;
  v_desde := (v_ini - 3)::timestamp at time zone v_n.zona_horaria;
  v_hasta := (v_fin + 4)::timestamp at time zone v_n.zona_horaria;
  select coalesce(array_agg(distinct k.persona_id), '{}') into v_equipo
  from public.contratos k
  join public.personas p on p.id = k.persona_id and p.activo
  where k.nodo_id = p_nodo and k.estamento_id = p_estamento
    and k.vigente_desde <= v_fin and (k.vigente_hasta is null or k.vigente_hasta >= v_ini);
  return jsonb_build_object(
    'zona', v_n.zona_horaria,
    'tipos', (
      select coalesce(jsonb_agg(jsonb_build_object('id', tt.id, 'guardia', tt.guardia, 'ordinario', tt.ordinario)
             order by tt.inicio_local, tt.sigla), '[]')
      from public.tipos_turno tt
      join public.nodos tn on tn.id = tt.nodo_id
      where v_n.ruta <@ tn.ruta and tt.activo and (tt.estamento_id is null or tt.estamento_id = p_estamento)),
    'dias', (
      select jsonb_agg(jsonb_build_object(
               'fecha', g::date, 'clase', public._clase_dia(p_nodo, g::date), 'dia_semana', extract(isodow from g)::integer)
             order by g)
      from generate_series(v_ini::timestamp, v_fin::timestamp, interval '1 day') g),
    'puestos', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'fecha', g::date, 'tipo_turno_id', tt.id,
               'inicio', (g::date + tt.inicio_local) at time zone v_n.zona_horaria,
               'fin', (g::date + tt.inicio_local + make_interval(mins => tt.minutos)) at time zone v_n.zona_horaria,
               'requeridas', c.requeridas, 'tope', c.tope)
             order by g, tt.inicio_local, tt.sigla), '[]')
      from generate_series(v_ini::timestamp, v_fin::timestamp, interval '1 day') g
      cross join public.tipos_turno tt
      join public.nodos tn on tn.id = tt.nodo_id
      cross join lateral public._cobertura_clase(p_nodo, p_estamento, tt.id, g::date, public._clase_dia(p_nodo, g::date)) c
      where v_n.ruta <@ tn.ruta and tt.activo and (tt.estamento_id is null or tt.estamento_id = p_estamento)
        and c.requeridas is not null),
    'personas', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', p.id, 'nombre', public._nombre(p.id),
               'guardias_min', pe.guardias_min, 'guardias_max', pe.guardias_max,
               'contratos', (
                 select jsonb_agg(jsonb_build_object('desde', k.vigente_desde, 'hasta', k.vigente_hasta) order by k.vigente_desde)
                 from public.contratos k
                 where k.persona_id = p.id and k.nodo_id = p_nodo and k.estamento_id = p_estamento
                   and k.vigente_desde <= v_fin and (k.vigente_hasta is null or k.vigente_hasta >= v_ini)))
             order by p.apellidos, p.nombre), '[]')
      from public.personas p
      left join public.peticiones pe on pe.persona_id = p.id and pe.nodo_id = p_nodo and pe.estamento_id = p_estamento
        and pe.ejercicio = p_ejercicio and pe.periodo = p_periodo
      where p.id = any (v_equipo)),
    'ausencias', (
      select coalesce(jsonb_agg(jsonb_build_object('persona_id', a.persona_id, 'inicio', a.inicio, 'fin', a.fin) order by a.inicio), '[]')
      from public.ausencias a
      where a.persona_id = any (v_equipo) and a.estado = 'aprobada'
        and a.inicio < v_hasta and a.fin > v_desde),
    'turnos', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'persona_id', t.persona_id, 'tipo_turno_id', t.tipo_turno_id, 'inicio', t.inicio, 'fin', t.fin,
               'de_la_unidad', t.nodo_id = p_nodo and t.estamento_id = p_estamento,
               -- un puesto sin nadie, en borrador, entero y sin oferta: la propuesta lo ocupa
               'rellenable', t.persona_id is null and t.estado = 'borrador' and t.turno_origen_id is null
                 and not exists (select 1 from public.ofertas o where o.turno_id = t.id and o.estado = 'abierta'))
             order by t.inicio), '[]')
      from public.turnos t
      where t.estado in ('borrador', 'publicado', 'realizado')
        and t.inicio < v_hasta and t.fin > v_desde
        and (t.persona_id = any (v_equipo) or (t.nodo_id = p_nodo and t.estamento_id = p_estamento))
        and not (t.nodo_id = p_nodo and t.estamento_id = p_estamento and t.estado = 'borrador' and t.origen = 'generador'
                 and (t.inicio at time zone v_n.zona_horaria)::date between v_ini and v_fin)),
    'reglas', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'clave', r.clave, 'persona_id', r.persona_id, 'tipo_turno_id', r.valores ->> 'tipo_turno_id',
               'minutos', (r.valores ->> 'minutos')::integer)), '[]')
      from public.reglas r
      join public.nodos rn on rn.id = r.nodo_id
      where r.activa and v_n.ruta <@ rn.ruta and (r.estamento_id is null or r.estamento_id = p_estamento)
        and r.clave in ('descanso_entre_turnos', 'descanso_tras_turno')
        and (r.vigente_desde is null or r.vigente_desde <= v_fin)
        and (r.vigente_hasta is null or r.vigente_hasta >= v_ini)),
    'reparto', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]')
      from public.reparto_guardias(p_nodo, p_estamento, make_date(p_ejercicio, 1, 1), v_ini - 1) x));
end
$$;

-- Guarda la propuesta del generador para un mes, en borrador: quita la anterior (los
-- borradores del generador de ese mes, también los sin cubrir), pone los turnos que trae
-- [{"persona_id": "...", "tipo_turno_id": "...", "fecha": "2027-02-01"}, ...] y deja un
-- turno sin cubrir por cada puesto que la cobertura pide y nadie ocupa. Un puesto sin nadie
-- que sigue en borrador (entero y sin oferta) lo ocupa la propuesta, que lo hace suyo; uno
-- publicado o en oferta sigue como está. No toca lo publicado ni lo puesto a mano, y no se
-- guarda sobre un mes validado. Las ausencias que bloquean y los turnos que se cruzan los
-- frena la base, como siempre.
create or replace function public.aplicar_sugerencia(
  p_nodo uuid, p_estamento uuid, p_ejercicio integer, p_periodo integer, p_turnos jsonb)
returns jsonb
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_n public.nodos;
  v_ini date := make_date(p_ejercicio, p_periodo, 1);
  v_fin date := (make_date(p_ejercicio, p_periodo, 1) + interval '1 month - 1 day')::date;
  v_turnos integer;
  v_huecos integer;
begin
  if not public.puede('gestionar', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para gestionar este cuadrante.';
  end if;
  if jsonb_typeof(p_turnos) is distinct from 'array' then
    raise exception 'La propuesta tiene que ser una lista de turnos.';
  end if;
  select * into v_n from public.nodos where id = p_nodo;
  if exists (
    select 1 from public.validaciones v
    join public.nodos vn on vn.id = v.nodo_id
    where v_n.ruta <@ vn.ruta and v.estamento_id = p_estamento
      and v.ejercicio = p_ejercicio and v.periodo = p_periodo) then
    raise exception '% está validado: no se guarda una propuesta encima.',
      public._mayuscula(public._nombre_mes(p_ejercicio, p_periodo));
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_turnos) f
    where (f ->> 'fecha')::date not between v_ini and v_fin
       or not exists (
         select 1 from public.tipos_turno tt
         join public.nodos tn on tn.id = tt.nodo_id
         where tt.id = (f ->> 'tipo_turno_id')::uuid and v_n.ruta <@ tn.ruta and tt.activo
           and (tt.estamento_id is null or tt.estamento_id = p_estamento))
       or not exists (
         select 1 from public.contratos k
         where k.persona_id = (f ->> 'persona_id')::uuid and k.nodo_id = p_nodo and k.estamento_id = p_estamento
           and k.vigente_desde <= (f ->> 'fecha')::date
           and (k.vigente_hasta is null or k.vigente_hasta >= (f ->> 'fecha')::date))) then
    raise exception 'La propuesta trae un turno fuera del mes, de otra unidad o de alguien sin contrato en ella.';
  end if;
  delete from public.turnos t
  where t.nodo_id = p_nodo and t.estamento_id = p_estamento
    and t.estado = 'borrador' and t.origen = 'generador' and t.turno_origen_id is null
    and not exists (select 1 from public.turnos x where x.turno_origen_id = t.id)
    and (t.inicio at time zone v_n.zona_horaria)::date between v_ini and v_fin;
  -- Cada turno propuesto ocupa, si lo hay, un puesto sin nadie de su tipo y su hora que siga en
  -- borrador; los demás entran nuevos.
  with propuesta as (
    select (f ->> 'persona_id')::uuid as persona_id, tt.id as tipo_turno_id,
           ((f ->> 'fecha')::date + tt.inicio_local) at time zone v_n.zona_horaria as inicio,
           ((f ->> 'fecha')::date + tt.inicio_local + make_interval(mins => tt.minutos)) at time zone v_n.zona_horaria as fin
    from jsonb_array_elements(p_turnos) f
    join public.tipos_turno tt on tt.id = (f ->> 'tipo_turno_id')::uuid
  ),
  numerada as (
    select p.*, row_number() over (partition by p.tipo_turno_id, p.inicio order by p.persona_id) as n
    from propuesta p
  ),
  huecos as (
    select t.id, t.tipo_turno_id, t.inicio, row_number() over (partition by t.tipo_turno_id, t.inicio order by t.created_at, t.id) as n
    from public.turnos t
    where t.nodo_id = p_nodo and t.estamento_id = p_estamento
      and t.estado = 'borrador' and t.persona_id is null and t.turno_origen_id is null
      and (t.inicio at time zone v_n.zona_horaria)::date between v_ini and v_fin
      and not exists (select 1 from public.ofertas o where o.turno_id = t.id and o.estado = 'abierta')
  ),
  ocupados as (
    update public.turnos t set persona_id = p.persona_id, origen = 'generador'
    from huecos h
    join numerada p on p.tipo_turno_id = h.tipo_turno_id and p.inicio = h.inicio and p.n = h.n
    where t.id = h.id
    returning t.id
  ),
  nuevos as (
    insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado, origen)
    select v_n.entidad_id, p_nodo, p_estamento, p.tipo_turno_id, p.persona_id, p.inicio, p.fin, 'borrador', 'generador'
    from numerada p
    where not exists (select 1 from huecos h where h.tipo_turno_id = p.tipo_turno_id and h.inicio = p.inicio and h.n = p.n)
    returning id
  )
  select (select count(*) from ocupados) + (select count(*) from nuevos) into v_turnos;
  insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado, origen)
  select v_n.entidad_id, p_nodo, p_estamento, c.tipo_turno_id, null,
         (c.fecha + c.inicio_local) at time zone v_n.zona_horaria,
         (c.fecha + c.inicio_local + make_interval(mins => c.minutos)) at time zone v_n.zona_horaria,
         'borrador', 'generador'
  from public._cobertura_rango(p_nodo, p_estamento, v_ini, v_fin, array['borrador', 'publicado', 'realizado']) c
  cross join lateral generate_series(1, c.requeridas - c.ocupados - c.sin_cubrir) g
  where c.requeridas > c.ocupados + c.sin_cubrir;
  get diagnostics v_huecos = row_count;
  return jsonb_build_object('turnos', v_turnos, 'sin_cubrir', v_huecos);
end
$$;

-- El jefe pone a una persona en un turno del cuadrante (borrador). Si ese día ya
-- hay un puesto de ese tipo sin cubrir, lo ocupa; si no, crea el turno. Si con
-- ella el turno pasa de lo previsto, avisa (RG003) y no hace nada; con forzar y
-- motivo, la añade y el motivo queda en el turno. Lo que pone el jefe es suyo: un
-- puesto que dejó sin cubrir el generador deja de ser de la propuesta y no se va
-- al volver a sugerirla.
create or replace function public.asignar_turno(
  p_nodo uuid, p_estamento uuid, p_tipo_turno uuid, p_fecha date, p_persona uuid,
  p_forzar boolean default false, p_motivo text default null)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_entidad uuid;
  v_zona text;
  v_tt public.tipos_turno;
  v_id uuid;
begin
  if not public.puede('gestionar', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para gestionar este cuadrante.';
  end if;
  if p_persona is null or not public._es_integrante_de(p_persona, p_nodo, p_estamento) then
    raise exception 'Esa persona no pertenece a la unidad y estamento del turno.';
  end if;
  select n.entidad_id, n.zona_horaria into v_entidad, v_zona from public.nodos n where n.id = p_nodo;
  select * into v_tt from public.tipos_turno where id = p_tipo_turno;
  if not found then
    raise exception 'Ese tipo de turno no existe.';
  end if;
  select t.id into v_id
  from public.turnos t
  where t.nodo_id = p_nodo and t.estamento_id = p_estamento and t.tipo_turno_id = p_tipo_turno
    and t.estado = 'borrador' and t.persona_id is null and t.turno_origen_id is null
    and (t.inicio at time zone v_zona)::date = p_fecha
  order by t.created_at
  limit 1
  for update;
  begin
    if v_id is not null then
      update public.turnos set persona_id = p_persona, origen = case when origen = 'generador' then 'manual' else origen end
      where id = v_id;
    else
      insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado, origen)
      values (v_entidad, p_nodo, p_estamento, p_tipo_turno, p_persona,
              (p_fecha + v_tt.inicio_local) at time zone v_zona,
              (p_fecha + v_tt.inicio_local + make_interval(mins => v_tt.minutos)) at time zone v_zona,
              'borrador', 'manual')
      returning id into v_id;
    end if;
  exception
    when exclusion_violation then
      raise exception '% ya tiene otro turno que se cruza con este.', public._nombre(p_persona);
  end;
  perform public._aplicar_cobertura(array[v_id], p_forzar, p_motivo);
  return v_id;
end
$$;

-- La cuenta de la jornada ordinaria de un mes, persona por persona, en una unidad que la
-- lleva por días laborables (tiene un turno de jornada ordinaria, como la mañana de un
-- hospital público). Cada día laborable de cada persona es una de estas cosas, en este
-- orden: trabajado (tiene su turno ordinario), valorado (cae en el descanso tras una
-- guardia que cuenta como trabajado), reducción (un día de su reducción de jornada),
-- ausencia (otra ausencia aprobada) o sin justificar. Junto a eso, la bolsa de la
-- reducción del mes y de su periodo, las guardias frente a lo que pidió y los demás turnos,
-- que se pagan aparte (los módulos). Cuenta lo previsto: borradores, publicados y hechos.
-- De la bolsa de la reducción se gastan solo los días que quedan como reducción: uno que ya
-- era descanso tras una guardia no la gasta. Las guardias y los demás turnos son los de esta
-- unidad; los de otra no se cuentan aquí.
create or replace function public.cuenta_mes(p_nodo uuid, p_estamento uuid, p_ejercicio integer, p_periodo integer)
returns table (
  persona_id uuid, nombre text,
  laborables integer, minutos_jornada integer,
  trabajados integer, valorados integer, reduccion integer, ausencias integer, sin_justificar integer,
  reduccion_porcentaje numeric, reduccion_bolsa_mes integer,
  reduccion_desde date, reduccion_hasta date, reduccion_bolsa integer, reduccion_usada integer,
  guardias integer, guardias_min integer, guardias_max integer, minutos_guardia integer,
  otros integer, minutos_otros integer)
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
#variable_conflict use_column
declare
  v_zona text;
  v_ruta extensions.ltree;
  v_ini date := make_date(p_ejercicio, p_periodo, 1);
  v_fin date := (make_date(p_ejercicio, p_periodo, 1) + interval '1 month - 1 day')::date;
  v_ord public.tipos_turno;
begin
  if not public.puede('gestionar', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para gestionar este cuadrante.';
  end if;
  select n.zona_horaria, n.ruta into v_zona, v_ruta from public.nodos n where n.id = p_nodo;
  select tt.* into v_ord
  from public.tipos_turno tt
  join public.nodos tn on tn.id = tt.nodo_id
  where v_ruta <@ tn.ruta and tt.activo and tt.ordinario
    and (tt.estamento_id is null or tt.estamento_id = p_estamento)
  order by extensions.nlevel(tn.ruta) desc, tt.estamento_id nulls last
  limit 1;
  if v_ord.id is null then
    raise exception 'Esta unidad no tiene turno de jornada ordinaria: su jornada no se cuenta por días laborables.';
  end if;
  return query
  with equipo as (
    select distinct k.persona_id
    from public.contratos k
    join public.personas p on p.id = k.persona_id and p.activo
    where k.nodo_id = p_nodo and k.estamento_id = p_estamento
      and k.vigente_desde <= v_fin and (k.vigente_hasta is null or k.vigente_hasta >= v_ini)
  ),
  -- la reducción de cada uno que toca el mes (si hay dos, la última)
  rjs as (
    select distinct on (r1.persona_id) r1.persona_id, r1.porcentaje, r1.desde, r1.hasta
    from public.reducciones r1
    where r1.persona_id in (select e.persona_id from equipo e) and r1.desde <= v_fin and r1.hasta >= v_ini
    order by r1.persona_id, r1.desde desc
  ),
  -- los días laborables del mes y, para quien tiene reducción, también los de su periodo hasta
  -- el mes: lo gastado de la bolsa sale de cómo quedó cada uno de esos días
  rango as (
    select least(v_ini, min(r.desde)) as desde from rjs r
  ),
  dias as (
    select g::date as fecha,
           (g::date + v_ord.inicio_local) at time zone v_zona as entra,
           (g::date + v_ord.inicio_local + make_interval(mins => v_ord.minutos)) at time zone v_zona as sale
    from rango, generate_series(rango.desde::timestamp, v_fin::timestamp, interval '1 day') g
    where public._clase_dia(p_nodo, g::date) = 'laborable'
  ),
  vivos as (
    select t.persona_id, t.tipo_turno_id, t.inicio, t.fin, tt.guardia, tt.ordinario, tt.minutos_pase,
           (t.inicio at time zone v_zona)::date as fecha,
           t.nodo_id = p_nodo and t.estamento_id = p_estamento as de_la_unidad
    from public.turnos t
    join public.tipos_turno tt on tt.id = t.tipo_turno_id
    where t.persona_id in (select e.persona_id from equipo e)
      and t.estado in ('borrador', 'publicado', 'realizado')
      and t.fin > ((select r.desde from rango r) - 3)::timestamp at time zone v_zona
      and t.inicio < (v_fin + 1)::timestamp at time zone v_zona
  ),
  descansos as (
    select v.persona_id, v.fin as desde,
           v.fin + make_interval(mins => max((r.valores ->> 'minutos')::integer)) as hasta
    from vivos v
    join public.reglas r on r.clave = 'descanso_tras_turno' and r.activa
      and r.valores ->> 'tipo_turno_id' = v.tipo_turno_id::text
      and coalesce((r.valores ->> 'valorado')::boolean, false)
      and (r.persona_id is null or r.persona_id = v.persona_id)
      and (r.estamento_id is null or r.estamento_id = p_estamento)
      and (r.vigente_desde is null or r.vigente_desde <= v.fecha)
      and (r.vigente_hasta is null or r.vigente_hasta >= v.fecha)
    join public.nodos rn on rn.id = r.nodo_id and v_ruta <@ rn.ruta
    group by v.persona_id, v.fin
  ),
  estados as (
    select e.persona_id, d.fecha,
      case
        when exists (select 1 from vivos v where v.persona_id = e.persona_id and v.ordinario
                     and v.inicio < d.sale and v.fin > d.entra) then 'trabajado'
        when exists (select 1 from descansos x where x.persona_id = e.persona_id
                     and d.entra >= x.desde and d.entra < x.hasta) then 'valorado'
        when exists (select 1 from public.ausencias a where a.persona_id = e.persona_id and a.estado = 'aprobada'
                     and a.tipo = 'reduccion' and a.inicio < d.sale and a.fin > d.entra) then 'reduccion'
        when exists (select 1 from public.ausencias a where a.persona_id = e.persona_id and a.estado = 'aprobada'
                     and a.inicio < d.sale and a.fin > d.entra) then 'ausencia'
        else 'sin_justificar'
      end as que
    from equipo e
    cross join dias d
    left join rjs r on r.persona_id = e.persona_id
    where d.fecha >= v_ini or d.fecha >= r.desde
  ),
  cuenta as (
    select s.persona_id,
           (count(*) filter (where s.que = 'trabajado'))::integer as trabajados,
           (count(*) filter (where s.que = 'valorado'))::integer as valorados,
           (count(*) filter (where s.que = 'reduccion'))::integer as reduccion,
           (count(*) filter (where s.que = 'ausencia'))::integer as ausencias,
           (count(*) filter (where s.que = 'sin_justificar'))::integer as sin_justificar
    from estados s
    where s.fecha >= v_ini
    group by s.persona_id
  ),
  rj as (
    select r.persona_id, r.porcentaje, r.desde, r.hasta,
      (select round(sum(r2.porcentaje / 100 * v_ord.minutos))::integer
       from public.reducciones r2
       join dias d on d.fecha between r2.desde and r2.hasta and d.fecha >= v_ini
       where r2.persona_id = r.persona_id) as bolsa_mes,
      (select round(r.porcentaje / 100 * v_ord.minutos * count(*))::integer
       from generate_series(r.desde::timestamp, r.hasta::timestamp, interval '1 day') g
       where public._clase_dia(p_nodo, g::date) = 'laborable') as bolsa,
      ((select count(*) from estados s
        where s.persona_id = r.persona_id and s.que = 'reduccion' and s.fecha between r.desde and least(r.hasta, v_fin))
       * v_ord.minutos)::integer as usada
    from rjs r
  ),
  turnos_mes as (
    select v.persona_id,
           (count(*) filter (where v.guardia))::integer as guardias,
           (sum(round(extract(epoch from (v.fin - v.inicio)) / 60) + v.minutos_pase) filter (where v.guardia))::integer as minutos_guardia,
           (count(*) filter (where not v.guardia and not v.ordinario))::integer as otros,
           (sum(round(extract(epoch from (v.fin - v.inicio)) / 60)) filter (where not v.guardia and not v.ordinario))::integer as minutos_otros
    from vivos v
    where v.fecha between v_ini and v_fin and v.de_la_unidad
    group by v.persona_id
  ),
  laborables as (
    select count(*)::integer as n from dias d where d.fecha >= v_ini
  )
  select e.persona_id, public._nombre(e.persona_id),
         l.n, l.n * v_ord.minutos,
         coalesce(c.trabajados, 0), coalesce(c.valorados, 0), coalesce(c.reduccion, 0),
         coalesce(c.ausencias, 0), coalesce(c.sin_justificar, 0),
         rj.porcentaje, coalesce(rj.bolsa_mes, 0), rj.desde, rj.hasta, rj.bolsa, rj.usada,
         coalesce(tm.guardias, 0), pe.guardias_min, pe.guardias_max, coalesce(tm.minutos_guardia, 0),
         coalesce(tm.otros, 0), coalesce(tm.minutos_otros, 0)
  from equipo e
  cross join laborables l
  left join cuenta c on c.persona_id = e.persona_id
  left join rj on rj.persona_id = e.persona_id
  left join turnos_mes tm on tm.persona_id = e.persona_id
  left join public.peticiones pe on pe.persona_id = e.persona_id and pe.nodo_id = p_nodo
    and pe.estamento_id = p_estamento and pe.ejercicio = p_ejercicio and pe.periodo = p_periodo
  order by 2;
end
$$;
