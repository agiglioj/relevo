-- Pase de guardia, secuencias que rellenan huecos, ausencias que no siempre dejan
-- turnos por cubrir, cambios directos de quien gestiona y la agenda personal en el
-- calendario suscrito.
--
-- 1. Pase de guardia: tipos_turno.minutos_pase. Los minutos se pagan a quien cierra el
--    turno (si va por tramos, al último) y suman en el libro de horas y en el informe.
--    El horario no cambia.
-- 2. materializar_ciclos solo rellena huecos: por día y tipo, los que faltan para la
--    cobertura, sin tocar lo que ya hay.
-- 3. Ausencias: la baja entra sin aprobación y deja los turnos por cubrir; curso,
--    congreso u otra entran directas y avisan del cruce sin quitar la guardia;
--    vacaciones y permisos siguen pidiendo aprobación.
-- 4. reasignar_turno, permutar_turnos y liberar_turno para quien gestiona.
-- 5. calendario_ics incluye la agenda personal (turnos_externos) de la cuenta.

alter table public.tipos_turno
  add column if not exists minutos_pase integer not null default 0 check (minutos_pase between 0 and 240);
comment on column public.tipos_turno.minutos_pase is
  'Minutos del pase de guardia que se pagan a quien cierra el turno (en Miramar, 60 en la guardia de 24 h). El horario no cambia: se suman a las horas de quien lo termina; si el turno va por tramos, al último.';

-- Ausencias que dejan los turnos por cubrir: la baja, las vacaciones y los
-- permisos. Un curso, un congreso u otra ausencia avisan del cruce, pero la
-- guardia sigue a nombre de quien la tiene.
create or replace function public._ausencia_bloquea(p_tipo text)
returns boolean
language sql immutable
set search_path = public, extensions, pg_temp
as $$
  select p_tipo in ('no_disponible', 'vacaciones', 'permiso')
$$;

-- Pase de guardia: los minutos que se pagan a quien cierra el turno. Los lleva el
-- turno entero o, si va por tramos, el tramo que termina cuando termina el turno.
create or replace function public._minutos_pase(t public.turnos)
returns integer
language sql stable
set search_path = public, extensions, pg_temp
as $$
  select coalesce((
    select tt.minutos_pase
    from public.tipos_turno tt
    where tt.id = t.tipo_turno_id
      and (t.turno_origen_id is null
           or t.fin = (select o.fin from public.turnos o where o.id = t.turno_origen_id))), 0)
$$;

create or replace function public._registrar_horas(t public.turnos, p_signo integer)
returns void
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_zona text;
  v_en_jornada boolean;
  v_pared integer;
  v_real integer;
  v_fecha date;
  v_motivo text;
  v_pase integer;
begin
  select n.zona_horaria into v_zona from public.nodos n where n.id = t.nodo_id;
  select tt.cuenta_en_jornada into v_en_jornada from public.tipos_turno tt where tt.id = t.tipo_turno_id;
  v_pared := round(extract(epoch from ((t.fin at time zone v_zona) - (t.inicio at time zone v_zona))) / 60);
  v_real := round(extract(epoch from (t.fin - t.inicio)) / 60);
  v_fecha := (t.inicio at time zone v_zona)::date;
  v_motivo := case when p_signo < 0 then 'Reversión: el turno cambió o dejó de estar realizado' end;
  if v_pared <> 0 then
    insert into public.movimientos
      (entidad_id, persona_id, nodo_id, estamento_id, fecha, tipo, minutos, en_jornada, turno_id, motivo)
    values
      (t.entidad_id, t.persona_id, t.nodo_id, t.estamento_id, v_fecha, 'realizado',
       p_signo * v_pared, v_en_jornada, t.id, v_motivo);
  end if;
  v_pase := public._minutos_pase(t);
  if v_pase > 0 then
    insert into public.movimientos
      (entidad_id, persona_id, nodo_id, estamento_id, fecha, tipo, minutos, en_jornada, turno_id, motivo)
    values
      (t.entidad_id, t.persona_id, t.nodo_id, t.estamento_id, v_fecha, 'realizado',
       p_signo * v_pase, v_en_jornada, t.id, coalesce(v_motivo, 'Pase de guardia'));
  end if;
  if v_real <> v_pared then
    insert into public.movimientos
      (entidad_id, persona_id, nodo_id, estamento_id, fecha, tipo, minutos, en_jornada, turno_id, motivo)
    values
      (t.entidad_id, t.persona_id, t.nodo_id, t.estamento_id, v_fecha, 'cambio_hora',
       p_signo * (v_real - v_pared), v_en_jornada, t.id,
       coalesce(v_motivo, 'Cambio de hora durante el turno'));
  end if;
end
$$;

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
    join public.pasos pa on pa.ciclo_id = d.ciclo_id
      and pa.orden = (((d.fecha - d.ancla) % d.largo) + d.largo) % d.largo
    join public.tipos_turno tt on tt.id = pa.tipo_turno_id
    where not exists (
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

-- El coordinador y los cargos de encima cambian los turnos sin pasar por una
-- solicitud. Reasignar: el turno pasa a otra persona (o a nadie). En un
-- borrador basta con cambiarlo; en lo publicado se revisan las reglas y se
-- avisa, como en modificar_turno.
create or replace function public.reasignar_turno(
  p_turno uuid, p_persona uuid, p_forzar boolean default false, p_motivo text default null)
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
  if v_t.estado = 'publicado' then
    perform public.modificar_turno(p_turno, p_persona, null, null, p_forzar, p_motivo);
    return;
  end if;
  if v_t.estado <> 'borrador' then
    raise exception 'Este turno ya no se puede cambiar.';
  end if;
  if p_persona is not null and p_persona is distinct from v_t.persona_id
     and not public._es_integrante_de(p_persona, v_t.nodo_id, v_t.estamento_id) then
    raise exception 'Esa persona no pertenece a la unidad y estamento del turno.';
  end if;
  begin
    update public.turnos set persona_id = p_persona, origen = 'ajuste' where id = p_turno;
  exception
    when exclusion_violation then
      raise exception 'Esa persona ya tiene otro turno que se cruza con ese horario.';
  end;
end
$$;

-- Permuta hecha por quien gestiona: cada persona se queda con el turno de la
-- otra, de una vez. Vale para borradores y publicados; en lo publicado se
-- revisan las reglas y se avisa a las dos.
create or replace function public.permutar_turnos(
  p_a uuid, p_b uuid, p_forzar boolean default false, p_motivo text default null)
returns void
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_a public.turnos;
  v_b public.turnos;
begin
  if p_a = p_b then
    raise exception 'Elige dos turnos distintos.';
  end if;
  select * into v_a from public.turnos where id = p_a for update;
  select * into v_b from public.turnos where id = p_b for update;
  if v_a.id is null or v_b.id is null
     or not public.puede('gestionar', v_a.nodo_id, v_a.estamento_id)
     or not public.puede('gestionar', v_b.nodo_id, v_b.estamento_id) then
    raise exception 'No tienes permiso para cambiar estos turnos.';
  end if;
  if v_a.estado not in ('borrador', 'publicado') or v_b.estado not in ('borrador', 'publicado') then
    raise exception 'Solo se permutan turnos en borrador o publicados.';
  end if;
  if v_a.persona_id is null or v_b.persona_id is null or v_a.persona_id = v_b.persona_id then
    raise exception 'Cada turno tiene que estar a nombre de una persona distinta.';
  end if;
  if not public._es_integrante_de(v_b.persona_id, v_a.nodo_id, v_a.estamento_id)
     or not public._es_integrante_de(v_a.persona_id, v_b.nodo_id, v_b.estamento_id) then
    raise exception 'Las dos personas tienen que ser de la unidad y el estamento de los dos turnos.';
  end if;
  begin
    update public.turnos set persona_id = null where id = p_a;
    update public.turnos set persona_id = v_a.persona_id, origen = 'permuta' where id = p_b;
    update public.turnos set persona_id = v_b.persona_id, origen = 'permuta' where id = p_a;
  exception
    when exclusion_violation then
      raise exception 'La permuta deja a alguien con dos turnos que se cruzan.';
  end;
  if v_a.estado = 'publicado' or v_b.estado = 'publicado' then
    perform public._aplicar_reglas(array[p_a, p_b], p_forzar, p_motivo);
    perform public._avisar(array[v_a.persona_id, v_b.persona_id], 'turno', 'Permuta hecha',
      format('Se permutaron el %s y el %s.', public._describir_turno(p_a), public._describir_turno(p_b)),
      '/mi-horario');
  end if;
end
$$;

-- Liberar un turno publicado: queda sin nadie, se abre a quien quiera
-- apuntarse y después quien gestiona elige a quién se lo da (asignar_oferta).
create or replace function public.liberar_turno(p_turno uuid, p_criterio text default 'reparto')
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_t public.turnos;
  v_yo uuid;
  v_id uuid;
begin
  select * into v_t from public.turnos where id = p_turno for update;
  if not found or not public.puede('gestionar', v_t.nodo_id, v_t.estamento_id) then
    raise exception 'No tienes permiso para liberar este turno.';
  end if;
  if v_t.estado <> 'publicado' or v_t.fin <= now() then
    raise exception 'Solo se liberan turnos publicados que aún no han pasado.';
  end if;
  if exists (select 1 from public.ofertas o where o.turno_id = p_turno and o.estado = 'abierta') then
    raise exception 'Ese turno ya está libre.';
  end if;
  v_yo := public.mi_persona(v_t.entidad_id);
  if v_yo is null then
    raise exception 'Tu usuario no tiene ficha en esta organización.';
  end if;
  update public.turnos set persona_id = null, origen = 'ajuste' where id = p_turno;
  insert into public.ofertas (entidad_id, nodo_id, estamento_id, turno_id, creada_por, alcance, criterio)
  values (v_t.entidad_id, v_t.nodo_id, v_t.estamento_id, p_turno, v_yo, 'abierta', coalesce(p_criterio, 'reparto'))
  returning id into v_id;
  if v_t.persona_id is not null then
    perform public._avisar(array[v_t.persona_id], 'turno', 'Te liberaron un turno',
      format('Ya no tienes el %s: quedó libre para que otra persona se apunte.', public._describir_turno(p_turno)),
      '/mi-horario');
  end if;
  perform public._avisar(
    array(select pe.id from public.personas pe
          where pe.entidad_id = v_t.entidad_id and pe.activo
            and public._es_integrante_de(pe.id, v_t.nodo_id, v_t.estamento_id)
            and pe.id is distinct from v_yo and pe.id is distinct from v_t.persona_id),
    'oferta', 'Turno libre',
    format('Queda libre el %s. Si puedes hacerlo, apúntate.', public._describir_turno(p_turno)),
    '/ofertas');
  return v_id;
end
$$;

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
  if not public._ausencia_bloquea(v_a.tipo) then
    -- Curso, congreso u otra: se avisa del cruce y los turnos siguen igual.
    perform public._avisar(array[v_a.persona_id], 'ausencia', 'Se cruza con tus turnos',
      format('Lo que registraste se cruza con %s. %s a tu nombre: si no vas a hacerlo, pide un cambio.',
             public._n_turnos(cardinality(v_turnos)),
             case when cardinality(v_turnos) = 1 then 'Sigue' else 'Siguen' end),
      '/mi-horario');
    for v_nodos in
      select t.nodo_id, t.estamento_id, count(*)::integer as n
      from public.turnos t where t.id = any (v_turnos)
      group by t.nodo_id, t.estamento_id
    loop
      perform public._avisar(
        array(select g from unnest(public._gestores(v_nodos.nodo_id, v_nodos.estamento_id)) g where g <> v_a.persona_id),
        'ausencia', 'Una ausencia se cruza con turnos',
        format('%s registró %s y tiene %s en esas fechas. %s a su nombre.',
               public._nombre(v_a.persona_id),
               case v_a.tipo when 'curso_congreso' then 'un curso o congreso' else 'una ausencia' end,
               public._n_turnos(v_nodos.n),
               case when v_nodos.n = 1 then 'Sigue' else 'Siguen' end),
        '/ausencias');
    end loop;
    return '{}';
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
  v_directa boolean := p_tipo in ('no_disponible', 'curso_congreso', 'otro');
begin
  if v_yo is null then
    raise exception 'No perteneces a esta organización.';
  end if;
  -- La baja no se discute y el curso, el congreso y lo demás son un aviso: entran
  -- aprobados. Las vacaciones y los permisos esperan al jefe.
  insert into public.ausencias (entidad_id, persona_id, tipo, detalle, inicio, fin, estado, resuelta_por, resuelta_en)
  values (p_entidad, v_yo, p_tipo,
          nullif(btrim(p_detalle), ''), p_inicio, p_fin,
          case when v_directa then 'aprobada' else 'solicitada' end,
          case when v_directa then v_yo end,
          case when v_directa then now() end)
  returning id into v_id;
  if v_directa then
    v_n := cardinality(public._turnos_en(v_yo, p_inicio, p_fin));
    perform public._aplicar_ausencia(v_id);
    if v_n = 0 then
      perform public._avisar(
        array(select g from unnest(public._gestores_de_persona(v_yo)) g where g <> v_yo),
        'ausencia',
        case p_tipo when 'no_disponible' then 'Baja' when 'curso_congreso' then 'Curso o congreso' else 'Ausencia' end,
        format('%s %s del %s al %s. No tiene turnos en esas fechas.', public._nombre(v_yo),
               case p_tipo when 'no_disponible' then 'no estará disponible'
                           when 'curso_congreso' then 'estará en un curso o congreso'
                           else 'estará ausente' end,
               to_char(p_inicio at time zone public._zona_de_persona(v_yo), 'DD/MM/YYYY'),
               to_char(p_fin at time zone public._zona_de_persona(v_yo), 'DD/MM/YYYY')),
        '/ausencias');
    end if;
    return v_id;
  end if;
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
      where a.persona_id = t.persona_id and a.estado = 'aprobada' and public._ausencia_bloquea(a.tipo)
        and tstzrange(a.inicio, a.fin, '[)') && tstzrange(t.inicio, t.fin, '[)'))
  order by t.inicio;
end
$$;

create or replace function public.calendario_ics(p_token text)
returns table (
  id uuid, inicio timestamptz, fin timestamptz, sigla text, nombre text, unidad text,
  estado text, actualizado timestamptz)
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_calendario uuid;
  v_usuario uuid;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then
    return;
  end if;
  select c.id, c.usuario_id into v_calendario, v_usuario
  from public.calendarios c
  where c.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') and c.revocado_en is null;
  if v_calendario is null then
    return;
  end if;
  update public.calendarios set usado_en = now() where calendarios.id = v_calendario;
  return query
  select x.* from (
    select t.id, t.inicio, t.fin, tt.sigla, tt.nombre, n.nombre as unidad, t.estado, t.updated_at
    from public.turnos t
    join public.personas p on p.id = t.persona_id and p.usuario_id = v_usuario and p.activo
    join public.tipos_turno tt on tt.id = t.tipo_turno_id
    join public.nodos n on n.id = t.nodo_id
    where t.estado in ('publicado', 'realizado')
      and t.fin > now() - interval '60 days'
      and t.inicio < now() + interval '400 days'
    union all
    -- La agenda personal: lo que la persona apuntó de otros trabajos.
    select e.id, e.inicio, e.fin, 'Fuera'::text, e.lugar, 'Agenda personal'::text, 'publicado'::text, e.updated_at
    from public.turnos_externos e
    where e.usuario_id = v_usuario
      and e.fin > now() - interval '60 days'
      and e.inicio < now() + interval '400 days'
  ) x
  order by x.inicio;
end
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
             where a.persona_id = tu.persona_id and a.estado = 'aprobada' and public._ausencia_bloquea(a.tipo)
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
      where a.persona_id = t.persona_id and a.estado = 'aprobada' and public._ausencia_bloquea(a.tipo)
        and tstzrange(a.inicio, a.fin, '[)') && tstzrange(t.inicio, t.fin, '[)'));
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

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
            and (fe.fecha = tr.fecha
                 or (fe.cada_anio and fe.fecha < tr.fecha and to_char(fe.fecha, 'MMDD') = to_char(tr.fecha, 'MMDD')))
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

revoke all on function public._ausencia_bloquea(text) from public, anon, authenticated;
revoke all on function public._minutos_pase(public.turnos) from public, anon, authenticated;
revoke all on function public.reasignar_turno(uuid, uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.permutar_turnos(uuid, uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.liberar_turno(uuid, text) from public, anon, authenticated;
grant execute on function public._minutos_pase(public.turnos) to authenticated;
grant execute on function public.reasignar_turno(uuid, uuid, boolean, text) to authenticated;
grant execute on function public.permutar_turnos(uuid, uuid, boolean, text) to authenticated;
grant execute on function public.liberar_turno(uuid, text) to authenticated;
