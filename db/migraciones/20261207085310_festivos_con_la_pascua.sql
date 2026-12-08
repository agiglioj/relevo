-- Festivos que se repiten con la Semana Santa.
--
-- Un festivo que se repite cada año lo hacía en la misma fecha, y el Jueves Santo,
-- el Viernes Santo o el Lunes de Pascua caían otro día de la semana al año
-- siguiente. Ahora puede repetirse a los mismos días del domingo de Pascua de cada
-- año (festivos.pascua: Jueves Santo -3, Viernes Santo -2, Lunes de Pascua 1).
--
-- 1. festivos.pascua y su restricción (solo en los que se repiten, de -63 a 63).
-- 2. domingo_de_pascua y _festivo_cae: el día de cada año en que cae un festivo.
-- 3. _festivo_de, horas_por_clase y proponer_festivos usan _festivo_cae.
-- 4. _festivos_antes: si deja de repetirse, deja de seguir la Pascua.

alter table public.festivos add column pascua smallint;
alter table public.festivos add constraint festivos_pascua_check
  check (pascua is null or (cada_anio and pascua between -63 and 63));
comment on column public.festivos.cada_anio is
  'Se repite todos los años desde su fecha, sin volver a añadirlo: el mismo día (en Miramar, el 24 y el 31 de diciembre, o un festivo local de fecha fija como San Sebastián en Palma) o, si dice pascua, el mismo día respecto de la Semana Santa. Solo los manuales: si se dice de uno del calendario público, pasa a manual y el calendario deja de proponer ese día.';
comment on column public.festivos.pascua is
  'Si se repite con la Semana Santa: días desde el domingo de Pascua (Jueves Santo -3, Viernes Santo -2, Lunes de Pascua 1). Cada año cae ese día respecto de la Pascua de ese año. Vacío: se repite en la misma fecha.';


-- El domingo de Pascua de un año (calendario gregoriano, algoritmo de Meeus, Jones y
-- Butcher). De ahí salen los festivos que se mueven con la Semana Santa.
create or replace function public.domingo_de_pascua(p_anio integer)
returns date
language plpgsql immutable
set search_path = public, extensions, pg_temp
as $$
declare
  a integer := p_anio % 19;
  b integer := p_anio / 100;
  c integer := p_anio % 100;
  d integer := b / 4;
  e integer := b % 4;
  f integer := (b + 8) / 25;
  g integer := (b - f + 1) / 3;
  h integer := (19 * a + b - d - g + 15) % 30;
  i integer := c / 4;
  k integer := c % 4;
  l integer := (32 + 2 * e + 2 * i - h - k) % 7;
  m integer := (a + 11 * h + 22 * l) / 451;
begin
  return make_date(p_anio, (h + l - 7 * m + 114) / 31, (h + l - 7 * m + 114) % 31 + 1);
end
$$;

-- Si un festivo cae un día: el suyo, o uno posterior si se repite cada año, en la
-- misma fecha o, si dice pascua, a los mismos días del domingo de Pascua de ese año.
create or replace function public._festivo_cae(p_base date, p_cada_anio boolean, p_pascua smallint, p_fecha date)
returns boolean
language sql stable
set search_path = public, extensions, pg_temp
as $$
  select p_fecha = p_base
      or (p_cada_anio and p_base < p_fecha
          and case when p_pascua is null then to_char(p_base, 'MMDD') = to_char(p_fecha, 'MMDD')
                   else p_fecha = public.domingo_de_pascua(extract(year from p_fecha)::integer) + p_pascua end)
$$;

-- El festivo que vale un día en un nodo: suyo o de más arriba (el más cercano
-- gana), salvo los descartados. Uno que se repite cada año cae el mismo día de
-- los años siguientes, o el mismo día respecto de la Pascua. Un festivo
-- propuesto ya cuenta.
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
    and public._festivo_cae(fe.fecha, fe.cada_anio, fe.pascua, p_fecha)
    and (fe.nodo_id is null or n.ruta <@ fn.ruta)
  order by nlevel(fn.ruta) desc nulls last, fe.fecha = p_fecha desc
  limit 1
$$;

-- Festivos: lo que escribe una persona es manual y queda revisado con su nombre.
-- Uno del calendario público se abre para decir su ámbito, confirmarlo o marcar
-- que no se aplica, pero su nombre y su día no cambian. Si se dice que se repite
-- cada año en su fecha, pasa a manual (sigue diciendo de dónde vino) y el
-- calendario público deja de proponerlo los años siguientes. Uno manual no vuelve
-- a ser del calendario.
create or replace function public._festivos_antes()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if not new.cada_anio then
    new.pascua := null;
  end if;
  if (select auth.uid()) is null then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.origen := 'manual';
    new.estado := 'confirmado';
    new.fuente := null;
  else
    if old.origen = 'calendario_publico' and new.cada_anio and not old.cada_anio then
      new.origen := 'manual';
      if new.estado = 'propuesto' then
        new.estado := 'confirmado';
      end if;
    end if;
    if new.fuente is distinct from old.fuente or (old.origen = 'manual' and new.origen <> 'manual') then
      raise exception 'De dónde vino un festivo no se cambia.';
    end if;
    if old.origen = 'calendario_publico'
       and (new.fecha <> old.fecha or new.nombre <> old.nombre or new.nodo_id is distinct from old.nodo_id) then
      raise exception 'Un festivo del calendario público no cambia de nombre ni de día: se confirma, se marca que no se aplica o se dice que se repite cada año en su fecha.';
    end if;
  end if;
  if tg_op = 'INSERT' or new.estado <> old.estado or new.origen <> old.origen then
    new.revisado_por := public.mi_persona(new.entidad_id);
    new.revisado_en := now();
  end if;
  return new;
end
$$;

-- Festivos del calendario público para el nodo que dice su país y un año. Los
-- trae una función del servidor con date-holidays, una vez al año y cuando se
-- pone o cambia el país de un nodo. Entran como propuestos y ya cuentan; a quien
-- define la cobertura de ese lugar le llega el aviso para revisarlos. Repetirlo
-- no duplica ni revive uno descartado, y no propone un día que ya cubre uno que
-- se repite cada año en ese lugar.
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
    and not exists (
      select 1 from public.festivos x
      where x.entidad_id = v_n.entidad_id and x.nodo_id = p_nodo and x.cada_anio
        and x.fecha < (f ->> 'fecha')::date
        and public._festivo_cae(x.fecha, x.cada_anio, x.pascua, (f ->> 'fecha')::date))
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

-- Minutos e importes por persona, tipo de turno y clase de día (laborable,
-- fin de semana, festivo) para la exportación a Excel. Respeta lo que cada
-- quien puede ver: sin tarifa visible, el importe sale vacío.
create or replace function public.horas_por_clase(
  p_nodo uuid, p_desde date, p_hasta date, p_estados text[] default array['realizado'])
returns table (persona_id uuid, tipo_turno_id uuid, clase text, turnos bigint, minutos integer, importe bigint, moneda text)
language sql stable
set search_path = public, extensions, pg_temp
as $$
  with base as (
    select t.id, t.persona_id, t.tipo_turno_id, t.entidad_id, t.inicio,
           t.fin + make_interval(mins => public._minutos_pase(t)) as fin,
           n.zona_horaria as zona, n.ruta, (public.ajustes_de(t.nodo_id)).clasificar_por as modo
    from public.turnos t
    join public.nodos n on n.id = t.nodo_id
    join public.nodos f on f.id = p_nodo
    where n.ruta <@ f.ruta
      and t.estado = any (p_estados)
      and t.persona_id is not null
      and (t.inicio at time zone n.zona_horaria)::date between p_desde and p_hasta
  ),
  tramos as (
    select b.*, (b.inicio at time zone b.zona)::date as fecha, b.inicio as desde, b.fin as hasta
    from base b
    where b.modo = 'inicio'
    union all
    select b.*, g::date,
           greatest(b.inicio, g at time zone b.zona),
           least(b.fin, (g + interval '1 day') at time zone b.zona)
    from base b
    cross join lateral generate_series(
      (b.inicio at time zone b.zona)::date::timestamp,
      ((b.fin - interval '1 microsecond') at time zone b.zona)::date::timestamp,
      interval '1 day') g
    where b.modo = 'hora'
  ),
  clases as (
    select tr.*,
      case
        when exists (
          select 1 from public.festivos fe
          left join public.nodos fn on fn.id = fe.nodo_id
          where fe.entidad_id = tr.entidad_id and fe.estado <> 'descartado'
            and public._festivo_cae(fe.fecha, fe.cada_anio, fe.pascua, tr.fecha)
            and (fe.nodo_id is null or tr.ruta <@ fn.ruta)) then 'festivo'
        when extract(isodow from tr.fecha) in (6, 7) then 'fin_de_semana'
        else 'laborable'
      end as clase,
      round(extract(epoch from (tr.hasta - tr.desde)) / 60)::integer as minutos
    from tramos tr
  )
  select c.persona_id, c.tipo_turno_id, c.clase, count(distinct c.id), sum(c.minutos)::integer,
         round(sum(c.minutos::numeric * ta.importe_hora / 60))::bigint, max(ta.moneda)
  from clases c
  left join lateral (
    select ta.importe_hora, ta.moneda
    from public.tarifas ta
    join public.nodos tn on tn.id = ta.nodo_id
    where ta.tipo_turno_id = c.tipo_turno_id and ta.clase = c.clase
      and c.fecha >= ta.vigente_desde and (ta.vigente_hasta is null or c.fecha <= ta.vigente_hasta)
      and c.ruta <@ tn.ruta
    order by nlevel(tn.ruta) desc
    limit 1
  ) ta on true
  group by c.persona_id, c.tipo_turno_id, c.clase
$$;

revoke all on function public.domingo_de_pascua(integer), public._festivo_cae(date, boolean, smallint, date) from public, anon, authenticated;
grant execute on function public.domingo_de_pascua(integer), public._festivo_cae(date, boolean, smallint, date) to authenticated;
