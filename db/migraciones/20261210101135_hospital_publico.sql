-- Hospital público (10 de diciembre de 2026): la jornada ordinaria de cada día laborable, la
-- mañana sin tope, el descanso que depende de la guardia y que cuenta como trabajado, la
-- reducción de jornada con su bolsa y sus días, lo que pide cada persona para el mes, el
-- reparto del año de viernes, sábados, domingos y festivos, y lo que usa el generador para
-- proponer el mes y guardarlo.

alter table public.tipos_turno
  add column guardia boolean not null default false,
  add column ordinario boolean not null default false;
create unique index tipos_turno_un_ordinario on public.tipos_turno (nodo_id, estamento_id) nulls not distinct
  where ordinario;

alter table public.coberturas
  add column sin_tope boolean not null default false,
  add constraint coberturas_sin_tope_ni_numero check (not sin_tope or tope is null);

alter table public.ausencias drop constraint ausencias_tipo_check,
  add constraint ausencias_tipo_check
    check (tipo in ('vacaciones', 'permiso', 'curso_congreso', 'otro', 'no_disponible', 'reduccion'));

create table public.reducciones (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  persona_id uuid not null,
  porcentaje numeric(5,2) not null check (porcentaje > 0 and porcentaje < 100),
  desde date not null,
  hasta date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reducciones_fechas check (hasta >= desde),
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete no action,
  constraint reducciones_sin_solape exclude using gist (persona_id with =, daterange(desde, hasta, '[]') with &&)
);
create index reducciones_persona_idx on public.reducciones (persona_id, desde);

create table public.peticiones (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  persona_id uuid not null,
  nodo_id uuid not null,
  estamento_id uuid not null,
  ejercicio integer not null check (ejercicio between 2000 and 2100),
  periodo integer not null check (periodo between 1 and 12),
  guardias_min integer not null check (guardias_min >= 0),
  guardias_max integer not null,
  nota text check (char_length(nota) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint peticiones_min_max check (guardias_max >= guardias_min),
  unique (persona_id, nodo_id, estamento_id, ejercicio, periodo),
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete no action,
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action
);
create index peticiones_nodo_idx on public.peticiones (nodo_id, estamento_id, ejercicio, periodo);

-- Ausencias que bloquean: la baja (en Chile, licencia médica), las vacaciones, los
-- permisos y los días de reducción de jornada. Dejan los turnos por cubrir, y mientras
-- duran nadie le pone turnos a esa persona: ni el jefe, ni un colega, ni el generador.
-- Un curso, un congreso u otra ausencia solo avisan: la guardia sigue a nombre de quien
-- la tiene.
create or replace function public._ausencia_bloquea(p_tipo text)
returns boolean
language sql immutable
set search_path = public, extensions, pg_temp
as $$
  select p_tipo in ('no_disponible', 'vacaciones', 'permiso', 'reduccion')
$$;

-- Lo previsto para un tipo de turno un día de una clase dada: personas
-- requeridas, tope y el turno cuyo lugar ocupan las personas de más. Vale la
-- fila de esa clase; un festivo sin fila propia usa la del fin de semana, y
-- después la que vale para cualquier día. Sin ninguna, no hay límite (vacío). Una
-- fila sin tope pide un mínimo y deja el tope vacío: nadie sobra.
create or replace function public._cobertura_clase(p_nodo uuid, p_estamento uuid, p_tipo uuid, p_fecha date, p_clase text)
returns table (requeridas integer, tope integer, reemplaza uuid)
language sql stable security definer rows 1
set search_path = public, extensions, pg_temp
as $$
  select co.requeridas, case when co.sin_tope then null else coalesce(co.tope, co.requeridas) end, co.reemplaza_tipo_id
  from public.coberturas co
  where co.nodo_id = p_nodo and co.estamento_id = p_estamento and co.tipo_turno_id = p_tipo
    and (co.vigente_desde is null or co.vigente_desde <= p_fecha)
    and (co.vigente_hasta is null or co.vigente_hasta >= p_fecha)
    and (co.clase = p_clase or (p_clase = 'festivo' and co.clase = 'fin_de_semana') or co.clase is null)
  order by case when co.clase = p_clase then 0 when co.clase is null then 2 else 1 end
  limit 1
$$;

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
  elsif new.clave in ('descanso_tras_turno', 'maximo_al_mes') then
    if not exists (
      select 1 from public.tipos_turno tt
      where tt.entidad_id = new.entidad_id and tt.id::text = new.valores ->> 'tipo_turno_id') then
      raise exception 'Esta regla necesita el tipo de turno.';
    end if;
    if jsonb_typeof(new.valores -> case new.clave when 'descanso_tras_turno' then 'minutos' else 'veces' end)
         is distinct from 'number' then
      raise exception 'Esta regla necesita "%" como número entero positivo.',
        case new.clave when 'descanso_tras_turno' then 'minutos' else 'veces' end;
    end if;
    if (new.valores ->> case new.clave when 'descanso_tras_turno' then 'minutos' else 'veces' end)::numeric <= 0
       or (new.valores ->> case new.clave when 'descanso_tras_turno' then 'minutos' else 'veces' end)::numeric
         <> trunc((new.valores ->> case new.clave when 'descanso_tras_turno' then 'minutos' else 'veces' end)::numeric) then
      raise exception 'Esta regla necesita "%" como número entero positivo.',
        case new.clave when 'descanso_tras_turno' then 'minutos' else 'veces' end;
    end if;
    if new.valores ? 'valorado' and jsonb_typeof(new.valores -> 'valorado') <> 'boolean' then
      raise exception 'En esta regla, "valorado" es sí o no.';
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
  aplicables as (
    select h.persona_id, h.turno_id, h.implicados, h.clave, h.medida, h.previo_id,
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

-- Lo que necesita el generador para proponer un mes: los días, los tipos de turno, los
-- puestos que pide la cobertura cada día con su hora de inicio y de fin, el equipo con lo
-- que cada uno pidió para el mes, las ausencias aprobadas (el generador no pone a nadie en
-- ellas, aunque un curso solo avise y el jefe pueda hacerlo a mano), los turnos que ya hay (para
-- el generador son fijos; la propuesta anterior del generador no cuenta), las reglas de
-- descanso y de máximos, y el reparto de guardias del año hasta el mes anterior. Mira tres
-- días antes y después del mes, por los descansos que cruzan de un mes a otro.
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
    'ejercicio', p_ejercicio,
    'periodo', p_periodo,
    'desde', v_ini,
    'hasta', v_fin,
    'tipos', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', tt.id, 'sigla', tt.sigla, 'inicio_local', to_char(tt.inicio_local, 'HH24:MI'),
               'minutos', tt.minutos, 'minutos_pase', tt.minutos_pase,
               'guardia', tt.guardia, 'ordinario', tt.ordinario, 'cuenta_en_jornada', tt.cuenta_en_jornada)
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
               'guardias_min', pe.guardias_min, 'guardias_max', pe.guardias_max)
             order by p.apellidos, p.nombre), '[]')
      from public.personas p
      left join public.peticiones pe on pe.persona_id = p.id and pe.nodo_id = p_nodo and pe.estamento_id = p_estamento
        and pe.ejercicio = p_ejercicio and pe.periodo = p_periodo
      where p.id = any (v_equipo)),
    'ausencias', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'persona_id', a.persona_id, 'tipo', a.tipo, 'inicio', a.inicio, 'fin', a.fin,
               'bloquea', public._ausencia_bloquea(a.tipo)) order by a.inicio), '[]')
      from public.ausencias a
      where a.persona_id = any (v_equipo) and a.estado = 'aprobada'
        and a.inicio < v_hasta and a.fin > v_desde),
    'turnos', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', t.id, 'persona_id', t.persona_id, 'tipo_turno_id', t.tipo_turno_id,
               'inicio', t.inicio, 'fin', t.fin, 'estado', t.estado,
               'de_la_unidad', t.nodo_id = p_nodo and t.estamento_id = p_estamento) order by t.inicio), '[]')
      from public.turnos t
      where t.estado in ('borrador', 'publicado', 'realizado')
        and t.inicio < v_hasta and t.fin > v_desde
        and (t.persona_id = any (v_equipo) or (t.nodo_id = p_nodo and t.estamento_id = p_estamento))
        and not (t.nodo_id = p_nodo and t.estamento_id = p_estamento and t.estado = 'borrador' and t.origen = 'generador'
                 and (t.inicio at time zone v_n.zona_horaria)::date between v_ini and v_fin)),
    'reglas', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'clave', r.clave, 'persona_id', r.persona_id, 'tipo_turno_id', r.valores ->> 'tipo_turno_id',
               'minutos', (r.valores ->> 'minutos')::integer, 'veces', (r.valores ->> 'veces')::integer,
               'valorado', coalesce((r.valores ->> 'valorado')::boolean, false), 'dureza', r.dureza)), '[]')
      from public.reglas r
      join public.nodos rn on rn.id = r.nodo_id
      where r.activa and v_n.ruta <@ rn.ruta and (r.estamento_id is null or r.estamento_id = p_estamento)
        and r.clave in ('descanso_entre_turnos', 'descanso_tras_turno', 'trabajo_continuo', 'maximo_al_mes')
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
-- turno sin cubrir por cada puesto que la cobertura pide y nadie ocupa. No toca lo
-- publicado ni lo puesto a mano, y no se guarda sobre un mes validado. Las ausencias que
-- bloquean y los turnos que se cruzan los frena la base, como siempre.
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
  insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado, origen)
  select v_n.entidad_id, p_nodo, p_estamento, tt.id, (f ->> 'persona_id')::uuid,
         ((f ->> 'fecha')::date + tt.inicio_local) at time zone v_n.zona_horaria,
         ((f ->> 'fecha')::date + tt.inicio_local + make_interval(mins => tt.minutos)) at time zone v_n.zona_horaria,
         'borrador', 'generador'
  from jsonb_array_elements(p_turnos) f
  join public.tipos_turno tt on tt.id = (f ->> 'tipo_turno_id')::uuid;
  get diagnostics v_turnos = row_count;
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

create or replace function public._nombre_ausencia(p_tipo text)
returns text
language sql immutable
set search_path = public, extensions, pg_temp
as $$
  select case p_tipo
    when 'vacaciones' then 'vacaciones'
    when 'permiso' then 'un permiso'
    when 'curso_congreso' then 'permiso para un curso o congreso'
    when 'otro' then 'ausentarse por otro motivo'
    when 'reduccion' then 'un día de reducción de jornada'
    else 'no estar disponible' end
$$;

-- El director o un jefe define la cobertura de una unidad y estamento desde una
-- fecha (por defecto, hoy). Lo que empezaba ese día o después se reemplaza; lo
-- que seguía vigente queda como historia hasta el día antes.
-- p_filas: [{"tipo_turno_id": "...", "clase": "laborable", "requeridas": 1, "tope": null,
--            "sin_tope": false, "reemplaza_tipo_id": "..."}, ...]
-- sin_tope (opcional) hace de lo requerido un mínimo: nadie sobra.
-- reemplaza_tipo_id es opcional: en una clase de día, cada turno reemplaza como
-- mucho a uno, a cada turno lo reemplaza como mucho uno y no hay cadenas.
create or replace function public.definir_cobertura(
  p_nodo uuid, p_estamento uuid, p_filas jsonb, p_desde date default null)
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_entidad uuid;
  v_desde date;
  v_n integer;
begin
  if not public.puede('cobertura', p_nodo, p_estamento) then
    raise exception 'Solo el director o un jefe de esta unidad pueden definir su cobertura.';
  end if;
  if jsonb_typeof(p_filas) is distinct from 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'Faltan las filas de la cobertura.';
  end if;
  select n.entidad_id, coalesce(p_desde, (now() at time zone n.zona_horaria)::date)
  into v_entidad, v_desde
  from public.nodos n where n.id = p_nodo;
  if exists (
    select 1 from jsonb_array_elements(p_filas) f
    where not exists (
      select 1
      from public.tipos_turno tt
      join public.nodos tn on tn.id = tt.nodo_id
      join public.nodos n on n.id = p_nodo
      where tt.id = (f ->> 'tipo_turno_id')::uuid and n.ruta <@ tn.ruta
        and (tt.estamento_id is null or tt.estamento_id = p_estamento))) then
    raise exception 'Algún tipo de turno no corresponde a esta unidad o estamento.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_filas) f
    where nullif(f ->> 'reemplaza_tipo_id', '') is not null
      and ((f ->> 'reemplaza_tipo_id') = (f ->> 'tipo_turno_id')
           or not exists (
             select 1
             from public.tipos_turno tt
             join public.nodos tn on tn.id = tt.nodo_id
             join public.nodos n on n.id = p_nodo
             where tt.id = (f ->> 'reemplaza_tipo_id')::uuid and n.ruta <@ tn.ruta
               and (tt.estamento_id is null or tt.estamento_id = p_estamento)))) then
    raise exception 'Un turno solo puede ocupar el lugar de otro tipo de turno de esta unidad y estamento.';
  end if;
  if exists (
    with r as (
      select coalesce(nullif(f ->> 'clase', ''), '*') as clase, f ->> 'tipo_turno_id' as tipo,
             nullif(f ->> 'reemplaza_tipo_id', '') as reemplaza
      from jsonb_array_elements(p_filas) f)
    select 1 from r where r.reemplaza is not null
    group by r.clase, r.reemplaza having count(*) > 1
    union all
    select 1 from r a join r b on b.clase = a.clase and b.reemplaza = a.tipo
    where a.reemplaza is not null) then
    raise exception 'En un mismo tipo de día, a cada turno lo reemplaza uno solo y quien reemplaza no puede ser reemplazado.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_filas) f
    where coalesce((f ->> 'sin_tope')::boolean, false) and nullif(f ->> 'tope', '') is not null) then
    raise exception 'Un turno sin tope no lleva número de tope.';
  end if;
  delete from public.coberturas
  where nodo_id = p_nodo and estamento_id = p_estamento and vigente_desde >= v_desde;
  update public.coberturas set vigente_hasta = v_desde - 1
  where nodo_id = p_nodo and estamento_id = p_estamento
    and (vigente_desde is null or vigente_desde < v_desde)
    and (vigente_hasta is null or vigente_hasta >= v_desde);
  insert into public.coberturas (entidad_id, nodo_id, estamento_id, tipo_turno_id, clase, requeridas, tope,
                                 reemplaza_tipo_id, vigente_desde, sin_tope)
  select v_entidad, p_nodo, p_estamento, (f ->> 'tipo_turno_id')::uuid, nullif(f ->> 'clase', ''),
         (f ->> 'requeridas')::integer, (f ->> 'tope')::integer, nullif(f ->> 'reemplaza_tipo_id', '')::uuid, v_desde,
         coalesce((f ->> 'sin_tope')::boolean, false)
  from jsonb_array_elements(p_filas) f;
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

-- Guardias de cada persona en un rango de días, por clase de día: viernes, sábados,
-- domingos y festivos entre semana (un festivo en viernes cuenta como festivo). Con esto se
-- ve si el reparto del año es parejo en proporción a las guardias de cada uno; lo usa el
-- generador. Cuenta cada turno vivo de un tipo que es guardia, también cada tramo.
create or replace function public.reparto_guardias(p_nodo uuid, p_estamento uuid, p_desde date, p_hasta date)
returns table (persona_id uuid, guardias integer, viernes integer, sabados integer, domingos integer, festivos integer)
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
#variable_conflict use_column
declare
  v_zona text;
begin
  if not public.puede('ver', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para ver este cuadrante.';
  end if;
  select n.zona_horaria into v_zona from public.nodos n where n.id = p_nodo;
  return query
  with g as (
    select t.persona_id, (t.inicio at time zone v_zona)::date as fecha
    from public.turnos t
    join public.tipos_turno tt on tt.id = t.tipo_turno_id and tt.guardia
    where t.nodo_id = p_nodo and t.estamento_id = p_estamento and t.persona_id is not null
      and t.estado in ('borrador', 'publicado', 'realizado')
      and (t.inicio at time zone v_zona)::date between p_desde and p_hasta
  ),
  c as (
    select g.persona_id, public._clase_dia(p_nodo, g.fecha) as clase, extract(isodow from g.fecha)::integer as dia
    from g
  )
  select c.persona_id, count(*)::integer,
         (count(*) filter (where c.dia = 5 and c.clase <> 'festivo'))::integer,
         (count(*) filter (where c.dia = 6))::integer,
         (count(*) filter (where c.dia = 7))::integer,
         (count(*) filter (where c.dia < 6 and c.clase = 'festivo'))::integer
  from c
  group by c.persona_id;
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
  dias as (
    select g::date as fecha,
           (g::date + v_ord.inicio_local) at time zone v_zona as entra,
           (g::date + v_ord.inicio_local + make_interval(mins => v_ord.minutos)) at time zone v_zona as sale
    from generate_series(v_ini::timestamp, v_fin::timestamp, interval '1 day') g
    where public._clase_dia(p_nodo, g::date) = 'laborable'
  ),
  vivos as (
    select t.persona_id, t.tipo_turno_id, t.inicio, t.fin, tt.guardia, tt.ordinario, tt.minutos_pase,
           (t.inicio at time zone v_zona)::date as fecha
    from public.turnos t
    join public.tipos_turno tt on tt.id = t.tipo_turno_id
    where t.persona_id in (select e.persona_id from equipo e)
      and t.estado in ('borrador', 'publicado', 'realizado')
      and t.fin > (v_ini - 3)::timestamp at time zone v_zona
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
  ),
  cuenta as (
    select s.persona_id,
           (count(*) filter (where s.que = 'trabajado'))::integer as trabajados,
           (count(*) filter (where s.que = 'valorado'))::integer as valorados,
           (count(*) filter (where s.que = 'reduccion'))::integer as reduccion,
           (count(*) filter (where s.que = 'ausencia'))::integer as ausencias,
           (count(*) filter (where s.que = 'sin_justificar'))::integer as sin_justificar
    from estados s
    group by s.persona_id
  ),
  rj as (
    select e.persona_id, r.porcentaje, r.desde, r.hasta,
      (select round(sum(r2.porcentaje / 100 * v_ord.minutos))::integer
       from public.reducciones r2
       join dias d on d.fecha between r2.desde and r2.hasta
       where r2.persona_id = e.persona_id) as bolsa_mes,
      (select round(r.porcentaje / 100 * v_ord.minutos * count(*))::integer
       from generate_series(r.desde::timestamp, r.hasta::timestamp, interval '1 day') g
       where public._clase_dia(p_nodo, g::date) = 'laborable') as bolsa,
      (select (count(*) * v_ord.minutos)::integer
       from generate_series(r.desde::timestamp, least(r.hasta, v_fin)::timestamp, interval '1 day') g
       where public._clase_dia(p_nodo, g::date) = 'laborable'
         and exists (select 1 from public.ausencias a where a.persona_id = e.persona_id and a.estado = 'aprobada'
                       and a.tipo = 'reduccion'
                       and a.inicio < (g::date + v_ord.inicio_local + make_interval(mins => v_ord.minutos)) at time zone v_zona
                       and a.fin > (g::date + v_ord.inicio_local) at time zone v_zona)) as usada
    from equipo e
    join lateral (
      select r1.* from public.reducciones r1
      where r1.persona_id = e.persona_id and r1.desde <= v_fin and r1.hasta >= v_ini
      order by r1.desde desc limit 1) r on true
  ),
  turnos_mes as (
    select v.persona_id,
           (count(*) filter (where v.guardia))::integer as guardias,
           (sum(round(extract(epoch from (v.fin - v.inicio)) / 60) + v.minutos_pase) filter (where v.guardia))::integer as minutos_guardia,
           (count(*) filter (where not v.guardia and not v.ordinario))::integer as otros,
           (sum(round(extract(epoch from (v.fin - v.inicio)) / 60)) filter (where not v.guardia and not v.ordinario))::integer as minutos_otros
    from vivos v
    where v.fecha between v_ini and v_fin
    group by v.persona_id
  )
  select e.persona_id, public._nombre(e.persona_id),
         (select count(*) from dias)::integer, ((select count(*) from dias) * v_ord.minutos)::integer,
         coalesce(c.trabajados, 0), coalesce(c.valorados, 0), coalesce(c.reduccion, 0),
         coalesce(c.ausencias, 0), coalesce(c.sin_justificar, 0),
         rj.porcentaje, coalesce(rj.bolsa_mes, 0), rj.desde, rj.hasta, rj.bolsa, rj.usada,
         coalesce(tm.guardias, 0), pe.guardias_min, pe.guardias_max, coalesce(tm.minutos_guardia, 0),
         coalesce(tm.otros, 0), coalesce(tm.minutos_otros, 0)
  from equipo e
  left join cuenta c on c.persona_id = e.persona_id
  left join rj on rj.persona_id = e.persona_id
  left join turnos_mes tm on tm.persona_id = e.persona_id
  left join public.peticiones pe on pe.persona_id = e.persona_id and pe.nodo_id = p_nodo
    and pe.estamento_id = p_estamento and pe.ejercicio = p_ejercicio and pe.periodo = p_periodo
  order by 2;
end
$$;

-- Pone la reducción de jornada de una persona entre dos fechas (un mes o el año) y recorta
-- las que se cruzan: la de antes termina el día anterior, la de después empieza el día
-- siguiente y una que lo abarca se parte en dos. Con porcentaje 0 deja esas fechas sin
-- reducción. La cambia la propia persona o quien gestiona su unidad; las reglas por fila
-- de reducciones hacen el resto.
create or replace function public.definir_reduccion(p_persona uuid, p_porcentaje numeric, p_desde date, p_hasta date)
returns void
language plpgsql security invoker
set search_path = public, extensions, pg_temp
as $$
declare
  v_entidad uuid;
  r public.reducciones;
begin
  if p_persona is null or not (p_persona in (select public.mis_personas()) or public._puede_sobre_persona('gestionar', p_persona)) then
    raise exception 'No puedes cambiar la reducción de jornada de esta persona.' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    raise exception 'La reducción necesita un periodo: la fecha final no puede ser anterior a la inicial.';
  end if;
  if p_porcentaje is null or p_porcentaje < 0 or p_porcentaje >= 100 then
    raise exception 'El porcentaje de reducción va de 0 a 99.';
  end if;
  select p.entidad_id into v_entidad from public.personas p where p.id = p_persona;
  for r in
    select * from public.reducciones x
    where x.persona_id = p_persona and x.desde <= p_hasta and x.hasta >= p_desde
    order by x.desde
    for update
  loop
    if r.desde < p_desde and r.hasta > p_hasta then
      update public.reducciones set hasta = p_desde - 1 where id = r.id;
      insert into public.reducciones (entidad_id, persona_id, porcentaje, desde, hasta)
      values (r.entidad_id, r.persona_id, r.porcentaje, p_hasta + 1, r.hasta);
    elsif r.desde < p_desde then
      update public.reducciones set hasta = p_desde - 1 where id = r.id;
    elsif r.hasta > p_hasta then
      update public.reducciones set desde = p_hasta + 1 where id = r.id;
    else
      delete from public.reducciones where id = r.id;
    end if;
  end loop;
  if p_porcentaje > 0 then
    insert into public.reducciones (entidad_id, persona_id, porcentaje, desde, hasta)
    values (v_entidad, p_persona, round(p_porcentaje, 2), p_desde, p_hasta);
  end if;
end
$$;


comment on column public.tipos_turno.guardia is
  'Cuenta como guardia: entra en el mínimo y el máximo de guardias que pide cada persona para el mes, en el reparto del año de viernes, sábados, domingos y festivos, y en el generador.';
comment on column public.tipos_turno.ordinario is
  'Turno de la jornada ordinaria, el de cada día laborable (en un hospital público, la mañana). Con él se cuentan la jornada del mes, la reducción de jornada y los días de descanso tras una guardia que cuentan como trabajados. Uno por unidad y estamento.';
comment on table public.coberturas is
  'Cuántas personas lleva cada tipo de turno de una unidad y estamento según la clase de día (laborable, fin de semana o festivo; vacía: cualquiera). Sin tope, el tope es lo requerido, salvo que la fila diga sin_tope: entonces lo requerido es un mínimo y nadie sobra. La definen el director o los jefes (definir_cobertura). Un festivo sin fila propia usa la del fin de semana. La usan el cuadrante, el aviso de personas de más y el generador.';
comment on column public.coberturas.sin_tope is
  'Lo requerido es un mínimo y no hay tope: nadie sobra. En un hospital público, la mañana pide al menos 6 y vienen todos los que no libran.';
comment on column public.ausencias.tipo is
  'Una baja o licencia médica se registra como no_disponible, sin detalle. Nunca se guarda el motivo clínico. Un día de reducción de jornada es reduccion: gasta la bolsa de su reducción (tabla reducciones) y, como las vacaciones, lo aprueba el jefe.';
comment on table public.reducciones is
  'Reducción de jornada de una persona en un periodo, un mes o el año: el porcentaje de la jornada ordinaria que deja de hacer. Le da una bolsa de horas, ese porcentaje de las horas de jornada ordinaria del periodo, que gasta en los días que elige (ausencias de tipo reduccion). Si el periodo es el año, puede gastar más un mes que otro.';
comment on table public.peticiones is
  'Lo que pide cada persona para un mes: cuántas guardias como mínimo y como máximo. El generador las reparte dentro de esos límites; quien no pide nada ese mes no recibe guardias del generador.';

create trigger auditar after insert or update or delete on public.reducciones
  for each row execute function public._auditar();
create trigger auditar after insert or update or delete on public.peticiones
  for each row execute function public._auditar();
create trigger poner_updated_at before update on public.reducciones
  for each row execute function public.poner_updated_at();
create trigger poner_updated_at before update on public.peticiones
  for each row execute function public.poner_updated_at();

alter table public.reducciones enable row level security;
alter table public.peticiones enable row level security;
-- La reducción de jornada y lo que pide cada persona para el mes: la propia persona y
-- quien la gestiona.
create policy reducciones_ver on public.reducciones for select to authenticated
  using (persona_id in (select public.mis_personas()) or public._puede_sobre_persona('gestionar', persona_id));
create policy reducciones_escribir on public.reducciones for all to authenticated
  using (persona_id in (select public.mis_personas()) or public._puede_sobre_persona('gestionar', persona_id))
  with check (persona_id in (select public.mis_personas()) or public._puede_sobre_persona('gestionar', persona_id));

create policy peticiones_ver on public.peticiones for select to authenticated
  using (persona_id in (select public.mis_personas()) or public.puede('gestionar', nodo_id, estamento_id));
create policy peticiones_escribir on public.peticiones for all to authenticated
  using (persona_id in (select public.mis_personas()) or public.puede('gestionar', nodo_id, estamento_id))
  with check (persona_id in (select public.mis_personas()) or public.puede('gestionar', nodo_id, estamento_id));

revoke all on public.reducciones, public.peticiones from anon, authenticated;
grant select, insert, update, delete on public.reducciones, public.peticiones to authenticated;

insert into public.reglas_catalogo (clave, nombre, ayuda, formato) values
  ('descanso_tras_turno', 'Descanso después de un tipo de turno',
   'Minutos libres que deben quedar después de un bloque de trabajo con ese tipo de turno (en un hospital público, 24 h tras la guardia de entre semana y 36 h tras la de fin de semana). Si es valorado, los días de jornada ordinaria que caen en ese descanso cuentan como trabajados.',
   '{"tipo_turno_id": "tipo de turno", "minutos": "entero mayor que 0", "valorado": "sí o no"}'),
  ('maximo_al_mes', 'Máximo de un tipo de turno al mes',
   'Cuántas veces al mes puede hacer cada persona ese tipo de turno (por ejemplo, tres módulos de tarde).',
   '{"tipo_turno_id": "tipo de turno", "veces": "entero mayor que 0"}');

revoke all on function
  public.cuenta_mes(uuid, uuid, integer, integer),
  public.reparto_guardias(uuid, uuid, date, date),
  public.datos_sugerencia(uuid, uuid, integer, integer),
  public.aplicar_sugerencia(uuid, uuid, integer, integer, jsonb),
  public.definir_reduccion(uuid, numeric, date, date)
from public, anon, authenticated;
grant execute on function
  public.cuenta_mes(uuid, uuid, integer, integer),
  public.reparto_guardias(uuid, uuid, date, date),
  public.datos_sugerencia(uuid, uuid, integer, integer),
  public.aplicar_sugerencia(uuid, uuid, integer, integer, jsonb),
  public.definir_reduccion(uuid, numeric, date, date)
to authenticated;
