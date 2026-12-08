-- Propuesta del mes: puestos sin cubrir, quitarla y volver a generarla.
--
-- 1. generar_cuadrante deja, después de los fijos y las secuencias, un turno sin
--    cubrir (origen generador, sin persona) por cada puesto que la cobertura pide y
--    nadie ocupa, para asignarlo con un clic. Los sin cubrir que siguen en borrador
--    se rehacen al generar otra vez. No genera sobre un mes validado.
-- 2. eliminar_propuesta quita los turnos de un mes sin validar que aún no empezaron
--    (borra los borradores y anula lo publicado, sin avisos: el mes todavía es una
--    propuesta), para generarlo de nuevo.

-- El cuadrante en borrador de un rango: primero los turnos fijos, por prioridad,
-- después las secuencias, que solo rellenan lo que falta, y al final un turno sin
-- cubrir por cada puesto que la cobertura pide y nadie ocupa, para asignarlo con un
-- clic. Los sin cubrir de una vez anterior que siguen en borrador se rehacen. No se
-- genera sobre un mes validado.
create or replace function public.generar_cuadrante(p_nodo uuid, p_estamento uuid, p_desde date, p_hasta date)
returns jsonb
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_n public.nodos;
  v_validados integer;
  v_meses text;
  v_fijos jsonb;
  v_ciclos integer;
  v_huecos integer;
begin
  if not public.puede('gestionar', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para gestionar este cuadrante.';
  end if;
  if p_hasta < p_desde or p_hasta - p_desde > 400 then
    raise exception 'El rango de fechas no es válido (máximo 400 días).';
  end if;
  select * into v_n from public.nodos where id = p_nodo;
  select count(*), string_agg(public._nombre_mes(v.ejercicio, v.periodo), ', ' order by v.ejercicio, v.periodo)
  into v_validados, v_meses
  from public.validaciones v
  join public.nodos vn on vn.id = v.nodo_id
  where v_n.ruta <@ vn.ruta and v.estamento_id = p_estamento
    and make_date(v.ejercicio, v.periodo, 1) between date_trunc('month', p_desde)::date and p_hasta;
  if v_validados > 0 then
    raise exception '% ya %: no se genera sobre un mes validado.', public._mayuscula(v_meses),
      case when v_validados = 1 then 'está validado' else 'están validados' end;
  end if;
  delete from public.turnos t
  where t.nodo_id = p_nodo and t.estamento_id = p_estamento
    and t.estado = 'borrador' and t.origen = 'generador' and t.persona_id is null and t.turno_origen_id is null
    and (t.inicio at time zone v_n.zona_horaria)::date between p_desde and p_hasta;
  v_fijos := public.materializar_fijos(p_nodo, p_estamento, p_desde, p_hasta);
  v_ciclos := public.materializar_ciclos(p_nodo, p_estamento, p_desde, p_hasta);
  insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado, origen)
  select v_n.entidad_id, p_nodo, p_estamento, c.tipo_turno_id, null,
         (c.fecha + c.inicio_local) at time zone v_n.zona_horaria,
         (c.fecha + c.inicio_local + make_interval(mins => c.minutos)) at time zone v_n.zona_horaria,
         'borrador', 'generador'
  from public._cobertura_rango(p_nodo, p_estamento, p_desde, p_hasta, array['borrador', 'publicado', 'realizado']) c
  cross join lateral generate_series(1, c.requeridas - c.ocupados - c.sin_cubrir) g
  where c.requeridas > c.ocupados + c.sin_cubrir;
  get diagnostics v_huecos = row_count;
  return jsonb_build_object('fijos', v_fijos, 'secuencias', v_ciclos, 'sin_cubrir', v_huecos);
end
$$;

-- Quita la propuesta de un mes sin validar para generarla de nuevo: los turnos del
-- mes que aún no empezaron. Los borradores se borran y los publicados se anulan (el
-- registro sigue). Sin avisos: un mes sin validar todavía es una propuesta. Las
-- ofertas abiertas de esos turnos se anulan. Con un cambio pendiente sobre alguno no
-- se quita nada: primero se resuelve. Devuelve cuántos turnos salieron.
create or replace function public.eliminar_propuesta(p_nodo uuid, p_estamento uuid, p_ejercicio integer, p_periodo integer)
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_n public.nodos;
  v_mes text := public._nombre_mes(p_ejercicio, p_periodo);
  v_ids uuid[];
  v_total integer;
  v_pendientes integer;
begin
  if not public.puede('gestionar', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para gestionar este cuadrante.';
  end if;
  select * into v_n from public.nodos where id = p_nodo;
  if exists (
    select 1 from public.validaciones v
    join public.nodos vn on vn.id = v.nodo_id
    where v_n.ruta <@ vn.ruta and v.estamento_id = p_estamento
      and v.ejercicio = p_ejercicio and v.periodo = p_periodo) then
    raise exception '% está validado: hay que quitar la validación antes de eliminar la propuesta.', public._mayuscula(v_mes);
  end if;
  select coalesce(array_agg(t.id), '{}'), count(distinct coalesce(t.turno_origen_id, t.id))
  into v_ids, v_total
  from public.turnos t
  where t.nodo_id = p_nodo and t.estamento_id = p_estamento
    and t.estado in ('borrador', 'publicado')
    and t.inicio > now()
    and extract(year from t.inicio at time zone v_n.zona_horaria) = p_ejercicio
    and extract(month from t.inicio at time zone v_n.zona_horaria) = p_periodo;
  perform 1 from public.turnos where id = any (v_ids) order by id for update;
  select count(distinct s.id) into v_pendientes
  from public.partes pa
  join public.solicitudes s on s.id = pa.solicitud_id
  where pa.turno_id = any (v_ids) and s.estado in ('pendiente_colega', 'pendiente_jefe');
  if v_pendientes > 0 then
    raise exception '% sobre turnos de %: resuélvelos antes de eliminar la propuesta.',
      case when v_pendientes = 1 then 'Hay un cambio pendiente' else 'Hay ' || v_pendientes || ' cambios pendientes' end, v_mes;
  end if;
  update public.ofertas set estado = 'anulada' where estado = 'abierta' and turno_id = any (v_ids);
  update public.turnos t set estado = 'anulado' where t.id = any (v_ids) and t.estado = 'publicado';
  delete from public.turnos t where t.id = any (v_ids) and t.estado = 'borrador' and t.turno_origen_id is not null;
  delete from public.turnos t where t.id = any (v_ids) and t.estado = 'borrador'
    and not exists (select 1 from public.turnos x where x.turno_origen_id = t.id);
  -- Un turno por tramos se va con sus tramos: se borra si ya no le queda ninguno y
  -- se anula si los que le quedan están anulados.
  delete from public.turnos t
  where t.nodo_id = p_nodo and t.estamento_id = p_estamento and t.estado = 'fraccionado' and t.inicio > now()
    and extract(year from t.inicio at time zone v_n.zona_horaria) = p_ejercicio
    and extract(month from t.inicio at time zone v_n.zona_horaria) = p_periodo
    and not exists (select 1 from public.turnos x where x.turno_origen_id = t.id);
  update public.turnos t set estado = 'anulado'
  where t.nodo_id = p_nodo and t.estamento_id = p_estamento and t.estado = 'fraccionado' and t.inicio > now()
    and extract(year from t.inicio at time zone v_n.zona_horaria) = p_ejercicio
    and extract(month from t.inicio at time zone v_n.zona_horaria) = p_periodo
    and not exists (select 1 from public.turnos x where x.turno_origen_id = t.id and x.estado in ('borrador', 'publicado', 'realizado'));
  return v_total;
end
$$;

revoke all on function public.eliminar_propuesta(uuid, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.eliminar_propuesta(uuid, uuid, integer, integer) to authenticated;
