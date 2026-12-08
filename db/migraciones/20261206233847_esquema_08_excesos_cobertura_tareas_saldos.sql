
-- Personas de más que deja un cambio: unos turnos nuevos o tocados. Se mira
-- cada día que tocan, antes y después del cambio, y sobra lo que el cambio suma
-- por encima del tope sin contar a quien ya tiene motivo; lo de más que ya
-- estaba lo ve el cuadrante. Sobran primero los puestos del cambio, los más
-- nuevos. Si el cambio llena un turno que reemplaza a otro (la segunda persona
-- de la guardia), sobra el puesto del otro, aunque no se haya tocado. Con tope
-- 0 (ese día no se prevé el turno), cualquiera sobra.
create or replace function public._excesos(p_cambiados uuid[])
returns table (
  nodo_id uuid, estamento_id uuid, tipo_turno_id uuid, fecha date, clase text,
  ocupados integer, tope integer, sobran integer, sobrantes uuid[], detalle text)
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
set jit = off
as $$
#variable_conflict use_column
declare
  v_vivos constant text[] := array['borrador', 'publicado', 'realizado'];
begin
  return query
  with c as (
    select distinct t.nodo_id, t.estamento_id,
           (coalesce(o.inicio, t.inicio) at time zone n.zona_horaria)::date as fecha
    from public.turnos t
    left join public.turnos o on o.id = t.turno_origen_id
    join public.nodos n on n.id = t.nodo_id
    where t.id = any (p_cambiados) and t.persona_id is not null and t.estado = any (v_vivos)
  ),
  r as (
    select c.nodo_id, c.estamento_id, min(c.fecha) as desde, max(c.fecha) as hasta
    from c group by c.nodo_id, c.estamento_id
  ),
  pu as materialized (
    select r.nodo_id, r.estamento_id, p.puesto, p.tipo_turno_id, p.fecha, p.personas, p.ausentes,
           p.ocupado, p.justificado, p.creado, p.turnos && p_cambiados as cambiado
    from r
    cross join lateral public._puestos(r.nodo_id, r.estamento_id, r.desde, r.hasta, v_vivos) p
    join c on c.nodo_id = r.nodo_id and c.estamento_id = r.estamento_id and c.fecha = p.fecha
  ),
  sin as (
    select r.nodo_id, r.estamento_id, r.desde, r.hasta,
           coalesce(array_agg(pu.puesto) filter (where pu.cambiado), '{}') as puestos
    from r
    left join pu on pu.nodo_id = r.nodo_id and pu.estamento_id = r.estamento_id
    group by r.nodo_id, r.estamento_id, r.desde, r.hasta
  ),
  despues as materialized (
    select s.nodo_id, s.estamento_id, x.fecha, x.clase, x.festivo, x.tipo_turno_id,
           x.tope_base, x.tope, x.en_lugar_de, x.cubierto_por, x.reemplazos, x.ocupados, x.justificados
    from sin s
    cross join lateral public._cobertura_rango(s.nodo_id, s.estamento_id, s.desde, s.hasta, v_vivos) x
    join c on c.nodo_id = s.nodo_id and c.estamento_id = s.estamento_id and c.fecha = x.fecha
    where x.tope is not null
  ),
  antes as materialized (
    select s.nodo_id, s.estamento_id, x.fecha, x.tipo_turno_id,
           greatest(x.ocupados - x.tope - x.justificados, 0) as exceso
    from sin s
    cross join lateral public._cobertura_rango(s.nodo_id, s.estamento_id, s.desde, s.hasta, v_vivos, s.puestos) x
    join c on c.nodo_id = s.nodo_id and c.estamento_id = s.estamento_id and c.fecha = x.fecha
    where x.tope is not null
  ),
  k as (
    select d.*,
           greatest(d.ocupados - d.tope - d.justificados, 0) - coalesce(a.exceso, 0) as n,
           (select array_agg(q.puesto order by q.cambiado desc, q.creado desc, q.puesto)
            from pu q
            where q.nodo_id = d.nodo_id and q.estamento_id = d.estamento_id and q.fecha = d.fecha
              and q.tipo_turno_id = d.tipo_turno_id and q.ocupado and not q.justificado) as candidatos,
           (select array_agg(q.puesto order by q.creado, q.puesto)
            from pu q
            where q.nodo_id = d.nodo_id and q.estamento_id = d.estamento_id and q.fecha = d.fecha
              and q.tipo_turno_id = d.tipo_turno_id and q.ocupado and not q.cambiado) as previos
    from despues d
    left join antes a on a.nodo_id = d.nodo_id and a.estamento_id = d.estamento_id
                     and a.fecha = d.fecha and a.tipo_turno_id = d.tipo_turno_id
  ),
  s as (
    select k.*, (k.candidatos)[1:least(k.n, coalesce(cardinality(k.candidatos), 0))] as sobran_puestos
    from k
    where k.n > 0 and coalesce(cardinality(k.candidatos), 0) > 0
  ),
  -- nombres de un conjunto de puestos, en su orden, con «(por cambiar)» si toca
  nombres as (
    select s.nodo_id, s.estamento_id, s.fecha, s.tipo_turno_id, l.lista, string_agg(
             public._nombre(x.persona) || case when x.persona = any (x.ausentes) then ' (por cambiar)' else '' end,
             ', ' order by x.orden) as texto,
           count(*)::integer as cuantas
    from s
    cross join lateral (values
      ('previos', s.previos),
      ('otro', (select array_agg(q.puesto order by q.creado, q.puesto) from pu q
                where q.nodo_id = s.nodo_id and q.estamento_id = s.estamento_id and q.fecha = s.fecha
                  and q.tipo_turno_id = s.cubierto_por and q.ocupado)),
      ('sobran_previos', (select array_agg(sp.puesto order by sp.orden)
                          from unnest(s.sobran_puestos) with ordinality sp (puesto, orden)
                          where sp.puesto = any (coalesce(s.previos, '{}'))))
    ) l (lista, puestos)
    cross join lateral (
      select pe.persona, q.ausentes, o.orden * 100 + pe.orden as orden
      from unnest(coalesce(l.puestos, '{}')) with ordinality o (puesto, orden)
      join pu q on q.puesto = o.puesto
      cross join lateral unnest(q.personas) with ordinality pe (persona, orden)
    ) x
    group by s.nodo_id, s.estamento_id, s.fecha, s.tipo_turno_id, l.lista
  )
  select s.nodo_id, s.estamento_id, s.tipo_turno_id, s.fecha, s.clase, s.ocupados, s.tope,
         cardinality(s.sobran_puestos)::integer, s.sobran_puestos,
         case
           when s.tope_base = 0 then
             format('El %s no está previsto el %s%s.', public._turno_de(s.tipo_turno_id), public._dia_texto(s.fecha),
                    case when s.festivo is not null then format(' (festivo: %s)', s.festivo)
                         when s.clase = 'fin_de_semana' then ' (fin de semana)' else '' end)
           when s.cubierto_por is not null and s.tope = 0 then
             format('El %s no hace falta el %s: el %s va con %s (%s).%s',
                    public._turno_de(s.tipo_turno_id), public._dia_texto(s.fecha), public._turno_de(s.cubierto_por),
                    public._n_personas(no.cuantas), no.texto,
                    case when ns.texto is not null then format(' Lo tiene %s.', ns.texto) else '' end)
           when s.cubierto_por is not null then
             format('El %s del %s queda con %s y lo previsto es %s, porque el %s va con %s (%s).',
                    public._turno_de(s.tipo_turno_id), public._dia_texto(s.fecha), public._n_personas(s.ocupados),
                    s.tope, public._turno_de(s.cubierto_por), public._n_personas(no.cuantas), no.texto)
           when coalesce(cardinality(s.previos), 0) >= s.tope then
             format('Ya hay %s en el %s del %s: %s. Lo previsto es %s.',
                    public._n_personas(cardinality(s.previos)), public._turno_de(s.tipo_turno_id), public._dia_texto(s.fecha),
                    np.texto,
                    case when s.en_lugar_de is not null
                         then format('%s y %s más en lugar del %s', s.tope_base, s.reemplazos, public._turno_de(s.en_lugar_de))
                         else s.tope::text end)
           else
             format('El %s del %s queda con %s y lo previsto es %s.',
                    public._turno_de(s.tipo_turno_id), public._dia_texto(s.fecha), public._n_personas(s.ocupados), s.tope)
         end
  from s
  left join nombres np on np.nodo_id = s.nodo_id and np.estamento_id = s.estamento_id and np.fecha = s.fecha
                      and np.tipo_turno_id = s.tipo_turno_id and np.lista = 'previos'
  left join nombres no on no.nodo_id = s.nodo_id and no.estamento_id = s.estamento_id and no.fecha = s.fecha
                      and no.tipo_turno_id = s.tipo_turno_id and no.lista = 'otro'
  left join nombres ns on ns.nodo_id = s.nodo_id and ns.estamento_id = s.estamento_id and ns.fecha = s.fecha
                      and ns.tipo_turno_id = s.tipo_turno_id and ns.lista = 'sobran_previos';
end
$$;

-- Aviso de personas de más (RG003). Sin forzar o sin motivo, frena el cambio y
-- no queda nada hecho. Con forzar y motivo, el motivo queda en los puestos que
-- sobran (también el del turno que la guardia doble deja de más), y el cuadrante lo muestra.
create or replace function public._aplicar_cobertura(p_cambiados uuid[], p_forzar boolean, p_motivo text)
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_excesos jsonb;
  v record;
  v_n integer := 0;
  v_k integer;
begin
  if p_cambiados is null or cardinality(p_cambiados) = 0 then
    return 0;
  end if;
  select coalesce(jsonb_agg(to_jsonb(e)), '[]') into v_excesos from public._excesos(p_cambiados) e;
  if jsonb_array_length(v_excesos) = 0 then
    return 0;
  end if;
  if not coalesce(p_forzar, false) or char_length(btrim(coalesce(p_motivo, ''))) < 3 then
    raise exception using
      errcode = 'RG003',
      message = (select string_agg(e ->> 'detalle', ' ') from jsonb_array_elements(v_excesos) e),
      detail = v_excesos::text,
      hint = 'Se puede añadir igualmente indicando el motivo, que verá el equipo, o cancelar la asignación.';
  end if;
  for v in select * from public._excesos(p_cambiados) loop
    update public.turnos t
    set exceso_motivo = left(btrim(p_motivo), 500), exceso_por = public.mi_persona(t.entidad_id)
    where coalesce(t.turno_origen_id, t.id) = any (v.sobrantes)
      and t.estado in ('borrador', 'publicado', 'realizado') and t.exceso_motivo is null;
    get diagnostics v_k = row_count;
    v_n := v_n + v_k;
  end loop;
  return v_n;
end
$$;

-- El director o un jefe define la cobertura de una unidad y estamento desde una
-- fecha (por defecto, hoy). Lo que empezaba ese día o después se reemplaza; lo
-- que seguía vigente queda como historia hasta el día antes.
-- p_filas: [{"tipo_turno_id": "...", "clase": "laborable", "requeridas": 1, "tope": null,
--            "reemplaza_tipo_id": "..."}, ...]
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
  delete from public.coberturas
  where nodo_id = p_nodo and estamento_id = p_estamento and vigente_desde >= v_desde;
  update public.coberturas set vigente_hasta = v_desde - 1
  where nodo_id = p_nodo and estamento_id = p_estamento
    and (vigente_desde is null or vigente_desde < v_desde)
    and (vigente_hasta is null or vigente_hasta >= v_desde);
  insert into public.coberturas (entidad_id, nodo_id, estamento_id, tipo_turno_id, clase, requeridas, tope,
                                 reemplaza_tipo_id, vigente_desde)
  select v_entidad, p_nodo, p_estamento, (f ->> 'tipo_turno_id')::uuid, nullif(f ->> 'clase', ''),
         (f ->> 'requeridas')::integer, (f ->> 'tope')::integer, nullif(f ->> 'reemplaza_tipo_id', '')::uuid, v_desde
  from jsonb_array_elements(p_filas) f;
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

-- El jefe pone a una persona en un turno del cuadrante (borrador). Si ese día ya
-- hay un puesto de ese tipo sin cubrir, lo ocupa; si no, crea el turno. Si con
-- ella el turno pasa de lo previsto, avisa (RG003) y no hace nada; con forzar y
-- motivo, la añade y el motivo queda en el turno.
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
      update public.turnos set persona_id = p_persona where id = v_id;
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

-- Motivo de una persona de más que ya está en el cuadrante (por ejemplo, la
-- puso un ciclo). Quitarla es borrar el borrador o anular el turno publicado.
create or replace function public.justificar_exceso(p_turno uuid, p_motivo text)
returns void
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_t public.turnos;
begin
  select * into v_t from public.turnos where id = p_turno for update;
  if not found or not public.puede('gestionar', v_t.nodo_id, v_t.estamento_id) then
    raise exception 'No tienes permiso para cambiar este turno.';
  end if;
  if char_length(btrim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Escribe el motivo: lo verá el equipo.';
  end if;
  update public.turnos
  set exceso_motivo = left(btrim(p_motivo), 500), exceso_por = public.mi_persona(v_t.entidad_id)
  where id = p_turno;
end
$$;

-- Festivos del calendario público para el nodo que dice su país y un año. Los
-- trae una función del servidor con date-holidays, una vez al año y cuando se
-- pone o cambia el país de un nodo. Entran como propuestos y ya cuentan; a quien
-- define la cobertura de ese lugar le llega el aviso para revisarlos. Repetirlo
-- no duplica ni revive uno descartado.
-- p_festivos: [{"fecha": "2027-03-01", "nombre": "Día de les Illes Balears", "ambito": "regional"}, ...]
create or replace function public.proponer_festivos(p_nodo uuid, p_anio integer, p_festivos jsonb, p_fuente text)
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_n public.nodos;
  v_nuevos integer;
begin
  select * into v_n from public.nodos where id = p_nodo;
  if not found or v_n.pais is null then
    raise exception 'Ese nodo no dice su país: los festivos se traen para el nodo que lo dice.';
  end if;
  insert into public.festivos (entidad_id, nodo_id, fecha, nombre, ambito, origen, estado, fuente)
  select v_n.entidad_id, p_nodo, (f ->> 'fecha')::date, left(btrim(f ->> 'nombre'), 80),
         nullif(f ->> 'ambito', ''), 'calendario_publico', 'propuesto', left(p_fuente, 120)
  from jsonb_array_elements(p_festivos) f
  where extract(year from (f ->> 'fecha')::date) = p_anio
  on conflict (entidad_id, nodo_id, fecha) do nothing;
  get diagnostics v_nuevos = row_count;
  if v_nuevos > 0 then
    perform public._avisar(public._responsables_calendario(p_nodo), 'festivos',
      format('Festivos de %s por revisar', p_anio),
      format('Llegaron %s festivos de %s del calendario público para %s. Ya cuentan; revisa que coincidan con el calendario oficial y añade los locales.',
             v_nuevos, p_anio, v_n.nombre),
      '/festivos?anio=' || p_anio);
  end if;
  return v_nuevos;
end
$$;


-- 12. Tareas periódicas ---------------------------------------------------

create or replace function public.marcar_realizados()
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_n integer;
begin
  -- Un turno por cambiar (su titular tiene una ausencia aprobada en esas horas)
  -- no pasa a hecho: no suma horas a quien no lo trabajó y sigue a la vista del jefe.
  update public.turnos t set estado = 'realizado'
  where t.estado = 'publicado' and t.persona_id is not null and t.fin <= now()
    and not exists (
      select 1 from public.ausencias a
      where a.persona_id = t.persona_id and a.estado = 'aprobada'
        and tstzrange(a.inicio, a.fin, '[)') && tstzrange(t.inicio, t.fin, '[)'));
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

create or replace function public.caducar_solicitudes()
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_s record;
  v_n integer := 0;
begin
  for v_s in
    update public.solicitudes set estado = 'caducada', resuelta_en = now()
    where estado in ('pendiente_colega', 'pendiente_jefe') and caduca_en is not null and caduca_en <= now()
    returning id, solicitante_id, tipo
  loop
    perform public._avisar(array[v_s.solicitante_id], 'solicitud', 'Cambio caducado',
      format('Tu %s caducó sin respuesta.', public._nombre_tipo(v_s.tipo)), '/solicitudes/' || v_s.id);
    v_n := v_n + 1;
  end loop;
  update public.ofertas set estado = 'cerrada'
  where estado = 'abierta' and cierra_en is not null and cierra_en <= now();
  return v_n;
end
$$;

create or replace function public.tareas_periodicas()
returns void
language sql security definer
set search_path = public, extensions, pg_temp
as $$
  select public.caducar_solicitudes();
  select public.marcar_realizados();
$$;


-- 13. Horas: saldos e informes --------------------------------------------

-- Objetivo de un año según los contratos, prorrateado por días de vigencia.
create or replace function public.objetivo_minutos(p_persona uuid, p_ejercicio integer)
returns integer
language sql stable
set search_path = public, extensions, pg_temp
as $$
  select coalesce(round(sum(
    case k.jornada_periodo
      when 'ejercicio' then k.jornada_minutos::numeric * x.vigentes / x.largo_ejercicio
      when 'mes' then k.jornada_minutos::numeric * 12 * x.vigentes / x.largo_ejercicio
      else k.jornada_minutos::numeric * x.vigentes / 7
    end))::integer, 0)
  from public.contratos k
  cross join lateral (
    select (make_date(p_ejercicio, 12, 31) - make_date(p_ejercicio, 1, 1) + 1) as largo_ejercicio,
           (least(coalesce(k.vigente_hasta, make_date(p_ejercicio, 12, 31)), make_date(p_ejercicio, 12, 31))
            - greatest(k.vigente_desde, make_date(p_ejercicio, 1, 1)) + 1) as vigentes) x
  where k.persona_id = p_persona
    and k.vigente_desde <= make_date(p_ejercicio, 12, 31)
    and (k.vigente_hasta is null or k.vigente_hasta >= make_date(p_ejercicio, 1, 1))
$$;

create view public.saldos with (security_invoker = true) as
select m.entidad_id, m.persona_id, m.ejercicio, m.periodo,
  coalesce(sum(m.minutos) filter (where m.en_jornada), 0)::integer as minutos_jornada,
  coalesce(sum(m.minutos) filter (where not m.en_jornada), 0)::integer as minutos_aparte,
  coalesce(sum(m.minutos) filter (where m.tipo = 'realizado'), 0)::integer as realizado,
  coalesce(sum(m.minutos) filter (where m.tipo = 'cambio_hora'), 0)::integer as cambio_hora,
  coalesce(sum(m.minutos) filter (where m.tipo = 'saldo_anterior'), 0)::integer as saldo_anterior,
  coalesce(sum(m.minutos) filter (where m.tipo = 'pago_extra'), 0)::integer as pago_extra,
  coalesce(sum(m.minutos) filter (where m.tipo = 'ajuste'), 0)::integer as ajuste
from public.movimientos m
group by m.entidad_id, m.persona_id, m.ejercicio, m.periodo;

create view public.saldos_anuales with (security_invoker = true) as
select s.entidad_id, s.persona_id, s.ejercicio,
  sum(s.minutos_jornada)::integer as minutos_jornada,
  sum(s.minutos_aparte)::integer as minutos_aparte,
  public.objetivo_minutos(s.persona_id, s.ejercicio) as objetivo,
  (sum(s.minutos_jornada) - public.objetivo_minutos(s.persona_id, s.ejercicio))::integer as saldo
from public.saldos s
group by s.entidad_id, s.persona_id, s.ejercicio;
