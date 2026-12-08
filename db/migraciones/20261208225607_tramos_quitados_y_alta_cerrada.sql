-- Los tramos quitados y el alta cerrada (lote 1 de la revisión del 8 de diciembre de 2026).
--
-- 1. Un turno por tramos al que le quitan todos los tramos deja libre su día. Un solo
--    cierre del original (_cerrar_original) para quitar_turno, importar_turnos y
--    eliminar_propuesta: si no le queda ningún tramo se borra, y si todos están anulados
--    se anula. Las secuencias y los fijos cuentan los puestos vivos igual que la
--    cobertura (_puestos).
-- 2. crear_entidad solo con la clave de servicio y con el correo del administrador, cuya
--    cuenta se une a su ficha al entrar. hook_antes_de_crear_usuario deja crear una cuenta
--    solo a un correo dado de alta; se activa en el panel de Supabase.
-- 3. Lo que ponen los turnos fijos lleva origen fijo. Fuera anular_turno, que no usaba
--    ninguna pantalla.

-- Alta de una organización: la entidad, su nodo raíz y su administrador, con el
-- correo con que va a entrar. Solo la llama el servidor, con la clave de
-- servicio: desde la app nadie abre una organización. El administrador queda
-- dado de alta como cualquier otra persona, y su cuenta se une a esa ficha la
-- primera vez que entra (vincular_cuenta). El árbol, los estamentos y los tipos
-- de turno se configuran después.
create or replace function public.crear_entidad(
  p_nombre text, p_zona_horaria text, p_nodo_raiz text, p_tipo_raiz text,
  p_admin_nombre text, p_admin_apellidos text, p_admin_correo text)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_entidad uuid;
  v_nodo uuid;
  v_persona uuid;
begin
  if nullif(btrim(p_admin_correo), '') is null then
    raise exception 'Falta el correo del administrador.';
  end if;
  insert into public.entidades (nombre) values (btrim(p_nombre)) returning id into v_entidad;
  insert into public.nodos (entidad_id, nombre, tipo, zona_horaria)
  values (v_entidad, btrim(p_nodo_raiz), coalesce(nullif(btrim(p_tipo_raiz), ''), 'centro'), p_zona_horaria)
  returning id into v_nodo;
  insert into public.personas (entidad_id, nombre, apellidos)
  values (v_entidad, btrim(p_admin_nombre), btrim(p_admin_apellidos))
  returning id into v_persona;
  insert into public.correos (entidad_id, persona_id, correo) values (v_entidad, v_persona, lower(btrim(p_admin_correo)));
  insert into public.cargos (entidad_id, persona_id, nodo_id, rol) values (v_entidad, v_persona, v_nodo, 'administrador');
  return v_entidad;
end
$$;

-- Supabase Auth la llama antes de crear una cuenta (hook «Before User Created»,
-- que se activa en el panel del proyecto). Solo se crea la cuenta de un correo
-- dado de alta en alguna organización; a cualquier otro se le responde con un
-- error y no se crea nada. Las cuentas que ya existen no pasan por aquí.
create or replace function public.hook_antes_de_crear_usuario(event jsonb)
returns jsonb
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select case
    when exists (
      select 1 from public.correos c
      where lower(c.correo) = lower(btrim(event -> 'user' ->> 'email')))
    then '{}'::jsonb
    else jsonb_build_object('error', jsonb_build_object(
      'http_code', 403,
      'message', 'Este correo no está dado de alta en Relevo. Pide a quien organiza los turnos de tu unidad que te dé de alta.'))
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
        where a.persona_id = v_f.persona_id and a.estado = 'aprobada' and a.inicio < v_pf and a.fin > v_pi) then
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
  -- Un turno por tramos se va con sus tramos.
  perform public._cerrar_original(t.id)
  from public.turnos t
  where t.nodo_id = p_nodo and t.estamento_id = p_estamento and t.estado = 'fraccionado' and t.inicio > now()
    and extract(year from t.inicio at time zone v_n.zona_horaria) = p_ejercicio
    and extract(month from t.inicio at time zone v_n.zona_horaria) = p_periodo;
  return v_total;
end
$$;

-- Cierra el original de un turno por tramos cuando le quitan los tramos: sin
-- ninguno, se borra; si los que le quedan están todos anulados, se anula. Si le
-- queda alguno vivo, sigue como está. Lo llaman quitar_turno, importar_turnos y
-- eliminar_propuesta, para que un puesto quitado no siga ocupando su día.
create or replace function public._cerrar_original(p_original uuid)
returns void
language sql security definer
set search_path = public, extensions, pg_temp
as $$
  delete from public.turnos t
  where t.id = p_original and t.estado = 'fraccionado'
    and not exists (select 1 from public.turnos x where x.turno_origen_id = t.id);
  update public.turnos t set estado = 'anulado'
  where t.id = p_original and t.estado = 'fraccionado'
    and not exists (select 1 from public.turnos x
                    where x.turno_origen_id = t.id and x.estado in ('borrador', 'publicado', 'realizado'));
$$;

-- Quitar un turno del cuadrante, entero aunque vaya por tramos. Lo que está en
-- borrador se borra; lo publicado se anula y se avisa a quien lo tenía. Si estaba
-- libre en Turnos libres, deja de estarlo. Lo que ya está hecho no se quita.
-- Devuelve cuántos turnos o tramos quitó.
create or replace function public.quitar_turno(p_turno uuid)
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_t public.turnos;
  v_origen uuid;
  v_r public.turnos;
  v_n integer := 0;
  v_borrados integer;
begin
  select * into v_t from public.turnos where id = p_turno;
  if not found or not public.puede('gestionar', v_t.nodo_id, v_t.estamento_id) then
    raise exception 'No tienes permiso para quitar este turno.';
  end if;
  v_origen := coalesce(v_t.turno_origen_id, v_t.id);
  perform 1 from public.turnos where id = v_origen or turno_origen_id = v_origen order by id for update;
  if exists (select 1 from public.turnos where (id = v_origen or turno_origen_id = v_origen) and estado = 'realizado') then
    raise exception 'Este turno, o parte de él, ya está hecho: no se quita.';
  end if;
  if not exists (select 1 from public.turnos where (id = v_origen or turno_origen_id = v_origen) and estado in ('borrador', 'publicado')) then
    raise exception 'Ese turno ya no está en el cuadrante.';
  end if;
  update public.ofertas set estado = 'anulada'
  where estado = 'abierta'
    and turno_id in (select id from public.turnos where id = v_origen or turno_origen_id = v_origen);
  for v_r in
    select * from public.turnos
    where (id = v_origen or turno_origen_id = v_origen) and estado = 'publicado'
    order by inicio
  loop
    update public.turnos set estado = 'anulado' where id = v_r.id;
    if v_r.persona_id is not null then
      perform public._avisar(array[v_r.persona_id], 'turno', 'Se quitó un turno',
        format('Ya no tienes el %s: se quitó del cuadrante.', public._describir_turno(v_r.id)), '/mi-horario');
    end if;
    v_n := v_n + 1;
  end loop;
  delete from public.turnos where turno_origen_id = v_origen and estado = 'borrador';
  get diagnostics v_borrados = row_count;
  v_n := v_n + v_borrados;
  delete from public.turnos t where t.id = v_origen and t.estado = 'borrador'
    and not exists (select 1 from public.turnos x where x.turno_origen_id = t.id);
  get diagnostics v_borrados = row_count;
  v_n := v_n + v_borrados;
  perform public._cerrar_original(v_origen);
  return v_n;
end
$$;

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
      perform public._cerrar_original(v_e.puesto);
      v_anulados := v_anulados + 1;
    else
      delete from public.turnos t where t.id = any (v_ids);
      perform public._cerrar_original(v_e.puesto);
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

alter table public.turnos
  drop constraint turnos_origen_check,
  add constraint turnos_origen_check
    check (origen in ('manual', 'ciclo', 'fijo', 'generador', 'permuta', 'traspaso', 'fraccionamiento', 'oferta', 'ajuste'));

drop function public.anular_turno(uuid);
drop function public.crear_entidad(text, text, text, text, text, text);

revoke all on function public._cerrar_original(uuid) from public, anon, authenticated;
revoke all on function public.crear_entidad(text, text, text, text, text, text, text) from public, anon, authenticated;
revoke all on function public.hook_antes_de_crear_usuario(jsonb) from public, anon, authenticated;
grant execute on function public.crear_entidad(text, text, text, text, text, text, text) to service_role;
grant execute on function public.hook_antes_de_crear_usuario(jsonb) to supabase_auth_admin;
