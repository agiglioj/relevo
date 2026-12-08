-- El cuadrante en la mano de quien gestiona: además de dar un turno a otra
-- persona, permutarlo, repartirlo por tramos o liberarlo, ahora se cambia de día
-- y se quita.
--
-- 1. mover_turno: el mismo horario de reloj y la misma persona, otro día; solo un
--    turno entero en borrador o publicado. En lo publicado, reglas y aviso.
-- 2. quitar_turno: el turno entero, aunque vaya por tramos. Lo que está en
--    borrador se borra; lo publicado se anula con aviso; si estaba libre, deja de
--    estarlo. Lo hecho no se quita.


-- Cambiar un turno de día: el mismo horario de reloj y la misma persona, otro
-- día. Solo un turno entero (no repartido por tramos) en borrador o publicado.
-- En lo publicado se revisan las reglas y se avisa, como en modificar_turno.
create or replace function public.mover_turno(
  p_turno uuid, p_fecha date, p_forzar boolean default false, p_motivo text default null)
returns void
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_t public.turnos;
  v_zona text;
  v_dias integer;
  v_inicio timestamptz;
  v_fin timestamptz;
begin
  select * into v_t from public.turnos where id = p_turno for update;
  if not found or not public.puede('gestionar', v_t.nodo_id, v_t.estamento_id) then
    raise exception 'No tienes permiso para cambiar este turno.';
  end if;
  if v_t.estado = 'fraccionado' or v_t.turno_origen_id is not null then
    raise exception 'Un turno repartido por tramos no se cambia de día: quítalo y ponlo en el día nuevo.';
  end if;
  if v_t.estado not in ('borrador', 'publicado') then
    raise exception 'Solo se cambian de día los turnos en borrador o publicados.';
  end if;
  if exists (select 1 from public.ofertas o where o.turno_id = p_turno and o.estado = 'abierta') then
    raise exception 'Ese turno está libre para que alguien se apunte: dáselo a alguien o quítalo antes de cambiarlo de día.';
  end if;
  select n.zona_horaria into v_zona from public.nodos n where n.id = v_t.nodo_id;
  v_dias := p_fecha - (v_t.inicio at time zone v_zona)::date;
  if v_dias = 0 then
    raise exception 'El turno ya es ese día.';
  end if;
  v_inicio := ((v_t.inicio at time zone v_zona) + make_interval(days => v_dias)) at time zone v_zona;
  v_fin := ((v_t.fin at time zone v_zona) + make_interval(days => v_dias)) at time zone v_zona;
  if v_t.estado = 'publicado' then
    perform public.modificar_turno(p_turno, v_t.persona_id, v_inicio, v_fin, p_forzar, p_motivo);
    return;
  end if;
  begin
    update public.turnos set inicio = v_inicio, fin = v_fin where id = p_turno;
  exception
    when exclusion_violation then
      raise exception 'Esa persona ya tiene otro turno que se cruza con ese horario.';
  end;
end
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
  if not exists (select 1 from public.turnos where turno_origen_id = v_origen) then
    delete from public.turnos where id = v_origen and estado in ('borrador', 'fraccionado');
    get diagnostics v_borrados = row_count;
    if v_borrados > 0 and v_n = 0 then
      v_n := 1;
    end if;
  end if;
  return v_n;
end
$$;

revoke all on function public.mover_turno(uuid, date, boolean, text) from public, anon, authenticated;
revoke all on function public.quitar_turno(uuid) from public, anon, authenticated;
grant execute on function public.mover_turno(uuid, date, boolean, text), public.quitar_turno(uuid) to authenticated;
