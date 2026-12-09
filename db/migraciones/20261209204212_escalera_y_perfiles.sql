-- Escalera de cada centro, administración de Relevo por encima de los centros y perfiles.
-- Los cargos dejan el rol fijo y apuntan a un escalón de la escalera de su centro. El rol de
-- administrador sale de los cargos: pasa a la administración de Relevo, por correo.
-- El perfil con que se trabaja llega en la cabecera x-relevo-perfil y solo quita permisos.

-- Quien administra Relevo está por encima de los centros: los ve todos y los configura.
-- Va por correo, como las fichas, para poder darlo de alta antes de que tenga cuenta.
create table public.administradores (
  correo text primary key
    check (correo = lower(btrim(correo)) and correo ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  created_at timestamptz not null default now()
);
comment on table public.administradores is
  'Administración de Relevo, por encima de los centros. Se da de alta con la clave de servicio: nadie se hace administrador desde la app.';

-- La escalera de cada centro: qué cargos tiene, a qué altura va cada uno, a quién reporta y qué
-- puede hacer. Cada centro usa los que quiere y les pone su nombre (director, subdirector, jefe de
-- área o de estamento, jefe de servicio, coordinador de turnos, cargos intermedios...).
create table public.escalones (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 60),
  altura integer not null check (altura between 0 and 1000),
  reporta_a uuid,
  capacidades text[] not null default '{}'
    check (capacidades <@ array['ver', 'gestionar', 'configurar', 'validar', 'cobertura']::text[]),
  base boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, entidad_id),
  unique (entidad_id, nombre),
  check (reporta_a is null or reporta_a <> id),
  check (not base or capacidades = '{}'::text[]),
  foreign key (reporta_a, entidad_id) references public.escalones (id, entidad_id) on delete no action
);
comment on table public.escalones is
  'La escalera de cada centro. Un cargo da sus capacidades sobre su nodo y lo que cuelga de él.';
comment on column public.escalones.altura is
  'Más alto, más arriba. Ordena los perfiles y manda dentro de un mismo lugar; un escalón reporta a otro más alto.';
comment on column public.escalones.capacidades is
  'ver; gestionar (cuadrante, cambios, ausencias y horas); configurar (estructura, reglas y tipos de turno); validar (el mes); cobertura (cuántas personas lleva cada turno y los festivos).';
comment on column public.escalones.base is
  'El escalón de quien hace los turnos (funcionario, residente...). No se asigna como cargo: lo da el contrato. Uno por centro.';
create unique index escalones_base_idx on public.escalones (entidad_id) where base;
create index escalones_reporta_idx on public.escalones (reporta_a);

alter table public.cargos add column escalon_id uuid;

-- quien administraba un centro pasa a administrar Relevo
insert into public.administradores (correo)
select distinct lower(btrim(co.correo))
from public.cargos c
join public.correos co on co.persona_id = c.persona_id
where c.rol = 'administrador'
on conflict do nothing;

-- cada centro arranca con el escalón de quien hace los turnos y con los cargos que ya usa
insert into public.escalones (entidad_id, nombre, altura, base)
select e.id, 'Funcionario', 0, true from public.entidades e;

insert into public.escalones (entidad_id, nombre, altura, capacidades)
select distinct c.entidad_id, m.nombre, m.altura, m.capacidades
from public.cargos c
join (values
  ('director', 'Director', 50, '{ver,cobertura}'::text[]),
  ('jefe_estamento', 'Jefe de área', 30, '{ver,gestionar,configurar,validar,cobertura}'::text[]),
  ('jefe_servicio', 'Jefe de servicio', 20, '{ver,gestionar,configurar,validar,cobertura}'::text[]),
  ('coordinador', 'Coordinador de turnos', 10, '{ver,gestionar}'::text[])
) as m (rol, nombre, altura, capacidades) on m.rol = c.rol;

update public.escalones e
set reporta_a = (
  select s.id from public.escalones s
  where s.entidad_id = e.entidad_id and s.altura > e.altura
  order by s.altura
  limit 1);

update public.cargos c
set escalon_id = e.id
from public.escalones e
where e.entidad_id = c.entidad_id
  and e.nombre = case c.rol
    when 'director' then 'Director'
    when 'jefe_estamento' then 'Jefe de área'
    when 'jefe_servicio' then 'Jefe de servicio'
    when 'coordinador' then 'Coordinador de turnos'
  end;

delete from public.cargos where rol = 'administrador';

-- El perfil con que se trabaja en esta petición. La app lo manda en la cabecera x-relevo-perfil:
-- 'admin' (la administración de Relevo), 'u:<nodo>:<estamento>' (donde trabaja, con sus cargos
-- de ese lugar) o 'c:<nodo>' (sus cargos de ese lugar). Sin cabecera vale todo lo de la persona.
-- Un perfil solo quita: nunca da un permiso que la persona no tenga.
create or replace function public._perfil_pedido()
returns text
language sql stable
set search_path = public, extensions, pg_temp
as $$
  select nullif(btrim(coalesce(nullif(current_setting('request.headers', true), ''), '{}')::jsonb ->> 'x-relevo-perfil'), '')
$$;

-- ¿Trabaja ahora quien pide como administración de Relevo?
create or replace function public._admin_activo()
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
      select 1
      from public.administradores a
      join auth.users u on lower(u.email) = a.correo
      where u.id = (select auth.uid()) and u.email_confirmed_at is not null)
    and coalesce(public._perfil_pedido() = 'admin', true)
$$;

-- Los cargos de quien pide que valen en esta petición, según el perfil.
create or replace function public._cargos_activos()
returns setof uuid
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select c.id
  from public.cargos c
  join public.personas p on p.id = c.persona_id and p.activo
  cross join (select public._perfil_pedido() as v) pedido
  where p.usuario_id = (select auth.uid())
    and (pedido.v is null
      or (pedido.v like 'c:%' and c.nodo_id::text = substr(pedido.v, 3))
      or (pedido.v like 'u:%' and c.nodo_id::text = split_part(pedido.v, ':', 2)
          and (c.estamento_id is null or c.estamento_id::text = split_part(pedido.v, ':', 3))))
$$;

create or replace function public.es_de_entidad(p_entidad uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select public._admin_activo() or exists (
    select 1 from public.personas p
    where p.usuario_id = (select auth.uid()) and p.activo and p.entidad_id = p_entidad)
$$;

-- La administración de Relevo vale en todos los centros.
create or replace function public.es_administrador(p_entidad uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select public._admin_activo()
$$;

-- ¿Tengo esta capacidad sobre el nodo (o un ancestro) y el estamento? La dan los
-- escalones de mis cargos (ver escalones.capacidades) y la administración de Relevo.
-- Con p_estamento vacío solo valen cargos sin estamento.
create or replace function public.puede(p_capacidad text, p_nodo uuid, p_estamento uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select public._admin_activo() or exists (
    select 1
    from public.cargos c
    join public.escalones e on e.id = c.escalon_id
    join public.nodos cn on cn.id = c.nodo_id
    join public.nodos t on t.id = p_nodo
    where c.id in (select public._cargos_activos())
      and t.ruta <@ cn.ruta
      and (c.estamento_id is null or c.estamento_id = p_estamento)
      and p_capacidad = any (e.capacidades))
$$;

-- Igual, pero con cualquier estamento.
create or replace function public.puede_algo(p_capacidad text, p_nodo uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select public._admin_activo() or exists (
    select 1
    from public.cargos c
    join public.escalones e on e.id = c.escalon_id
    join public.nodos cn on cn.id = c.nodo_id
    join public.nodos t on t.id = p_nodo
    where c.id in (select public._cargos_activos())
      and t.ruta <@ cn.ruta
      and p_capacidad = any (e.capacidades))
$$;

-- Con qué perfiles puede trabajar quien pide: una fila por perfil y unidad (nodo y estamento
-- con contratos vigentes). La administración de Relevo, cada lugar donde trabaja (con el cargo
-- más alto que tenga ahí para esa profesión) y cada lugar donde tiene cargos que dejan ver. Dentro
-- de un mismo lugar y profesión manda el escalón más alto: el cargo del lugar donde trabaja no
-- abre otro perfil para esa misma unidad. La administración llega, por ahora, a los centros
-- donde tiene ficha.
create or replace function public.mis_perfiles()
returns table (
  clave text, tipo text, escalon text, altura integer,
  entidad_id uuid, persona_id uuid, nodo_id uuid, estamento_id uuid,
  unidad text, centro text, estamento text, zona text)
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  with yo as (
    select p.id, p.entidad_id from public.personas p
    where p.usuario_id = (select auth.uid()) and p.activo
  ),
  unidades as (
    select distinct k.entidad_id, k.nodo_id, k.estamento_id
    from public.contratos k
    where k.vigente_hasta is null or k.vigente_hasta >= current_date
  ),
  mis_cargos as (
    select c.persona_id, c.entidad_id, c.nodo_id, c.estamento_id, e.nombre, e.altura, e.capacidades
    from public.cargos c
    join yo on yo.id = c.persona_id
    join public.escalones e on e.id = c.escalon_id
  ),
  trabajo as (
    select distinct k.persona_id, k.entidad_id, k.nodo_id, k.estamento_id
    from public.contratos k
    join yo on yo.id = k.persona_id
    where k.vigente_hasta is null or k.vigente_hasta >= current_date
  ),
  filas as (
    select 'admin' as clave, 'administracion' as tipo, 'Administración' as escalon, 1001 as altura,
           u.entidad_id, yo.id as persona_id, u.nodo_id, u.estamento_id
    from unidades u
    join yo on yo.entidad_id = u.entidad_id
    where exists (
      select 1 from public.administradores a join auth.users us on lower(us.email) = a.correo
      where us.id = (select auth.uid()) and us.email_confirmed_at is not null)
    union all
    select 'u:' || t.nodo_id || ':' || t.estamento_id, 'trabajo',
           coalesce(arriba.nombre, base.nombre, 'Funcionario'), coalesce(arriba.altura, 0),
           t.entidad_id, t.persona_id, t.nodo_id, t.estamento_id
    from trabajo t
    left join lateral (
      select mc.nombre, mc.altura from mis_cargos mc
      where mc.persona_id = t.persona_id and mc.nodo_id = t.nodo_id
        and (mc.estamento_id is null or mc.estamento_id = t.estamento_id)
      order by mc.altura desc, mc.nombre
      limit 1) arriba on true
    left join public.escalones base on base.entidad_id = t.entidad_id and base.base
    union all
    select 'c:' || mc.nodo_id, 'cargo', (array_agg(mc.nombre order by mc.altura desc, mc.nombre))[1], max(mc.altura),
           mc.entidad_id, mc.persona_id, u.nodo_id, u.estamento_id
    from mis_cargos mc
    join public.nodos cn on cn.id = mc.nodo_id
    join unidades u on u.entidad_id = mc.entidad_id
    join public.nodos un on un.id = u.nodo_id and un.ruta <@ cn.ruta
    where (mc.estamento_id is null or mc.estamento_id = u.estamento_id)
      and 'ver' = any (mc.capacidades)
      and not exists (
        select 1 from trabajo t
        where t.persona_id = mc.persona_id and t.nodo_id = mc.nodo_id
          and t.nodo_id = u.nodo_id and t.estamento_id = u.estamento_id)
    group by mc.nodo_id, mc.entidad_id, mc.persona_id, u.nodo_id, u.estamento_id
  )
  select f.clave, f.tipo, f.escalon, f.altura, f.entidad_id, f.persona_id, f.nodo_id, f.estamento_id,
         n.nombre, padre.nombre, es.nombre, n.zona_horaria
  from filas f
  join public.nodos n on n.id = f.nodo_id
  left join public.nodos padre on padre.id = n.padre_id
  join public.estamentos es on es.id = f.estamento_id
  order by f.altura desc, f.clave, n.nombre, es.nombre
$$;

-- Pares nodo y estamento sobre los que tengo una capacidad; estamento vacío: todos.
create or replace function public.alcance(p_capacidad text)
returns table (nodo_id uuid, estamento_id uuid)
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select distinct t.id, c.estamento_id
  from public.cargos c
  join public.escalones e on e.id = c.escalon_id
  join public.nodos cn on cn.id = c.nodo_id
  join public.nodos t on t.entidad_id = cn.entidad_id and t.ruta <@ cn.ruta
  where c.id in (select public._cargos_activos())
    and p_capacidad = any (e.capacidades)
  union
  select t.id, null::uuid from public.nodos t where public._admin_activo()
$$;

-- ¿Puedo revisar los festivos de este nodo? Quien define la cobertura en él, más
-- arriba o en algo que cuelga de él: un festivo de Palma vale para todas sus unidades.
create or replace function public._puede_calendario(p_nodo uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select public._admin_activo() or exists (
    select 1
    from public.cargos c
    join public.escalones e on e.id = c.escalon_id
    join public.nodos cn on cn.id = c.nodo_id
    join public.nodos t on t.id = p_nodo
    where c.id in (select public._cargos_activos())
      and (t.ruta <@ cn.ruta or cn.ruta <@ t.ruta)
      and 'cobertura' = any (e.capacidades))
$$;

-- A quién se le pide revisar los festivos de un nodo: los mismos, por persona, y quien
-- administra Relevo si tiene ficha en ese centro.
create or replace function public._responsables_calendario(p_nodo uuid)
returns uuid[]
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select coalesce(array_agg(distinct x.persona_id), '{}')
  from (
    select c.persona_id
    from public.cargos c
    join public.escalones e on e.id = c.escalon_id
    join public.personas p on p.id = c.persona_id and p.activo
    join public.nodos cn on cn.id = c.nodo_id
    join public.nodos t on t.id = p_nodo
    where (t.ruta <@ cn.ruta or cn.ruta <@ t.ruta)
      and 'cobertura' = any (e.capacidades)
    union
    select p.id
    from public.personas p
    join public.nodos t on t.id = p_nodo and t.entidad_id = p.entidad_id
    join auth.users u on u.id = p.usuario_id and u.email_confirmed_at is not null
    join public.administradores a on a.correo = lower(u.email)
    where p.activo) x
$$;

-- Quienes gestionan ese nodo y estamento desde el nivel más cercano. Si nadie lo
-- gestiona, quien administra Relevo y tiene ficha en ese centro.
create or replace function public._gestores(p_nodo uuid, p_estamento uuid)
returns uuid[]
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  with c as (
    select c.persona_id, nlevel(cn.ruta) as nivel
    from public.cargos c
    join public.escalones e on e.id = c.escalon_id
    join public.personas p on p.id = c.persona_id and p.activo
    join public.nodos cn on cn.id = c.nodo_id
    join public.nodos t on t.id = p_nodo
    where t.ruta <@ cn.ruta
      and (c.estamento_id is null or c.estamento_id = p_estamento)
      and 'gestionar' = any (e.capacidades)
    union all
    select p.id, 0
    from public.personas p
    join public.nodos t on t.id = p_nodo and t.entidad_id = p.entidad_id
    join auth.users u on u.id = p.usuario_id and u.email_confirmed_at is not null
    join public.administradores a on a.correo = lower(u.email)
    where p.activo)
  select coalesce(array_agg(distinct c.persona_id), '{}')
  from c
  where c.nivel = (select max(nivel) from c)
$$;

-- Un escalón reporta a otro más alto, así la escalera no da vueltas.
create or replace function public._escalones_antes()
returns trigger
language plpgsql
set search_path = public, extensions, pg_temp
as $$
begin
  if new.reporta_a is not null
     and (select e.altura from public.escalones e where e.id = new.reporta_a) <= new.altura then
    raise exception 'Un escalón reporta a otro más alto.';
  end if;
  if tg_op = 'UPDATE' and exists (
      select 1 from public.escalones e where e.reporta_a = new.id and e.altura >= new.altura) then
    raise exception 'Un escalón reporta a otro más alto.';
  end if;
  return new;
end
$$;

-- El escalón de quien hace los turnos lo da el contrato, no un cargo.
create or replace function public._cargos_antes()
returns trigger
language plpgsql
set search_path = public, extensions, pg_temp
as $$
begin
  if (select e.base from public.escalones e where e.id = new.escalon_id) then
    raise exception 'El escalón de quien hace los turnos no se asigna como cargo: lo da el contrato.';
  end if;
  return new;
end
$$;

-- Alta de un centro: la entidad, su nodo raíz y el escalón de quien hace los turnos.
-- Solo la llama el servidor, con la clave de servicio: desde la app nadie abre un
-- centro. Lo configura después la administración de Relevo: la escalera, el árbol,
-- las profesiones, los tipos de turno y las personas.
create or replace function public.crear_entidad(p_nombre text, p_zona_horaria text, p_nodo_raiz text, p_tipo_raiz text)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_entidad uuid;
begin
  insert into public.entidades (nombre) values (btrim(p_nombre)) returning id into v_entidad;
  insert into public.nodos (entidad_id, nombre, tipo, zona_horaria)
  values (v_entidad, btrim(p_nodo_raiz), coalesce(nullif(btrim(p_tipo_raiz), ''), 'centro'), p_zona_horaria);
  insert into public.escalones (entidad_id, nombre, altura, base) values (v_entidad, 'Funcionario', 0, true);
  return v_entidad;
end
$$;

-- Supabase Auth la llama antes de crear una cuenta (hook «Before User Created»,
-- que se activa en el panel del proyecto). Solo se crea la cuenta de un correo
-- dado de alta en algún centro o en la administración de Relevo; a cualquier
-- otro se le responde con un error y no se crea nada. Las cuentas que ya existen
-- no pasan por aquí.
create or replace function public.hook_antes_de_crear_usuario(event jsonb)
returns jsonb
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select case
    when exists (
      select 1 from public.correos c
      where lower(c.correo) = lower(btrim(event -> 'user' ->> 'email')))
    or exists (
      select 1 from public.administradores a
      where a.correo = lower(btrim(event -> 'user' ->> 'email')))
    then '{}'::jsonb
    else jsonb_build_object('error', jsonb_build_object(
      'http_code', 403,
      'message', 'Este correo no está dado de alta en Relevo. Pide a quien organiza los turnos de tu unidad que te dé de alta.'))
  end
$$;


-- los cargos ya no llevan rol: apuntan a su escalón
alter table public.cargos alter column escalon_id set not null;
alter table public.cargos drop column rol;
alter table public.cargos add constraint cargos_unicos unique nulls not distinct (persona_id, nodo_id, estamento_id, escalon_id);
alter table public.cargos add constraint cargos_escalon_fkey
  foreign key (escalon_id, entidad_id) references public.escalones (id, entidad_id) on delete no action;
create index cargos_escalon_idx on public.cargos (escalon_id);
comment on table public.cargos is
  'Quién ocupa qué escalón y dónde: el nodo y todo lo que cuelga de él; el estamento, o todos si va vacío. Ser funcionario no es un cargo: lo da el contrato.';

drop function public.roles_para(text);
drop function public.crear_entidad(text, text, text, text, text, text, text);

create trigger escalones_antes before insert or update on public.escalones
  for each row execute function public._escalones_antes();
create trigger cargos_antes before insert or update on public.cargos
  for each row execute function public._cargos_antes();
create trigger auditar after insert or update or delete on public.escalones
  for each row execute function public._auditar();
create trigger poner_updated_at before update on public.escalones
  for each row execute function public.poner_updated_at();

alter table public.administradores enable row level security;
alter table public.escalones enable row level security;
create policy escalones_ver on public.escalones for select to authenticated
  using (public.es_de_entidad(entidad_id));
create policy escalones_escribir on public.escalones for all to authenticated
  using (public.es_administrador(entidad_id)) with check (public.es_administrador(entidad_id));

revoke all on public.administradores, public.escalones from anon, authenticated;
grant select, insert, update, delete on public.escalones to authenticated;

revoke all on function
  public._perfil_pedido(), public._admin_activo(), public._cargos_activos(), public.mis_perfiles(),
  public._escalones_antes(), public._cargos_antes(), public.crear_entidad(text, text, text, text)
from public, anon, authenticated;
grant execute on function public.mis_perfiles() to authenticated;
grant execute on function public.crear_entidad(text, text, text, text) to service_role;
