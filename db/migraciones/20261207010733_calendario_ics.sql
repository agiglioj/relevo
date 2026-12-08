-- Calendario suscrito (S09): los turnos de quien tiene el enlace, para la ruta .ics de la app.
--
-- La ruta no tiene sesión (la llaman Google, Apple u Outlook cada pocas horas), así que entra
-- como anon. La función comprueba la huella del enlace, que no esté desactivado, y devuelve solo
-- los turnos publicados o hechos de las fichas de esa cuenta, de 60 días atrás a 400 por delante.
-- Apunta cuándo se usó el enlace por última vez.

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
  select t.id, t.inicio, t.fin, tt.sigla, tt.nombre, n.nombre, t.estado, t.updated_at
  from public.turnos t
  join public.personas p on p.id = t.persona_id and p.usuario_id = v_usuario and p.activo
  join public.tipos_turno tt on tt.id = t.tipo_turno_id
  join public.nodos n on n.id = t.nodo_id
  where t.estado in ('publicado', 'realizado')
    and t.fin > now() - interval '60 days'
    and t.inicio < now() + interval '400 days'
  order by t.inicio;
end
$$;

comment on function public.calendario_ics(text) is
  'Los turnos publicados o hechos de la cuenta dueña de un enlace de calendario (sin sesión: lo llama la ruta .ics). Comprueba la huella del enlace y que siga activo.';

revoke all on function public.calendario_ics(text) from public;
grant execute on function public.calendario_ics(text) to anon, authenticated;
