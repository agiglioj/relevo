
-- Cuando ya aceptaron todos: al jefe si la unidad lo pide; si no, se aplica.
-- Una regla relativa manda la solicitud al jefe; una absoluta la rechaza.
create or replace function public._pasar_al_jefe(p_solicitud uuid)
returns text
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_s public.solicitudes;
  v_aj public.ajustes;
  v_pide boolean;
  v_inicio timestamptz;
begin
  select * into v_s from public.solicitudes where id = p_solicitud for update;
  v_aj := public.ajustes_de(v_s.nodo_id);
  v_pide := case v_s.tipo
    when 'permuta' then v_aj.jefe_aprueba_permuta
    when 'traspaso' then v_aj.jefe_aprueba_traspaso
    when 'fraccionamiento' then v_aj.jefe_aprueba_fraccionamiento
    else v_aj.jefe_aprueba_horas end;
  select min(pa.inicio) into v_inicio from public.partes pa where pa.solicitud_id = p_solicitud;

  if not v_pide then
    begin
      perform public._aplicar_solicitud(p_solicitud, false, null);
      perform public._avisar(public._participantes(p_solicitud), 'solicitud', 'Cambio confirmado',
        format('Quedó confirmada la %s.', public._nombre_tipo(v_s.tipo)), '/solicitudes/' || p_solicitud);
      return 'aprobada';
    exception
      when sqlstate 'RG001' then
        update public.solicitudes set estado = 'rechazada', resuelta_en = now(), motivo = sqlerrm where id = p_solicitud;
        perform public._avisar(public._participantes(p_solicitud), 'solicitud', 'Cambio rechazado por una regla',
          sqlerrm, '/solicitudes/' || p_solicitud);
        return 'rechazada';
      when sqlstate 'RG002' then
        update public.solicitudes set motivo = sqlerrm where id = p_solicitud;
      when others then
        update public.solicitudes set estado = 'rechazada', resuelta_en = now(), motivo = sqlerrm where id = p_solicitud;
        perform public._avisar(public._participantes(p_solicitud), 'solicitud', 'No se pudo hacer el cambio',
          sqlerrm, '/solicitudes/' || p_solicitud);
        return 'rechazada';
    end;
  end if;

  update public.solicitudes
  set estado = 'pendiente_jefe',
      caduca_en = case when v_s.tipo = 'horas' then null else v_inicio end
  where id = p_solicitud;
  perform public._avisar(public._gestores(v_s.nodo_id, v_s.estamento_id), 'por_aprobar', 'Cambio pendiente de aprobar',
    format('%s pide una %s.', public._nombre(v_s.solicitante_id), public._nombre_tipo(v_s.tipo)),
    '/aprobaciones/' || p_solicitud);
  return 'pendiente_jefe';
end
$$;

-- Respuesta del colega o de cada receptor de un tramo.
create or replace function public.responder_solicitud(p_solicitud uuid, p_acepta boolean, p_mensaje text default null)
returns text
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_s public.solicitudes;
  v_yo uuid;
  v_n integer;
begin
  select * into v_s from public.solicitudes where id = p_solicitud for update;
  if not found then
    raise exception 'No encuentro esa solicitud.';
  end if;
  v_yo := public.mi_persona(v_s.entidad_id);
  if v_s.estado <> 'pendiente_colega' then
    raise exception 'Esta solicitud ya no espera respuesta.';
  end if;
  if v_s.caduca_en is not null and v_s.caduca_en <= now() then
    update public.solicitudes set estado = 'caducada', resuelta_en = now() where id = p_solicitud;
    return 'caducada';
  end if;
  update public.partes
  set aceptada_en = case when p_acepta then now() end,
      rechazada_en = case when not p_acepta then now() end
  where solicitud_id = p_solicitud
    and v_yo in (cede_id, recibe_id)
    and v_yo <> v_s.solicitante_id
    and aceptada_en is null and rechazada_en is null;
  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception 'No tienes nada que responder en esta solicitud.';
  end if;

  if not p_acepta then
    update public.solicitudes
    set estado = 'rechazada', resuelta_en = now(), resuelta_por = v_yo, motivo = nullif(btrim(p_mensaje), '')
    where id = p_solicitud;
    perform public._avisar(array[v_s.solicitante_id], 'solicitud', 'Cambio rechazado',
      format('%s no aceptó tu %s.', public._nombre(v_yo), public._nombre_tipo(v_s.tipo)),
      '/solicitudes/' || p_solicitud);
    return 'rechazada';
  end if;

  if exists (select 1 from public.partes where solicitud_id = p_solicitud and aceptada_en is null) then
    return 'pendiente_colega';
  end if;
  return public._pasar_al_jefe(p_solicitud);
end
$$;

-- Decisión del jefe o coordinador. Con una regla relativa incumplida hay que
-- pasar p_forzar y un motivo; con una absoluta no se puede.
create or replace function public.resolver_solicitud(
  p_solicitud uuid, p_aprueba boolean, p_motivo text default null, p_forzar boolean default false)
returns text
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_s public.solicitudes;
  v_yo uuid;
begin
  select * into v_s from public.solicitudes where id = p_solicitud for update;
  if not found then
    raise exception 'No encuentro esa solicitud.';
  end if;
  if not public.puede('gestionar', v_s.nodo_id, v_s.estamento_id) then
    raise exception 'No tienes permiso para aprobar esta solicitud.';
  end if;
  if v_s.estado <> 'pendiente_jefe' then
    raise exception 'Esta solicitud no espera aprobación.';
  end if;
  v_yo := public.mi_persona(v_s.entidad_id);

  if not p_aprueba then
    update public.solicitudes
    set estado = 'rechazada', resuelta_en = now(), resuelta_por = v_yo, motivo = nullif(btrim(p_motivo), '')
    where id = p_solicitud;
    perform public._avisar(public._participantes(p_solicitud), 'solicitud', 'Cambio no aprobado',
      format('No se aprobó la %s.', public._nombre_tipo(v_s.tipo)), '/solicitudes/' || p_solicitud);
    return 'rechazada';
  end if;

  perform public._aplicar_solicitud(p_solicitud, p_forzar, p_motivo);
  update public.solicitudes set resuelta_por = v_yo where id = p_solicitud;
  perform public._avisar(public._participantes(p_solicitud), 'solicitud', 'Cambio aprobado',
    format('Se aprobó la %s.', public._nombre_tipo(v_s.tipo)), '/solicitudes/' || p_solicitud);
  return 'aprobada';
end
$$;

create or replace function public.cancelar_solicitud(p_solicitud uuid)
returns void
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_s public.solicitudes;
begin
  select * into v_s from public.solicitudes where id = p_solicitud for update;
  if not found or v_s.solicitante_id is distinct from public.mi_persona(v_s.entidad_id) then
    raise exception 'Solo quien pidió el cambio puede cancelarlo.';
  end if;
  if v_s.estado not in ('pendiente_colega', 'pendiente_jefe') then
    raise exception 'Esta solicitud ya está resuelta.';
  end if;
  update public.solicitudes set estado = 'cancelada', resuelta_en = now() where id = p_solicitud;
  perform public._avisar(array_remove(public._participantes(p_solicitud), v_s.solicitante_id), 'solicitud',
    'Cambio cancelado', format('%s canceló la %s.', public._nombre(v_s.solicitante_id), public._nombre_tipo(v_s.tipo)),
    '/solicitudes/' || p_solicitud);
end
$$;

-- Qué reglas se incumplirían si se aprobara, sin aplicar nada.
create or replace function public.simular_solicitud(p_solicitud uuid)
returns jsonb
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_res jsonb := '[]';
begin
  if not public._puedo_ver_solicitud(p_solicitud) then
    raise exception 'No puedes ver esta solicitud.';
  end if;
  begin
    select coalesce(jsonb_agg(to_jsonb(e)), '[]') into v_res
    from public._evaluar(public._cambios_solicitud(p_solicitud)) e;
    raise exception using errcode = 'SIM01';
  exception
    when sqlstate 'SIM01' then null;
    when others then
      v_res := jsonb_build_array(jsonb_build_object('dureza', 'error', 'detalle', sqlerrm));
  end;
  return v_res;
end
$$;

-- Fraccionamiento directo por el jefe (por ejemplo, desde qué hora entra el
-- reemplazo). Un tramo sin persona queda sin cubrir.
create or replace function public.fraccionar_turno(
  p_turno uuid, p_tramos jsonb, p_forzar boolean default false, p_motivo text default null)
returns uuid[]
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_t public.turnos;
  v_tramos jsonb;
  v_tramo jsonb;
  v_ids uuid[];
  v_personas uuid[];
begin
  select * into v_t from public.turnos where id = p_turno for update;
  if not found or not public.puede('gestionar', v_t.nodo_id, v_t.estamento_id) then
    raise exception 'No tienes permiso para cambiar este turno.';
  end if;
  v_tramos := public._validar_tramos(v_t, p_tramos, true);
  for v_tramo in select value from jsonb_array_elements(v_tramos) loop
    if nullif(v_tramo ->> 'persona_id', '') is not null
       and (v_tramo ->> 'persona_id')::uuid is distinct from v_t.persona_id
       and not public._es_integrante_de((v_tramo ->> 'persona_id')::uuid, v_t.nodo_id, v_t.estamento_id) then
      raise exception 'Una de las personas no pertenece a la unidad y estamento del turno.';
    end if;
  end loop;
  begin
    v_ids := public._fraccionar(p_turno, v_tramos);
  exception
    when exclusion_violation then
      raise exception 'Una de las personas ya tiene otro turno que se cruza con ese tramo.';
  end;
  if v_t.estado = 'publicado' then
    perform public._aplicar_reglas(v_ids, p_forzar, p_motivo);
    select coalesce(array_agg(distinct x), '{}') into v_personas
    from (select t.persona_id as x from public.turnos t where t.id = any (v_ids) and t.persona_id is not null
          union select v_t.persona_id where v_t.persona_id is not null) y;
    perform public._avisar(v_personas, 'turno', 'Cambió un turno',
      format('Se repartió por tramos el %s.', public._describir_turno(p_turno)), '/mi-horario');
  end if;
  return v_ids;
end
$$;

-- Cambio directo del jefe sobre un turno publicado o realizado.
create or replace function public.modificar_turno(
  p_turno uuid, p_persona uuid, p_inicio timestamptz, p_fin timestamptz,
  p_forzar boolean default false, p_motivo text default null)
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
  if v_t.estado not in ('publicado', 'realizado') then
    raise exception 'Este turno no se cambia por aquí: si es un borrador, edítalo en el cuadrante.';
  end if;
  if p_persona is not null and p_persona is distinct from v_t.persona_id
     and not public._es_integrante_de(p_persona, v_t.nodo_id, v_t.estamento_id) then
    raise exception 'Esa persona no pertenece a la unidad y estamento del turno.';
  end if;
  begin
    update public.turnos
    set persona_id = p_persona, inicio = coalesce(p_inicio, inicio), fin = coalesce(p_fin, fin),
        origen = case when p_persona is distinct from v_t.persona_id then 'ajuste' else origen end
    where id = p_turno;
  exception
    when exclusion_violation then
      raise exception 'Esa persona ya tiene otro turno que se cruza con ese horario.';
  end;
  perform public._aplicar_reglas(array[p_turno], p_forzar, p_motivo);
  perform public._avisar(
    array(select distinct x from unnest(array[v_t.persona_id, p_persona]) x where x is not null),
    'turno', 'Cambió un turno', format('Cambió el %s.', public._describir_turno(p_turno)), '/mi-horario');
end
$$;

create or replace function public.anular_turno(p_turno uuid)
returns void
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_t public.turnos;
begin
  select * into v_t from public.turnos where id = p_turno for update;
  if not found or not public.puede('gestionar', v_t.nodo_id, v_t.estamento_id) then
    raise exception 'No tienes permiso para anular este turno.';
  end if;
  if v_t.estado not in ('publicado', 'realizado') then
    raise exception 'Solo se anulan turnos publicados o realizados.';
  end if;
  update public.turnos set estado = 'anulado' where id = p_turno;
  if v_t.persona_id is not null then
    perform public._avisar(array[v_t.persona_id], 'turno', 'Se anuló un turno',
      format('Se anuló tu %s.', public._describir_turno(p_turno)), '/mi-horario');
  end if;
end
$$;

-- Turnos disponibles: apuntarse deja la hora exacta.
create or replace function public.apuntarse(p_oferta uuid)
returns timestamptz
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_o public.ofertas;
  v_t public.turnos;
  v_yo uuid;
  v_marca timestamptz;
begin
  select * into v_o from public.ofertas where id = p_oferta;
  if not found or v_o.estado <> 'abierta' or (v_o.cierra_en is not null and v_o.cierra_en <= now()) then
    raise exception 'Esta oferta ya no está abierta.';
  end if;
  v_yo := public.mi_persona(v_o.entidad_id);
  if v_yo is null then
    raise exception 'No perteneces a esta organización.';
  end if;
  if v_o.alcance = 'dirigida' then
    if not exists (select 1 from public.destinatarios d where d.oferta_id = p_oferta and d.persona_id = v_yo) then
      raise exception 'Esta oferta no está dirigida a ti.';
    end if;
  elsif not public._es_integrante_de(v_yo, v_o.nodo_id, v_o.estamento_id) then
    raise exception 'Esta oferta es de otra unidad o estamento.';
  end if;
  select * into v_t from public.turnos where id = v_o.turno_id;
  if v_t.persona_id = v_yo then
    raise exception 'Ese turno ya es tuyo.';
  end if;
  perform public._libre(v_yo, v_t.inicio, v_t.fin, null);

  insert into public.intereses (entidad_id, oferta_id, persona_id)
  values (v_o.entidad_id, p_oferta, v_yo)
  on conflict (oferta_id, persona_id) do update
    set estado = 'activo', marcado_en = clock_timestamp(), retirado_en = null
    where public.intereses.estado = 'retirado'
  returning marcado_en into v_marca;
  if v_marca is null then
    raise exception 'Ya estabas apuntado a esta oferta.';
  end if;

  perform public._avisar(
    array(select distinct x from unnest(array[v_o.creada_por] || public._gestores(v_o.nodo_id, v_o.estamento_id)) x),
    'interes', 'Alguien se apuntó a un turno',
    format('%s se apuntó al %s a las %s.', public._nombre(v_yo), public._describir_turno(v_t.id),
           to_char(v_marca at time zone (select zona_horaria from public.nodos where id = v_o.nodo_id), 'HH24:MI:SS')),
    '/ofertas/' || p_oferta);
  return v_marca;
end
$$;

create or replace function public.borrarse(p_oferta uuid)
returns void
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_n integer;
begin
  update public.intereses i
  set estado = 'retirado', retirado_en = now()
  where i.oferta_id = p_oferta and i.estado = 'activo'
    and i.persona_id in (select public.mis_personas());
  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception 'No estabas apuntado a esta oferta.';
  end if;
end
$$;

-- Asigna una oferta: a la persona indicada, o al primero que se apuntó.
create or replace function public.asignar_oferta(
  p_oferta uuid, p_persona uuid default null, p_forzar boolean default false, p_motivo text default null)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_o public.ofertas;
  v_t public.turnos;
  v_elegido uuid;
  v_otros uuid[];
begin
  select * into v_o from public.ofertas where id = p_oferta for update;
  if not found or not public.puede('gestionar', v_o.nodo_id, v_o.estamento_id) then
    raise exception 'No tienes permiso para asignar esta oferta.';
  end if;
  if v_o.estado <> 'abierta' then
    raise exception 'Esta oferta ya no está abierta.';
  end if;
  if p_persona is null then
    select i.persona_id into v_elegido
    from public.intereses i
    where i.oferta_id = p_oferta and i.estado = 'activo'
    order by i.marcado_en, i.id
    limit 1;
    if v_elegido is null then
      raise exception 'Nadie se ha apuntado todavía.';
    end if;
  else
    if not exists (
      select 1 from public.intereses i
      where i.oferta_id = p_oferta and i.persona_id = p_persona and i.estado = 'activo') then
      raise exception 'Esa persona no está apuntada a esta oferta.';
    end if;
    v_elegido := p_persona;
  end if;

  select * into v_t from public.turnos where id = v_o.turno_id for update;
  if v_t.estado <> 'publicado' then
    raise exception 'El turno ya no está publicado.';
  end if;
  if v_t.persona_id is not null and v_t.persona_id <> v_o.creada_por then
    raise exception 'El turno ya lo tiene otra persona.';
  end if;
  begin
    update public.turnos set persona_id = v_elegido, origen = 'oferta' where id = v_t.id;
  exception
    when exclusion_violation then
      raise exception '% ya tiene otro turno que se cruza con este.', public._nombre(v_elegido);
  end;
  perform public._aplicar_reglas(array[v_t.id], p_forzar, p_motivo);

  update public.ofertas set estado = 'asignada', asignada_a = v_elegido, asignada_en = now() where id = p_oferta;
  with u as (
    update public.intereses
    set estado = case when persona_id = v_elegido then 'elegido' else 'descartado' end
    where oferta_id = p_oferta and estado = 'activo'
    returning persona_id
  )
  select coalesce(array_agg(u.persona_id) filter (where u.persona_id <> v_elegido), '{}') into v_otros from u;

  perform public._avisar(array[v_elegido], 'oferta', 'Te asignaron un turno',
    format('Te asignaron el %s.', public._describir_turno(v_t.id)), '/mi-horario');
  perform public._avisar(v_otros, 'oferta', 'Turno asignado a otra persona',
    format('El %s se asignó a otra persona.', public._describir_turno(v_t.id)), '/ofertas/' || p_oferta);
  return v_elegido;
end
$$;

-- Turnos de una persona que se cruzan con un período: los que una ausencia
-- obliga a cambiar.
create or replace function public._turnos_en(p_persona uuid, p_inicio timestamptz, p_fin timestamptz)
returns uuid[]
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select coalesce(array_agg(t.id order by t.inicio), '{}')
  from public.turnos t
  where t.persona_id = p_persona and t.estado in ('borrador', 'publicado')
    and tstzrange(t.inicio, t.fin, '[)') && tstzrange(p_inicio, p_fin, '[)')
$$;

create or replace function public._n_turnos(p_n integer)
returns text
language sql immutable
set search_path = public, extensions, pg_temp
as $$
  select p_n || case when p_n = 1 then ' turno' else ' turnos' end
$$;

-- Una ausencia aprobada no quita turnos: los que se cruzan siguen a nombre de la
-- persona, por cambiar (turnos_por_cambiar), hasta que una permuta, una cesión o
-- el jefe los reasigne. Unas vacaciones pedidas pueden no concederse, y quien
-- trabaja ese día lo decide el jefe. Se avisa a la persona y a quien gestiona
-- esos turnos. Devuelve los turnos por cambiar.
create or replace function public._aplicar_ausencia(p_ausencia uuid)
returns uuid[]
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_a public.ausencias;
  v_turnos uuid[];
  v_nodos record;
begin
  select * into v_a from public.ausencias where id = p_ausencia;
  v_turnos := public._turnos_en(v_a.persona_id, v_a.inicio, v_a.fin);
  if cardinality(v_turnos) = 0 then
    return v_turnos;
  end if;
  perform public._avisar(array[v_a.persona_id], 'por_cambiar', 'Turnos por cambiar',
    format('Tienes %s en las fechas de tu ausencia. %s a tu nombre hasta que se %s; tu jefe ya está avisado.',
           public._n_turnos(cardinality(v_turnos)),
           case when cardinality(v_turnos) = 1 then 'Sigue' else 'Siguen' end,
           case when cardinality(v_turnos) = 1 then 'cambie' else 'cambien' end),
    '/mi-horario');
  for v_nodos in
    select t.nodo_id, t.estamento_id, count(*)::integer as n
    from public.turnos t where t.id = any (v_turnos)
    group by t.nodo_id, t.estamento_id
  loop
    perform public._avisar(
      array(select g from unnest(public._gestores(v_nodos.nodo_id, v_nodos.estamento_id)) g where g <> v_a.persona_id),
      'por_cambiar', 'Turnos por cambiar',
      format('%s tiene %s en las fechas de su ausencia. %s a su nombre hasta que se %s.',
             public._nombre(v_a.persona_id), public._n_turnos(v_nodos.n),
             case when v_nodos.n = 1 then 'Sigue' else 'Siguen' end,
             case when v_nodos.n = 1 then 'cambie' else 'cambien' end),
      '/cuadrante');
  end loop;
  return v_turnos;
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
    else 'no estar disponible' end
$$;

-- La persona pide una ausencia. Pedirla no toca sus turnos; si tiene alguno en
-- esas fechas, el aviso al jefe lo dice. El detalle no va en el aviso (sale por
-- push y por correo): el jefe lo lee en la app.
create or replace function public.pedir_ausencia(
  p_entidad uuid, p_tipo text, p_inicio timestamptz, p_fin timestamptz, p_detalle text default null)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_yo uuid := public.mi_persona(p_entidad);
  v_id uuid;
  v_n integer;
begin
  if v_yo is null then
    raise exception 'No perteneces a esta organización.';
  end if;
  insert into public.ausencias (entidad_id, persona_id, tipo, detalle, inicio, fin)
  values (p_entidad, v_yo, p_tipo, nullif(btrim(p_detalle), ''), p_inicio, p_fin)
  returning id into v_id;
  v_n := cardinality(public._turnos_en(v_yo, p_inicio, p_fin));
  perform public._avisar(public._gestores_de_persona(v_yo), 'ausencia', 'Ausencia pendiente de aprobar',
    format('%s pide %s del %s al %s.%s', public._nombre(v_yo), public._nombre_ausencia(p_tipo),
           to_char(p_inicio at time zone public._zona_de_persona(v_yo), 'DD/MM/YYYY HH24:MI'),
           to_char(p_fin at time zone public._zona_de_persona(v_yo), 'DD/MM/YYYY HH24:MI'),
           case when v_n > 0 then format(' Tiene %s en esas fechas.', public._n_turnos(v_n)) else '' end),
    '/aprobaciones/ausencias/' || v_id);
  return v_id;
end
$$;

create or replace function public.resolver_ausencia(p_ausencia uuid, p_aprueba boolean)
returns uuid[]
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_a public.ausencias;
  v_por_cambiar uuid[] := '{}';
begin
  select * into v_a from public.ausencias where id = p_ausencia for update;
  if not found or not public._puede_sobre_persona('gestionar', v_a.persona_id) then
    raise exception 'No tienes permiso para resolver esta ausencia.';
  end if;
  if v_a.estado <> 'solicitada' then
    raise exception 'Esta ausencia ya está resuelta.';
  end if;
  update public.ausencias
  set estado = case when p_aprueba then 'aprobada' else 'rechazada' end,
      resuelta_por = public.mi_persona(v_a.entidad_id), resuelta_en = now()
  where id = p_ausencia;
  if p_aprueba then
    v_por_cambiar := public._aplicar_ausencia(p_ausencia);
  end if;
  perform public._avisar(array[v_a.persona_id], 'ausencia',
    case when p_aprueba then 'Ausencia aprobada' else 'Ausencia no aprobada' end,
    format('Del %s al %s.',
           to_char(v_a.inicio at time zone public._zona_de_persona(v_a.persona_id), 'DD/MM/YYYY HH24:MI'),
           to_char(v_a.fin at time zone public._zona_de_persona(v_a.persona_id), 'DD/MM/YYYY HH24:MI')),
    '/mis-ausencias');
  return v_por_cambiar;
end
$$;
