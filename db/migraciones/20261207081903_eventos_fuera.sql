-- Eventos fuera con tipo propio y avisos al apuntarlos en la agenda personal.
--
-- 1. tipos_externos: tipos propios de la agenda de cada persona («Guardia Can
--    Misses» con sigla, color, horario, duración, lugar, importe y si cuenta como
--    trabajo). Solo los ve su dueño.
-- 2. turnos_externos.tipo_externo_id: el tipo de cada evento; al borrar el tipo, el
--    evento se queda sin tipo y vuelve a salir como «Fuera».
-- 3. calendario_ics: el calendario suscrito saca la sigla y el nombre del tipo.
-- 4. avisos_agenda: con qué choca lo que se va a apuntar (cruces con turnos y con
--    la agenda; si es trabajo, descanso y horas seguidas frente a las reglas de la
--    unidad). Solo avisa: se guarda igual.

create table public.tipos_externos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 60),
  sigla text not null check (char_length(btrim(sigla)) between 1 and 6),
  color text not null default 'gris'
    check (color in ('ambar', 'naranja', 'rosa', 'violeta', 'azul', 'cian', 'verde', 'oliva', 'gris')),
  lugar text check (char_length(lugar) <= 120),
  inicio_local time not null default '09:00',
  minutos integer not null default 1440 check (minutos between 15 and 44640),
  trabajo boolean not null default true,
  importe bigint check (importe >= 0),
  moneda text check (moneda ~ '^[A-Z]{3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, usuario_id),
  unique (usuario_id, nombre),
  check ((importe is null) = (moneda is null))
);
comment on table public.tipos_externos is
  'Tipos propios de la agenda personal, como «Guardia Can Misses»: sigla, color, horario, lugar e importe por defecto. Solo los ve su dueño.';
comment on column public.tipos_externos.minutos is 'Lo que dura por defecto: de 15 minutos a 31 días.';
comment on column public.tipos_externos.trabajo is
  'Si cuenta como trabajo: al apuntarlo, avisa si choca con el descanso o con el máximo de horas seguidas de los turnos de la unidad.';
create index tipos_externos_usuario_idx on public.tipos_externos (usuario_id);
create trigger poner_updated_at before update on public.tipos_externos
  for each row execute function public.poner_updated_at();
alter table public.tipos_externos enable row level security;
create policy tipos_externos_propios on public.tipos_externos for all to authenticated
  using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));
revoke all on public.tipos_externos from anon, authenticated;
grant select, insert, update, delete on public.tipos_externos to authenticated;

alter table public.turnos_externos add column tipo_externo_id uuid;
alter table public.turnos_externos add constraint turnos_externos_tipo_fkey foreign key (tipo_externo_id, usuario_id)
  references public.tipos_externos (id, usuario_id) on delete set null (tipo_externo_id);
comment on column public.turnos_externos.tipo_externo_id is
  'Su tipo propio, si tiene: de ahí salen la sigla y el color. Sin tipo, sale como «Fuera».';
create index turnos_externos_tipo_idx on public.turnos_externos (tipo_externo_id);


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
    -- La agenda personal: lo que la persona apuntó fuera de la unidad, con la sigla y
    -- el nombre de su tipo propio si lo tiene, y si no como «Fuera».
    select e.id, e.inicio, e.fin, coalesce(te.sigla, 'Fuera'), coalesce(te.nombre, e.lugar),
           case when te.id is null then 'Agenda personal' else e.lugar end, 'publicado'::text, e.updated_at
    from public.turnos_externos e
    left join public.tipos_externos te on te.id = e.tipo_externo_id
    where e.usuario_id = v_usuario
      and e.fin > now() - interval '60 days'
      and e.inicio < now() + interval '400 days'
  ) x
  order by x.inicio;
end
$$;

-- Lo que choca con algo que la persona va a apuntar en su agenda personal, para
-- avisarle antes de guardar (guarda igual si quiere). Mira sus turnos publicados o
-- hechos y su propia agenda: lo que se cruza, y si cuenta como trabajo, el descanso
-- que queda con el turno de antes y el de después, y las horas seguidas con los
-- turnos pegados, contra las reglas de su unidad. Solo ve lo de quien llama.
create or replace function public.avisos_agenda(
  p_inicio timestamptz, p_fin timestamptz, p_trabajo boolean default true, p_excluir uuid default null)
returns table (clase text, sigla text, nombre text, inicio timestamptz, fin timestamptz, medida integer, limite integer)
language plpgsql stable
set search_path = public, extensions, pg_temp
as $$
#variable_conflict use_column
begin
  if p_inicio is null or p_fin is null or p_fin <= p_inicio then
    raise exception 'El final tiene que ser posterior al inicio.';
  end if;
  return query
  with t as (
    select tu.id, tu.inicio, tu.fin, tt.sigla, tt.nombre, tu.nodo_id, tu.estamento_id, tu.persona_id, tu.entidad_id
    from public.turnos tu
    join public.personas pe on pe.id = tu.persona_id and pe.usuario_id = (select auth.uid())
    join public.tipos_turno tt on tt.id = tu.tipo_turno_id
    where tu.estado in ('publicado', 'realizado')
      and tu.fin > p_inicio - interval '8 days' and tu.inicio < p_fin + interval '8 days'
  ),
  regla as (
    select t.id as turno_id, r.clave,
           case when r.clave = 'descanso_entre_turnos' then max((r.valores ->> 'minutos')::integer)
                else min((r.valores ->> 'minutos')::integer) end as limite
    from t
    join public.nodos tn on tn.id = t.nodo_id
    join public.reglas r on r.entidad_id = t.entidad_id and r.activa
      and r.clave in ('descanso_entre_turnos', 'trabajo_continuo')
    join public.nodos rn on rn.id = r.nodo_id
    where tn.ruta <@ rn.ruta
      and (r.estamento_id is null or r.estamento_id = t.estamento_id)
      and (r.persona_id is null or r.persona_id = t.persona_id)
      and (r.vigente_desde is null or (t.inicio at time zone tn.zona_horaria)::date >= r.vigente_desde)
      and (r.vigente_hasta is null or (t.inicio at time zone tn.zona_horaria)::date <= r.vigente_hasta)
    group by t.id, r.clave
  ),
  antes as (select t.* from t where t.fin < p_inicio order by t.fin desc limit 1),
  despues as (select t.* from t where t.inicio > p_fin order by t.inicio limit 1),
  todos as (
    select null::uuid as id, p_inicio as inicio, p_fin as fin
    union all
    select t.id, t.inicio, t.fin from t
  ),
  marcas as (
    select x.*,
           case when x.inicio <= max(x.fin) over (order by x.inicio, x.fin rows between unbounded preceding and 1 preceding)
                then 0 else 1 end as nuevo
    from todos x
  ),
  grupos as (
    select m.*, sum(m.nuevo) over (order by m.inicio, m.fin rows unbounded preceding) as bloque
    from marcas m
  ),
  bloque as (
    select min(g.inicio) as b_inicio, max(g.fin) as b_fin, array_agg(g.id order by g.inicio) filter (where g.id is not null) as ids
    from grupos g
    where g.bloque = (select g2.bloque from grupos g2 where g2.id is null)
  )
  select 'cruce'::text, t.sigla, t.nombre, t.inicio, t.fin, null::integer, null::integer
  from t where t.inicio < p_fin and t.fin > p_inicio
  union all
  select 'cruce_agenda', coalesce(te.sigla, 'Fuera'), coalesce(te.nombre, e.lugar), e.inicio, e.fin, null, null
  from public.turnos_externos e
  left join public.tipos_externos te on te.id = e.tipo_externo_id
  where e.usuario_id = (select auth.uid()) and (p_excluir is null or e.id <> p_excluir)
    and e.inicio < p_fin and e.fin > p_inicio
  union all
  select 'descanso', a.sigla, a.nombre, a.inicio, a.fin,
         round(extract(epoch from (p_inicio - a.fin)) / 60)::integer, g.limite
  from antes a
  join regla g on g.turno_id = a.id and g.clave = 'descanso_entre_turnos'
  where p_trabajo and extract(epoch from (p_inicio - a.fin)) / 60 < g.limite
  union all
  select 'descanso', d.sigla, d.nombre, d.inicio, d.fin,
         round(extract(epoch from (d.inicio - p_fin)) / 60)::integer, g.limite
  from despues d
  join regla g on g.turno_id = d.id and g.clave = 'descanso_entre_turnos'
  where p_trabajo and extract(epoch from (d.inicio - p_fin)) / 60 < g.limite
  union all
  select 'continuo', x.sigla, x.nombre, x.inicio, x.fin,
         round(extract(epoch from (b.b_fin - b.b_inicio)) / 60)::integer, g.limite
  from bloque b
  cross join lateral (select t.* from t where t.id = any (b.ids) order by t.inicio limit 1) x
  join regla g on g.turno_id = x.id and g.clave = 'trabajo_continuo'
  where p_trabajo and extract(epoch from (b.b_fin - b.b_inicio)) / 60 > g.limite;
end
$$;

comment on function public.avisos_agenda(timestamptz, timestamptz, boolean, uuid) is
  'Avisos para quien apunta algo en su agenda personal: con qué se cruza y, si cuenta como trabajo, el descanso y las horas seguidas frente a las reglas de su unidad. No frena nada.';
revoke all on function public.avisos_agenda(timestamptz, timestamptz, boolean, uuid) from public, anon, authenticated;
grant execute on function public.avisos_agenda(timestamptz, timestamptz, boolean, uuid) to authenticated;
