-- Importar la planilla de una unidad (S12): aplica en una transacción lo que el jefe revisó.
--
-- p_dias trae solo los días que se toman de la planilla: los nuevos y los distintos en los que
-- se eligió la planilla. Cada día va con todos sus turnos tal como deben quedar:
--   [{"fecha": "2026-12-01", "turnos": [{"tipo_turno_id": "…", "tramos": [
--       {"persona_id": "…" | null, "inicio": "09:00", "fin": "09:00"}]}]}]
-- Los tramos de un turno van seguidos: el primero empieza ese día a su hora y cada uno acaba a
-- su hora de fin, el mismo día o el siguiente si esa hora ya pasó.
--
-- Lo que ya está igual no se toca. Lo que sobra se borra si es borrador o se anula con aviso si
-- estaba publicado o realizado. Lo que falta entra en borrador o, si el día ya estaba publicado,
-- publicado y con aviso a quien le toca. Una guardia partida entra por tramos: el turno entero
-- queda como fraccionado y cada tramo apunta a él, como hace fraccionar_turno. Primero se quita
-- lo que sobra en todos los días y después se pone lo que falta, para que una guardia que pasa
-- de un día a otro no choque consigo misma.
--
-- Guarda el formato de la planilla y los nombres elegidos (nombres_planilla). No frena por
-- cobertura ni por reglas: devuelve los avisos de cobertura de los días importados, que se
-- arreglan en el cuadrante antes de publicar (publicar_turnos sí aplica las reglas y el tope).

create or replace function public.importar_turnos(
  p_nodo uuid, p_estamento uuid, p_dias jsonb,
  p_formato jsonb default null, p_nombres jsonb default '[]')
returns jsonb
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_entidad uuid;
  v_zona text;
  v_formato uuid;
  v_dia jsonb;
  v_fecha date;
  v_fechas date[] := '{}';
  v_turno jsonb;
  v_tramo jsonb;
  v_i integer;
  v_inicio timestamptz;
  v_fin timestamptz;
  v_hora_fin time;
  v_local timestamp;
  v_firma text;
  v_nuevos jsonb := '[]';
  v_quitar uuid[] := '{}';
  v_publicados date[] := '{}';
  v_e record;
  v_k integer;
  v_estado text;
  v_padre uuid;
  v_persona uuid;
  v_id uuid;
  v_ids uuid[];
  v_borrados integer := 0;
  v_anulados integer := 0;
  v_creados integer := 0;
  v_avisos text[] := '{}';
  v_avisados uuid[] := '{}';
  v_cobertura jsonb;
begin
  if not public.puede('gestionar', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para importar turnos en este cuadrante.';
  end if;
  select n.entidad_id, n.zona_horaria into v_entidad, v_zona from public.nodos n where n.id = p_nodo;
  if p_dias is null or jsonb_typeof(p_dias) <> 'array' then
    raise exception 'Faltan los días que se importan.';
  end if;
  if jsonb_array_length(p_dias) > 400 then
    raise exception 'Son demasiados días de una vez (como mucho, 400).';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_dias) d
    group by d ->> 'fecha' having count(*) > 1) then
    raise exception 'Un día viene dos veces en la importación.';
  end if;

  -- El formato y los nombres de la planilla.
  if p_formato is not null then
    insert into public.formatos_planilla (entidad_id, nodo_id, estamento_id, definicion)
    values (v_entidad, p_nodo, p_estamento, p_formato)
    on conflict (nodo_id, estamento_id) do update set definicion = excluded.definicion
    returning id into v_formato;
  else
    select f.id into v_formato from public.formatos_planilla f
    where f.nodo_id = p_nodo and f.estamento_id = p_estamento;
  end if;
  if p_nombres is not null and jsonb_typeof(p_nombres) = 'array' and jsonb_array_length(p_nombres) > 0 then
    if v_formato is null then
      raise exception 'Para guardar cómo llama la planilla a cada persona hace falta su formato.';
    end if;
    insert into public.nombres_planilla (entidad_id, formato_id, texto, persona_id)
    select v_entidad, v_formato, btrim(e ->> 'texto'), (e ->> 'persona_id')::uuid
    from jsonb_array_elements(p_nombres) e
    on conflict (formato_id, (lower(btrim(texto)))) do update set persona_id = excluded.persona_id;
  end if;

  -- Fase 1: qué sobra en cada día y qué falta.
  create temp table if not exists _imp_existentes (
    puesto uuid, firma text, estado text, usado boolean) on commit drop;
  for v_dia in select value from jsonb_array_elements(p_dias) order by value ->> 'fecha' loop
    v_fecha := (v_dia ->> 'fecha')::date;
    if v_fecha is null then
      raise exception 'Cada día necesita su fecha.';
    end if;
    v_fechas := v_fechas || v_fecha;

    -- Los turnos vivos del día, por la fecha de su puesto (un tramo cuenta en el día de su turno).
    perform 1 from public.turnos t
    left join public.turnos o on o.id = t.turno_origen_id
    where t.nodo_id = p_nodo and t.estamento_id = p_estamento
      and t.estado in ('borrador', 'publicado', 'realizado')
      and t.inicio >= v_fecha::timestamp at time zone v_zona
      and t.inicio < (v_fecha + 3)::timestamp at time zone v_zona
      and (coalesce(o.inicio, t.inicio) at time zone v_zona)::date = v_fecha
    for update of t;

    truncate pg_temp._imp_existentes;
    insert into pg_temp._imp_existentes
    select x.puesto,
           x.tipo::text || '|' || string_agg(
             coalesce(x.persona_id::text, '-') || '@' || to_char(x.inicio at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI')
             || '/' || to_char(x.fin at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI'), ';' order by x.inicio),
           case when bool_or(x.estado <> 'borrador') then 'publicado' else 'borrador' end,
           false
    from (
      select t.id, t.persona_id, t.inicio, t.fin, t.estado,
             coalesce(t.turno_origen_id, t.id) as puesto,
             coalesce(o.tipo_turno_id, t.tipo_turno_id) as tipo
      from public.turnos t
      left join public.turnos o on o.id = t.turno_origen_id
      where t.nodo_id = p_nodo and t.estamento_id = p_estamento
        and t.estado in ('borrador', 'publicado', 'realizado')
        and t.inicio >= v_fecha::timestamp at time zone v_zona
        and t.inicio < (v_fecha + 3)::timestamp at time zone v_zona
        and (coalesce(o.inicio, t.inicio) at time zone v_zona)::date = v_fecha
    ) x
    group by x.puesto, x.tipo;

    if exists (select 1 from pg_temp._imp_existentes where estado = 'publicado') then
      v_publicados := v_publicados || v_fecha;
    end if;

    -- Cada turno de la planilla, con sus tramos ya en horas absolutas.
    for v_turno in select value from jsonb_array_elements(coalesce(v_dia -> 'turnos', '[]')) loop
      if jsonb_typeof(v_turno -> 'tramos') <> 'array' or jsonb_array_length(v_turno -> 'tramos') = 0 then
        raise exception 'El % hay un turno sin tramos.', to_char(v_fecha, 'DD/MM/YYYY');
      end if;
      v_inicio := null;
      v_firma := (v_turno ->> 'tipo_turno_id');
      v_k := 0;
      for v_tramo in select value from jsonb_array_elements(v_turno -> 'tramos') loop
        if v_inicio is null then
          v_inicio := (v_fecha + (v_tramo ->> 'inicio')::time) at time zone v_zona;
        elsif (v_inicio at time zone v_zona)::time <> (v_tramo ->> 'inicio')::time then
          raise exception 'El % los tramos de un turno no van seguidos.', to_char(v_fecha, 'DD/MM/YYYY');
        end if;
        v_hora_fin := (v_tramo ->> 'fin')::time;
        v_local := (v_inicio at time zone v_zona)::date + v_hora_fin;
        if v_local <= (v_inicio at time zone v_zona) then
          v_local := v_local + interval '1 day';
        end if;
        v_fin := v_local at time zone v_zona;
        v_firma := v_firma || case when v_k = 0 then '|' else ';' end
          || coalesce(nullif(v_tramo ->> 'persona_id', ''), '-') || '@'
          || to_char(v_inicio at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI') || '/'
          || to_char(v_fin at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI');
        v_turno := jsonb_set(v_turno, array['tramos', v_k::text], v_tramo
          || jsonb_build_object('desde', v_inicio, 'hasta', v_fin));
        v_inicio := v_fin;
        v_k := v_k + 1;
      end loop;

      -- ¿Ya está igual? Se usa (cada turno de Relevo empareja con uno solo de la planilla).
      update pg_temp._imp_existentes e set usado = true
      where e.ctid = (select e2.ctid from pg_temp._imp_existentes e2 where e2.firma = v_firma and not e2.usado limit 1);
      if not found then
        v_nuevos := v_nuevos || jsonb_build_array(v_turno || jsonb_build_object(
          'fecha', v_fecha,
          'publicado', v_fecha = any (v_publicados)));
      end if;
    end loop;

    -- Lo que Relevo tiene ese día y la planilla no pone.
    for v_e in select * from pg_temp._imp_existentes where not usado loop
      v_quitar := v_quitar || v_e.puesto;
    end loop;
  end loop;

  -- Fase 2: quitar lo que sobra.
  for v_e in
    select t.id as puesto, t.estado, t.persona_id,
           coalesce((select array_agg(h.id) from public.turnos h
                     where h.turno_origen_id = t.id and h.estado in ('borrador', 'publicado', 'realizado')), '{}') as tramos
    from public.turnos t where t.id = any (v_quitar)
  loop
    v_ids := case when cardinality(v_e.tramos) > 0 then v_e.tramos else array[v_e.puesto] end;
    if exists (select 1 from public.turnos t where t.id = any (v_ids) and t.estado <> 'borrador') then
      begin
        perform public._sin_pendientes(v_ids);
      exception when raise_exception then
        raise exception 'El % hay una solicitud pendiente sobre un turno que cambiaría. Resuélvela antes de importar ese día.',
          (select to_char((min(t.inicio) at time zone v_zona)::date, 'DD/MM/YYYY') from public.turnos t where t.id = any (v_ids));
      end;
      for v_id in select unnest(v_ids) loop
        select t.persona_id into v_persona from public.turnos t where t.id = v_id;
        if v_persona is not null then
          v_avisos := v_avisos || format('%s|Ya no tienes el %s.', v_persona, public._describir_turno(v_id));
        end if;
        update public.turnos set estado = 'anulado' where id = v_id;
      end loop;
      v_anulados := v_anulados + 1;
    else
      delete from public.turnos t where t.id = any (v_ids || v_e.puesto);
      v_borrados := v_borrados + 1;
    end if;
  end loop;

  -- Fase 3: poner lo que falta.
  for v_turno in select value from jsonb_array_elements(v_nuevos) loop
    v_fecha := (v_turno ->> 'fecha')::date;
    v_estado := case when (v_turno ->> 'publicado')::boolean then 'publicado' else 'borrador' end;
    begin
      if jsonb_array_length(v_turno -> 'tramos') = 1 then
        v_tramo := v_turno -> 'tramos' -> 0;
        insert into public.turnos (
          entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, persona_publicada_id,
          inicio, fin, estado, origen, publicado_en)
        values (
          v_entidad, p_nodo, p_estamento, (v_turno ->> 'tipo_turno_id')::uuid,
          nullif(v_tramo ->> 'persona_id', '')::uuid,
          case when v_estado = 'publicado' then nullif(v_tramo ->> 'persona_id', '')::uuid end,
          (v_tramo ->> 'desde')::timestamptz, (v_tramo ->> 'hasta')::timestamptz,
          v_estado, 'manual', case when v_estado = 'publicado' then now() end)
        returning id into v_id;
        v_ids := array[v_id];
      else
        insert into public.turnos (
          entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id,
          inicio, fin, estado, origen, publicado_en)
        values (
          v_entidad, p_nodo, p_estamento, (v_turno ->> 'tipo_turno_id')::uuid, null,
          (v_turno -> 'tramos' -> 0 ->> 'desde')::timestamptz,
          (v_turno -> 'tramos' -> (jsonb_array_length(v_turno -> 'tramos') - 1) ->> 'hasta')::timestamptz,
          'fraccionado', 'manual', case when v_estado = 'publicado' then now() end)
        returning id into v_padre;
        v_ids := '{}';
        for v_tramo in select value from jsonb_array_elements(v_turno -> 'tramos') loop
          insert into public.turnos (
            entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, persona_publicada_id,
            inicio, fin, estado, origen, turno_origen_id, publicado_en)
          values (
            v_entidad, p_nodo, p_estamento, (v_turno ->> 'tipo_turno_id')::uuid,
            nullif(v_tramo ->> 'persona_id', '')::uuid,
            case when v_estado = 'publicado' then nullif(v_tramo ->> 'persona_id', '')::uuid end,
            (v_tramo ->> 'desde')::timestamptz, (v_tramo ->> 'hasta')::timestamptz,
            v_estado, 'manual', v_padre, case when v_estado = 'publicado' then now() end)
          returning id into v_id;
          v_ids := v_ids || v_id;
        end loop;
      end if;
    exception when exclusion_violation then
      raise exception using
        message = format('El %s una misma persona queda con dos turnos que se cruzan. Revisa ese día en la planilla.',
          to_char(v_fecha, 'DD/MM/YYYY')),
        detail = sqlerrm;
    end;
    v_creados := v_creados + 1;
    if v_estado = 'publicado' then
      for v_id in select unnest(v_ids) loop
        select t.persona_id into v_persona from public.turnos t where t.id = v_id;
        if v_persona is not null then
          v_avisos := v_avisos || format('%s|Tienes un %s.', v_persona, public._describir_turno(v_id));
        end if;
      end loop;
    end if;
  end loop;

  -- Un aviso por persona con todo lo que le cambió en lo ya publicado.
  for v_e in
    select split_part(a, '|', 1)::uuid as persona, string_agg(substr(a, strpos(a, '|') + 1), ' ') as texto
    from unnest(v_avisos) a group by 1
  loop
    perform public._avisar(array[v_e.persona], 'cuadrante', 'Cambios en el cuadrante publicado',
      'La planilla importada cambió lo publicado. ' || v_e.texto, '/mi-horario');
    v_avisados := v_avisados || v_e.persona;
  end loop;

  -- La cobertura de los días importados, sin frenar.
  if cardinality(v_fechas) > 0 then
    select coalesce(jsonb_agg(jsonb_build_object(
             'fecha', r.fecha, 'tipo_turno_id', r.tipo_turno_id, 'sigla', tt.sigla,
             'falta', greatest(coalesce(r.requeridas, 0) - r.cubiertas, 0),
             'de_mas', case when r.tope is null then 0 else greatest(r.ocupados - r.tope - r.justificados, 0) end)
             order by r.fecha, r.inicio_local, r.minutos), '[]')
    into v_cobertura
    from public._cobertura_rango(p_nodo, p_estamento, (select min(f) from unnest(v_fechas) f),
           (select max(f) from unnest(v_fechas) f), array['borrador', 'publicado', 'realizado']) r
    join public.tipos_turno tt on tt.id = r.tipo_turno_id
    where r.fecha = any (v_fechas)
      and (greatest(coalesce(r.requeridas, 0) - r.cubiertas, 0) > 0
           or (r.tope is not null and r.ocupados - r.tope - r.justificados > 0));
  end if;

  return jsonb_build_object(
    'dias', cardinality(v_fechas),
    'creados', v_creados,
    'borrados', v_borrados,
    'anulados', v_anulados,
    'avisados', cardinality(v_avisados),
    'cobertura', coalesce(v_cobertura, '[]'));
end
$$;

comment on function public.importar_turnos(uuid, uuid, jsonb, jsonb, jsonb) is
  'Aplica una importación revisada de la planilla (S12): crea lo nuevo en borrador, cambia los días que se toman de la planilla (con aviso si estaban publicados) y guarda el formato y los nombres. Devuelve cuántos turnos creó, borró y anuló, y los avisos de cobertura de esos días.';

revoke all on function public.importar_turnos(uuid, uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.importar_turnos(uuid, uuid, jsonb, jsonb, jsonb) to authenticated;
