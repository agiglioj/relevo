-- =====================================================================
-- Gestión de turnos · primera migración
-- Esquema, reglas de acceso por fila (RLS) y funciones del servidor.
-- Para Supabase (Postgres 15 o superior).
--
-- Convenciones
--   · Tablas, columnas y funciones en español, sin tildes ni eñes.
--   · Horas en timestamptz (UTC); se muestran en la zona horaria del nodo.
--   · Minutos como enteros. Importes en la unidad menor de la moneda.
--   · Los funcionarios no escriben turnos publicados: todo cambio pasa por
--     una función que revisa permisos y reglas en la misma transacción.
--   · Las funciones que empiezan con "_" son internas y no se exponen.
--   · Sin datos de salud: una baja se registra como "no disponible".
-- =====================================================================


-- 0. Extensiones y utilidades ----------------------------------------------

create extension if not exists ltree with schema extensions;
create extension if not exists btree_gist with schema extensions;

create or replace function public.poner_updated_at()
returns trigger
language plpgsql
set search_path = public, extensions, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end
$$;

-- 690 -> "11 h 30 min"
create or replace function public._horas(p_minutos integer)
returns text
language sql
immutable
set search_path = public, extensions, pg_temp
as $$
  select case
    when p_minutos is null then null
    else concat(
      case when p_minutos < 0 then '-' end,
      abs(p_minutos) / 60, ' h',
      case when abs(p_minutos) % 60 > 0 then concat(' ', abs(p_minutos) % 60, ' min') end)
  end
$$;


-- 1. Organización ---------------------------------------------------------

create table public.entidades (
  id uuid primary key default gen_random_uuid(),
  nombre text not null check (char_length(btrim(nombre)) between 1 and 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.entidades is
  'Cada organización que usa el sistema: un hospital, una clínica o un grupo.';

create table public.nodos (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  padre_id uuid,
  ruta extensions.ltree not null,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 120),
  tipo text not null default 'unidad' check (char_length(btrim(tipo)) between 1 and 40),
  zona_horaria text not null,
  pais text check (pais ~ '^[A-Z]{2}$'),
  region text check (region ~ '^[A-Z0-9]{1,3}$'),
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, entidad_id),
  unique nulls not distinct (entidad_id, padre_id, nombre),
  check (region is null or pais is not null),
  -- no action: impide borrar un nodo con hijos, salvo que se borre la entidad entera
  foreign key (padre_id, entidad_id) references public.nodos (id, entidad_id) on delete no action
);
comment on table public.nodos is
  'Árbol de la organización, de profundidad libre: centro, servicio, unidad... El tipo es una etiqueta que pone cada centro.';
comment on column public.nodos.ruta is
  'Camino desde la raíz (ltree). Lo calcula un disparador; sirve para los permisos por subárbol.';
comment on column public.nodos.pais is
  'País del lugar (ISO 3166-1, por ejemplo ES o CL). Se pone donde es verdad, normalmente en el centro, y lo que cuelga lo hereda (calendario_de). De aquí salen los festivos.';
comment on column public.nodos.region is
  'Comunidad o región dentro del país, con el código ISO 3166-2 sin el prefijo del país: IB para Illes Balears, RM para la Región Metropolitana.';
create index nodos_ruta_idx on public.nodos using gist (ruta);
create index nodos_padre_idx on public.nodos (padre_id);

create table public.estamentos (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 80),
  notas text check (char_length(notas) <= 2000),
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, entidad_id),
  unique (entidad_id, nombre)
);
comment on column public.estamentos.notas is
  'Cómo se organiza este estamento, tal como lo describe el centro en el alta.';

create table public.personas (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  usuario_id uuid references auth.users (id) on delete set null,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 80),
  apellidos text not null check (char_length(btrim(apellidos)) between 1 and 120),
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, entidad_id),
  unique (entidad_id, usuario_id)
);
comment on table public.personas is
  'Datos mínimos: nombre y apellidos. El correo va aparte, en correos, con acceso más estrecho.';
create index personas_usuario_idx on public.personas (usuario_id);

create table public.correos (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  persona_id uuid not null,
  correo text not null check (char_length(correo) <= 254 and correo ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (persona_id),
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete cascade
);
create unique index correos_unicos_idx on public.correos (entidad_id, lower(correo));

create table public.consentimientos (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  persona_id uuid not null,
  documento text not null check (char_length(btrim(documento)) between 1 and 80),
  aceptado_en timestamptz not null default now(),
  retirado_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (retirado_en is null or retirado_en >= aceptado_en),
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete cascade
);
comment on column public.consentimientos.documento is
  'Identificador del texto aceptado, por ejemplo privacidad-2026-12.';
create index consentimientos_persona_idx on public.consentimientos (persona_id);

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

create table public.cargos (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  persona_id uuid not null,
  nodo_id uuid not null,
  estamento_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  escalon_id uuid not null,
  constraint cargos_unicos unique nulls not distinct (persona_id, nodo_id, estamento_id, escalon_id),
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete no action,
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action,
  constraint cargos_escalon_fkey foreign key (escalon_id, entidad_id) references public.escalones (id, entidad_id) on delete no action
);
comment on table public.cargos is
  'Quién ocupa qué escalón y dónde: el nodo y todo lo que cuelga de él; el estamento, o todos si va vacío. Ser funcionario no es un cargo: lo da el contrato.';
create index cargos_persona_idx on public.cargos (persona_id);
create index cargos_nodo_idx on public.cargos (nodo_id);
create index cargos_estamento_idx on public.cargos (estamento_id);
create index cargos_escalon_idx on public.cargos (escalon_id);

create table public.contratos (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  persona_id uuid not null,
  nodo_id uuid not null,
  estamento_id uuid not null,
  jornada_minutos integer not null default 0 check (jornada_minutos >= 0),
  jornada_periodo text not null default 'ejercicio' check (jornada_periodo in ('semana', 'mes', 'ejercicio')),
  vigente_desde date not null default current_date,
  vigente_hasta date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (vigente_hasta is null or vigente_hasta >= vigente_desde),
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete no action,
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action,
  constraint contratos_sin_solape exclude using gist (
    persona_id with =, nodo_id with =, estamento_id with =,
    daterange(vigente_desde, vigente_hasta, '[]') with &&)
);
comment on table public.contratos is
  'Dónde trabaja cada persona y con qué jornada de referencia. Las horas de contrato son referencia, no tope.';
create index contratos_persona_idx on public.contratos (persona_id);
create index contratos_nodo_idx on public.contratos (nodo_id, estamento_id);

create table public.ajustes (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  nodo_id uuid not null unique,
  jefe_aprueba_permuta boolean not null default true,
  jefe_aprueba_traspaso boolean not null default true,
  jefe_aprueba_fraccionamiento boolean not null default true,
  jefe_aprueba_horas boolean not null default true,
  horas_para_responder integer not null default 48 check (horas_para_responder between 1 and 720),
  clasificar_por text not null default 'hora' check (clasificar_por in ('inicio', 'hora')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action
);
comment on table public.ajustes is
  'Ajustes por nodo; vale el del nodo más cercano hacia arriba. Cada raíz recibe uno por defecto.';
comment on column public.ajustes.clasificar_por is
  'hora (por defecto): cada hora cuenta según su día. inicio: todo el turno toma la clase del día en que empieza. Lo decide cada centro, servicio o unidad.';


-- 2. Turnos ---------------------------------------------------------------

create table public.tipos_turno (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  nodo_id uuid not null,
  estamento_id uuid,
  sigla text not null check (char_length(btrim(sigla)) between 1 and 6),
  nombre text not null check (char_length(btrim(nombre)) between 1 and 60),
  inicio_local time not null,
  minutos integer not null check (minutos between 1 and 2880),
  nocturno boolean not null default false,
  cuenta_en_jornada boolean not null default true,
  color text not null default 'gris'
    check (color in ('ambar', 'naranja', 'rosa', 'violeta', 'azul', 'cian', 'verde', 'oliva', 'gris')),
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  minutos_pase integer not null default 0 check (minutos_pase between 0 and 240),
  guardia boolean not null default false,
  ordinario boolean not null default false,
  unique (id, entidad_id),
  unique nulls not distinct (nodo_id, estamento_id, sigla),
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action
);
comment on column public.tipos_turno.minutos is
  'Duración nominal en hora de reloj local: una guardia de 24 h termina a la misma hora del día siguiente aunque ese día dure 23 o 25 h.';
comment on column public.tipos_turno.minutos_pase is
  'Minutos del pase de guardia que se pagan a quien cierra el turno (en Miramar, 60 en la guardia de 24 h). El horario no cambia: se suman a las horas de quien lo termina; si el turno va por tramos, al último.';
comment on column public.tipos_turno.cuenta_en_jornada is
  'Falso para lo que se lleva aparte de la jornada (por ejemplo, guardias que se pagan siempre).';
comment on column public.tipos_turno.color is
  'Clave de la paleta de tipos de turno (replica/tokens.json), no un hexadecimal: la app pinta la etiqueta con los colores de esa clave en modo claro u oscuro, que pasan el contraste AA.';
comment on column public.tipos_turno.guardia is
  'Cuenta como guardia: entra en el mínimo y el máximo de guardias que pide cada persona para el mes, en el reparto del año de viernes, sábados, domingos y festivos, y en el generador.';
comment on column public.tipos_turno.ordinario is
  'Turno de la jornada ordinaria, el de cada día laborable (en un hospital público, la mañana). Con él se cuentan la jornada del mes, la reducción de jornada y los días de descanso tras una guardia que cuentan como trabajados. Uno por unidad y estamento.';
create index tipos_turno_estamento_idx on public.tipos_turno (estamento_id);
create unique index tipos_turno_un_ordinario on public.tipos_turno (nodo_id, estamento_id) nulls not distinct
  where ordinario;

create table public.ciclos (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  nodo_id uuid not null,
  estamento_id uuid,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 80),
  notas text check (char_length(notas) <= 1000),
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  fin_de_semana boolean not null default true,
  unique (id, entidad_id),
  unique nulls not distinct (nodo_id, estamento_id, nombre),
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action
);
comment on table public.ciclos is
  'Patrones que se repiten: cuarto turno (D-N-L-L), tercer turno, 24 h cada 6 días...';
comment on column public.ciclos.fin_de_semana is
  'Si la secuencia se hace el fin de semana. Si no, lo que le toca en sábado o domingo queda vacante y la secuencia sigue: la diagonal del D12 de Miramar, cada 6 días sin sábados ni domingos.';
create index ciclos_estamento_idx on public.ciclos (estamento_id);

create table public.pasos (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  ciclo_id uuid not null,
  orden integer not null check (orden between 0 and 365),
  tipo_turno_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (ciclo_id, orden),
  foreign key (ciclo_id, entidad_id) references public.ciclos (id, entidad_id) on delete cascade,
  foreign key (tipo_turno_id, entidad_id) references public.tipos_turno (id, entidad_id) on delete no action
);
comment on column public.pasos.tipo_turno_id is 'Vacío: día libre.';
create index pasos_tipo_idx on public.pasos (tipo_turno_id);

create table public.rotaciones (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  persona_id uuid not null,
  ciclo_id uuid not null,
  nodo_id uuid not null,
  estamento_id uuid not null,
  ancla date not null,
  desde date not null,
  hasta date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (hasta is null or hasta >= desde),
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete no action,
  foreign key (ciclo_id, entidad_id) references public.ciclos (id, entidad_id) on delete no action,
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action,
  constraint rotaciones_sin_solape exclude using gist (persona_id with =, daterange(desde, hasta, '[]') with &&)
);
comment on column public.rotaciones.ancla is 'Fecha en la que cae el paso 0 del ciclo para esta persona.';
create index rotaciones_ciclo_idx on public.rotaciones (ciclo_id);
create index rotaciones_nodo_idx on public.rotaciones (nodo_id, estamento_id);

-- Turnos fijos: lo que una persona hace siempre que se da un día, con prioridad
-- sobre las secuencias. En Miramar, quien hace todos los martes la tarde y la noche
-- de la guardia y el último sábado de cada mes la guardia entera, o quien hace la
-- guardia del primer y el segundo domingo de cada mes con la preguardia de la
-- mañana del sábado anterior.
create table public.fijos (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  persona_id uuid not null,
  nodo_id uuid not null,
  estamento_id uuid not null,
  tipo_turno_id uuid not null,
  dia_semana smallint not null check (dia_semana between 1 and 7),
  semanas smallint[] check (semanas is null or (cardinality(semanas) between 1 and 6 and semanas <@ array[-1, 1, 2, 3, 4, 5]::smallint[])),
  desplazamiento smallint not null default 0 check (desplazamiento between -6 and 6),
  desde_hora time,
  hasta_hora time,
  prioridad smallint not null default 1 check (prioridad between 1 and 99),
  desde date not null,
  hasta date,
  nota text check (char_length(nota) <= 300),
  activo boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (hasta is null or hasta >= desde),
  check ((desde_hora is null) = (hasta_hora is null) and (desde_hora is null or desde_hora <> hasta_hora)),
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete no action,
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action,
  foreign key (tipo_turno_id, entidad_id) references public.tipos_turno (id, entidad_id) on delete no action
);
comment on column public.fijos.dia_semana is 'Día de la semana que manda, de 1 (lunes) a 7 (domingo).';
comment on column public.fijos.semanas is
  'Cuáles de ese día en el mes: 1 a 5 (el primero, el segundo...) y -1 (el último). Vacío: todos.';
comment on column public.fijos.desplazamiento is
  'Días respecto del día que manda: -1 es el día antes (la preguardia del sábado de un domingo de guardia).';
comment on column public.fijos.desde_hora is
  'Con hasta_hora, la parte del turno que hace la persona (en la guardia de 09:00, la tarde y la noche son de 15:00 a 09:00); el resto queda sin cubrir. Vacías: el turno entero.';
comment on column public.fijos.prioridad is 'Se ponen antes los de número más bajo; todos van antes que las secuencias.';
create index fijos_nodo_idx on public.fijos (nodo_id, estamento_id);
create index fijos_persona_idx on public.fijos (persona_id);
create index fijos_tipo_idx on public.fijos (tipo_turno_id);

create table public.coberturas (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  nodo_id uuid not null,
  estamento_id uuid not null,
  tipo_turno_id uuid not null,
  clase text check (clase in ('laborable', 'fin_de_semana', 'festivo')),
  requeridas integer not null check (requeridas >= 0),
  tope integer check (tope is null or tope >= requeridas),
  reemplaza_tipo_id uuid,
  vigente_desde date,
  vigente_hasta date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  sin_tope boolean not null default false,
  unique nulls not distinct (nodo_id, estamento_id, tipo_turno_id, clase, vigente_desde),
  check (vigente_hasta is null or vigente_desde is null or vigente_hasta >= vigente_desde),
  check (reemplaza_tipo_id is null or reemplaza_tipo_id <> tipo_turno_id),
  constraint coberturas_sin_tope_ni_numero check (not sin_tope or tope is null),
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action,
  foreign key (tipo_turno_id, entidad_id) references public.tipos_turno (id, entidad_id) on delete no action,
  foreign key (reemplaza_tipo_id, entidad_id) references public.tipos_turno (id, entidad_id) on delete no action,
  constraint coberturas_sin_solape exclude using gist (
    nodo_id with =, estamento_id with =, tipo_turno_id with =, (coalesce(clase, '*')) with =,
    daterange(vigente_desde, vigente_hasta, '[]') with &&)
);
comment on table public.coberturas is
  'Cuántas personas lleva cada tipo de turno de una unidad y estamento según la clase de día (laborable, fin de semana o festivo; vacía: cualquiera). Sin tope, el tope es lo requerido, salvo que la fila diga sin_tope: entonces lo requerido es un mínimo y nadie sobra. La definen el director o los jefes (definir_cobertura). Un festivo sin fila propia usa la del fin de semana. La usan el cuadrante, el aviso de personas de más y el generador.';
comment on column public.coberturas.reemplaza_tipo_id is
  'Las personas que este turno lleve por encima de lo requerido ocupan el lugar de las de ese otro tipo, hasta lo que ese requiera: ese día no hace falta y no cuentan como de más. En Miramar, la guardia de 24 h que va con dos cubre entre semana el turno de 12 h y el fin de semana el de 6 h.';
comment on column public.coberturas.sin_tope is
  'Lo requerido es un mínimo y no hay tope: nadie sobra. En un hospital público, la mañana pide al menos 6 y vienen todos los que no libran.';
create index coberturas_tipo_idx on public.coberturas (tipo_turno_id);
create index coberturas_reemplaza_idx on public.coberturas (reemplaza_tipo_id);

-- Cómo escribe cada unidad su planilla de turnos. Se aprende al importarla la primera vez y lo
-- usan el importador y la planilla del mes que se descarga, que sale con el mismo aspecto.
create table public.formatos_planilla (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  nodo_id uuid not null,
  estamento_id uuid not null,
  definicion jsonb not null check (jsonb_typeof(definicion) = 'object' and definicion ? 'version'
    and jsonb_typeof(definicion -> 'franjas') = 'array' and jsonb_typeof(definicion -> 'tipos') = 'array'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, entidad_id),
  unique (nodo_id, estamento_id),
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action
);
comment on table public.formatos_planilla is
  'El formato de la planilla de una unidad y estamento: las franjas del día con su horario (en Miramar, mañana, tarde y noche), qué marca a cada tipo de turno (mayúsculas, un color), qué franjas van en la misma celda cuando llevan lo mismo y cómo se resuelve un nombre sin marca conocida o un tramo que falta. No guarda nombres de personas: esos van en nombres_planilla.';
create index formatos_planilla_estamento_idx on public.formatos_planilla (estamento_id);

create table public.nombres_planilla (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  formato_id uuid not null,
  texto text not null check (char_length(btrim(texto)) between 1 and 80),
  persona_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (formato_id, entidad_id) references public.formatos_planilla (id, entidad_id) on delete cascade,
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete cascade
);
comment on table public.nombres_planilla is
  'Cómo llama la planilla de una unidad a una persona cuando no basta con su apellido: un apodo, un segundo apellido o dos personas con el mismo. Al suprimir los datos de una persona se borran sus nombres en las planillas.';
create unique index nombres_planilla_texto_idx on public.nombres_planilla (formato_id, lower(btrim(texto)));
create index nombres_planilla_persona_idx on public.nombres_planilla (persona_id);

create table public.turnos (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  nodo_id uuid not null,
  estamento_id uuid not null,
  tipo_turno_id uuid not null,
  persona_id uuid,
  persona_publicada_id uuid,
  inicio timestamptz not null,
  fin timestamptz not null,
  estado text not null default 'borrador'
    check (estado in ('borrador', 'publicado', 'realizado', 'fraccionado', 'anulado')),
  origen text not null default 'manual'
    check (origen in ('manual', 'ciclo', 'fijo', 'generador', 'permuta', 'traspaso', 'fraccionamiento', 'oferta', 'ajuste')),
  turno_origen_id uuid,
  publicado_en timestamptz,
  nota text check (char_length(nota) <= 500),
  exceso_motivo text check (char_length(btrim(exceso_motivo)) between 3 and 500),
  exceso_por uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, entidad_id),
  constraint fin_despues_de_inicio check (fin > inicio),
  check ((exceso_motivo is null) = (exceso_por is null)),
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action,
  foreign key (tipo_turno_id, entidad_id) references public.tipos_turno (id, entidad_id) on delete no action,
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete no action,
  foreign key (persona_publicada_id, entidad_id) references public.personas (id, entidad_id)
    on delete set null (persona_publicada_id),
  foreign key (turno_origen_id, entidad_id) references public.turnos (id, entidad_id) on delete no action,
  foreign key (exceso_por, entidad_id) references public.personas (id, entidad_id) on delete no action,
  -- una persona no puede tener dos turnos vivos que se crucen
  constraint turnos_sin_solape exclude using gist (persona_id with =, tstzrange(inicio, fin, '[)') with &&)
    where (persona_id is not null and estado in ('borrador', 'publicado', 'realizado'))
);
comment on column public.turnos.persona_id is 'Vacío: turno sin cubrir.';
comment on column public.turnos.persona_publicada_id is
  'Quién lo tenía al publicarse; si cambia, el cuadrante lo marca como cambiado.';
comment on column public.turnos.turno_origen_id is 'En un tramo de un turno fraccionado, el turno original.';
comment on column public.turnos.nota is 'La ve todo el equipo: nunca datos de salud.';
comment on column public.turnos.exceso_motivo is
  'Por qué este turno lleva a alguien más de lo que prevé la cobertura (por ejemplo, un refuerzo). Lo escribe quien lo asigna y lo ve todo el equipo: nunca datos de salud.';
create index turnos_nodo_inicio_idx on public.turnos (nodo_id, estamento_id, inicio);
create index turnos_persona_inicio_idx on public.turnos (persona_id, inicio);
create index turnos_tipo_idx on public.turnos (tipo_turno_id);
create index turnos_origen_idx on public.turnos (turno_origen_id);
create index turnos_publicados_vencidos_idx on public.turnos (fin) where estado = 'publicado';


-- 3. Solicitudes, ofertas y ausencias -------------------------------------

create table public.solicitudes (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  nodo_id uuid not null,
  estamento_id uuid not null,
  tipo text not null check (tipo in ('permuta', 'traspaso', 'fraccionamiento', 'horas')),
  solicitante_id uuid not null,
  estado text not null default 'pendiente_colega'
    check (estado in ('pendiente_colega', 'pendiente_jefe', 'aprobada', 'rechazada', 'cancelada', 'caducada')),
  mensaje text check (char_length(mensaje) <= 500),
  caduca_en timestamptz,
  resuelta_por uuid,
  resuelta_en timestamptz,
  motivo text check (char_length(motivo) <= 1000),
  forzada boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, entidad_id),
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action,
  foreign key (solicitante_id, entidad_id) references public.personas (id, entidad_id) on delete no action,
  foreign key (resuelta_por, entidad_id) references public.personas (id, entidad_id) on delete no action
);
comment on column public.solicitudes.forzada is 'Se aprobó incumpliendo una regla relativa, con motivo.';
create index solicitudes_solicitante_idx on public.solicitudes (solicitante_id, created_at desc);
create index solicitudes_nodo_estado_idx on public.solicitudes (nodo_id, estado);
create index solicitudes_pendientes_idx on public.solicitudes (caduca_en)
  where estado in ('pendiente_colega', 'pendiente_jefe');

create table public.partes (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  solicitud_id uuid not null,
  turno_id uuid not null,
  inicio timestamptz not null,
  fin timestamptz not null,
  cede_id uuid not null,
  recibe_id uuid not null,
  aceptada_en timestamptz,
  rechazada_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (fin > inicio),
  foreign key (solicitud_id, entidad_id) references public.solicitudes (id, entidad_id) on delete cascade,
  foreign key (turno_id, entidad_id) references public.turnos (id, entidad_id) on delete no action,
  foreign key (cede_id, entidad_id) references public.personas (id, entidad_id) on delete no action,
  foreign key (recibe_id, entidad_id) references public.personas (id, entidad_id) on delete no action
);
comment on table public.partes is
  'Qué se mueve en cada solicitud. Traspaso: una parte. Permuta: dos (una por turno). Fraccionamiento: un tramo por parte. Horas: una parte con el horario corregido.';
create index partes_solicitud_idx on public.partes (solicitud_id);
create index partes_turno_idx on public.partes (turno_id);
create index partes_cede_idx on public.partes (cede_id);
create index partes_recibe_idx on public.partes (recibe_id);

create table public.ofertas (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  nodo_id uuid not null,
  estamento_id uuid not null,
  turno_id uuid not null,
  creada_por uuid not null,
  alcance text not null default 'abierta' check (alcance in ('abierta', 'dirigida')),
  criterio text not null default 'reparto' check (criterio in ('reparto', 'primero')),
  estado text not null default 'abierta' check (estado in ('abierta', 'asignada', 'cerrada', 'anulada')),
  cierra_en timestamptz,
  asignada_a uuid,
  asignada_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, entidad_id),
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action,
  foreign key (turno_id, entidad_id) references public.turnos (id, entidad_id) on delete no action,
  foreign key (creada_por, entidad_id) references public.personas (id, entidad_id) on delete no action,
  foreign key (asignada_a, entidad_id) references public.personas (id, entidad_id) on delete no action
);
comment on column public.ofertas.criterio is
  'reparto: el jefe elige entre los interesados. primero: se asigna a quien se apuntó antes.';
create unique index ofertas_una_abierta_por_turno_idx on public.ofertas (turno_id) where estado = 'abierta';
create index ofertas_nodo_estado_idx on public.ofertas (nodo_id, estamento_id, estado);

create table public.destinatarios (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  oferta_id uuid not null,
  persona_id uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (oferta_id, persona_id),
  foreign key (oferta_id, entidad_id) references public.ofertas (id, entidad_id) on delete cascade,
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete no action
);
comment on table public.destinatarios is 'Personas a las que va una oferta dirigida.';
create index destinatarios_persona_idx on public.destinatarios (persona_id);

create table public.intereses (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  oferta_id uuid not null,
  persona_id uuid not null,
  marcado_en timestamptz not null default clock_timestamp(),
  estado text not null default 'activo' check (estado in ('activo', 'retirado', 'elegido', 'descartado')),
  retirado_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (oferta_id, persona_id),
  foreign key (oferta_id, entidad_id) references public.ofertas (id, entidad_id) on delete cascade,
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete no action
);
comment on column public.intereses.marcado_en is
  'Hora exacta (reloj del servidor, al microsegundo) en que la persona se apuntó.';
create index intereses_oferta_idx on public.intereses (oferta_id, marcado_en);
create index intereses_persona_idx on public.intereses (persona_id);

create table public.ausencias (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  persona_id uuid not null,
  tipo text not null check (tipo in ('vacaciones', 'permiso', 'curso_congreso', 'otro', 'no_disponible', 'reduccion')),
  detalle text check (char_length(detalle) between 3 and 200),
  inicio timestamptz not null,
  fin timestamptz not null,
  estado text not null default 'solicitada' check (estado in ('solicitada', 'aprobada', 'rechazada', 'anulada')),
  resuelta_por uuid,
  resuelta_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (fin > inicio),
  constraint ausencias_otro_dice_que_es check (tipo <> 'otro' or detalle is not null),
  constraint ausencias_no_disponible_sin_detalle check (tipo <> 'no_disponible' or detalle is null),
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete no action,
  foreign key (resuelta_por, entidad_id) references public.personas (id, entidad_id) on delete no action,
  constraint ausencias_sin_solape exclude using gist (persona_id with =, tstzrange(inicio, fin, '[)') with &&)
    where (estado in ('solicitada', 'aprobada'))
);
-- Ausencias que bloquean: la baja (en Chile, licencia médica), las vacaciones, los
-- permisos y los días de reducción de jornada. Dejan los turnos por cubrir, y mientras
-- duran nadie le pone turnos a esa persona: ni el jefe, ni un colega, ni el generador.
-- Un curso, un congreso u otra ausencia solo avisan: la guardia sigue a nombre de quien
-- la tiene.
create or replace function public._ausencia_bloquea(p_tipo text)
returns boolean
language sql immutable
set search_path = public, extensions, pg_temp
as $$
  select p_tipo in ('no_disponible', 'vacaciones', 'permiso', 'reduccion')
$$;

comment on column public.ausencias.tipo is
  'Una baja o licencia médica se registra como no_disponible, sin detalle. Nunca se guarda el motivo clínico. Un día de reducción de jornada es reduccion: gasta la bolsa de su reducción (tabla reducciones) y, como las vacaciones, lo aprueba el jefe.';
comment on column public.ausencias.detalle is
  'Qué es, en palabras de quien la pide (por ejemplo, el nombre del congreso). Obligatorio en otro y prohibido en no_disponible, para que una baja no deje rastro clínico. Lo ven la persona y quien la gestiona; el equipo solo ve que no está disponible.';
create index ausencias_persona_idx on public.ausencias (persona_id, inicio);

create table public.reducciones (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  persona_id uuid not null,
  porcentaje numeric(5,2) not null check (porcentaje > 0 and porcentaje < 100),
  desde date not null,
  hasta date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reducciones_fechas check (hasta >= desde),
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete no action,
  constraint reducciones_sin_solape exclude using gist (persona_id with =, daterange(desde, hasta, '[]') with &&)
);
comment on table public.reducciones is
  'Reducción de jornada de una persona en un periodo, un mes o el año: el porcentaje de la jornada ordinaria que deja de hacer. Le da una bolsa de horas, ese porcentaje de las horas de jornada ordinaria del periodo, que gasta en los días que elige (ausencias de tipo reduccion). Si el periodo es el año, puede gastar más un mes que otro.';
create index reducciones_persona_idx on public.reducciones (persona_id, desde);

create table public.peticiones (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  persona_id uuid not null,
  nodo_id uuid not null,
  estamento_id uuid not null,
  ejercicio integer not null check (ejercicio between 2000 and 2100),
  periodo integer not null check (periodo between 1 and 12),
  guardias_min integer not null check (guardias_min >= 0),
  guardias_max integer not null,
  nota text check (char_length(nota) <= 300),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint peticiones_min_max check (guardias_max >= guardias_min),
  unique (persona_id, nodo_id, estamento_id, ejercicio, periodo),
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete no action,
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action
);
comment on table public.peticiones is
  'Lo que pide cada persona para un mes: cuántas guardias como mínimo y como máximo. El generador las reparte dentro de esos límites; quien no pide nada ese mes no recibe guardias del generador.';
create index peticiones_nodo_idx on public.peticiones (nodo_id, estamento_id, ejercicio, periodo);


-- 4. Reglas ---------------------------------------------------------------

create table public.reglas_catalogo (
  id uuid primary key default gen_random_uuid(),
  clave text not null unique check (clave ~ '^[a-z_]+$'),
  nombre text not null,
  ayuda text not null,
  formato jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.reglas_catalogo is
  'Reglas que el motor sabe evaluar. Solo entra una regla aquí cuando su evaluación ya existe.';

create table public.reglas (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  clave text not null references public.reglas_catalogo (clave) on update cascade on delete no action,
  nodo_id uuid not null,
  estamento_id uuid,
  persona_id uuid,
  valores jsonb not null check (jsonb_typeof(valores) = 'object'),
  dureza text not null check (dureza in ('absoluta', 'relativa', 'preferencia')),
  compensable boolean not null default false,
  fuente text check (char_length(fuente) <= 200),
  vigente_desde date,
  vigente_hasta date,
  activa boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, entidad_id),
  check (vigente_hasta is null or vigente_desde is null or vigente_hasta >= vigente_desde),
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action,
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete no action
);
comment on table public.reglas is
  'Una regla vale en su nodo y en todo lo que cuelga de él. Cada regla se evalúa por separado, así que un nodo de abajo puede endurecer una regla de arriba pero no ablandarla.';
comment on column public.reglas.dureza is
  'absoluta: bloquea. relativa: deja hacer con motivo y queda registrada. preferencia: solo orienta.';
create index reglas_nodo_idx on public.reglas (nodo_id);
create index reglas_estamento_idx on public.reglas (estamento_id);
create index reglas_persona_idx on public.reglas (persona_id);
create index reglas_clave_idx on public.reglas (clave);

create table public.incumplimientos (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  regla_id uuid not null,
  persona_id uuid not null,
  turno_id uuid not null,
  dureza text not null check (dureza in ('absoluta', 'relativa', 'preferencia')),
  minutos_faltantes integer,
  detalle text not null,
  forzado_por uuid,
  motivo text not null check (char_length(btrim(motivo)) between 3 and 500),
  compensable boolean not null,
  compensado_en timestamptz,
  compensado_por uuid,
  nota text check (char_length(nota) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (regla_id, entidad_id) references public.reglas (id, entidad_id) on delete no action,
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete no action,
  foreign key (turno_id, entidad_id) references public.turnos (id, entidad_id) on delete no action,
  foreign key (forzado_por, entidad_id) references public.personas (id, entidad_id) on delete no action,
  foreign key (compensado_por, entidad_id) references public.personas (id, entidad_id) on delete no action
);
comment on column public.incumplimientos.minutos_faltantes is
  'En un descanso no cumplido, los minutos que quedan por compensar.';
create index incumplimientos_persona_idx on public.incumplimientos (persona_id);
create index incumplimientos_turno_idx on public.incumplimientos (turno_id);
create index incumplimientos_regla_idx on public.incumplimientos (regla_id);
create index incumplimientos_pendientes_idx on public.incumplimientos (entidad_id)
  where compensable and compensado_en is null;


-- 5. Horas ----------------------------------------------------------------

create table public.movimientos (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  persona_id uuid not null,
  nodo_id uuid not null,
  estamento_id uuid not null,
  fecha date not null,
  ejercicio integer generated always as (extract(year from fecha)::integer) stored,
  periodo integer generated always as (extract(month from fecha)::integer) stored,
  tipo text not null check (tipo in ('realizado', 'cambio_hora', 'saldo_anterior', 'pago_extra', 'ajuste')),
  minutos integer not null check (minutos <> 0),
  en_jornada boolean not null default true,
  turno_id uuid,
  motivo text check (char_length(motivo) <= 500),
  autor_id uuid,
  created_at timestamptz not null default now(),
  check (tipo <> 'pago_extra' or minutos < 0),
  check (tipo not in ('realizado', 'cambio_hora') or turno_id is not null),
  check (tipo not in ('saldo_anterior', 'pago_extra', 'ajuste') or autor_id is not null),
  check (tipo <> 'ajuste' or char_length(btrim(motivo)) >= 3),
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete no action,
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action,
  foreign key (turno_id, entidad_id) references public.turnos (id, entidad_id) on delete no action,
  foreign key (autor_id, entidad_id) references public.personas (id, entidad_id) on delete no action
);
comment on table public.movimientos is
  'Libro de horas. Solo se añaden filas: una corrección es otro movimiento. Sin updated_at porque nunca cambia.';
comment on column public.movimientos.minutos is
  'Efecto sobre el saldo. pago_extra va en negativo: horas que se pagaron y salen del saldo.';
comment on column public.movimientos.fecha is 'Día local del inicio del turno; decide el mes y el año.';
create index movimientos_persona_idx on public.movimientos (persona_id, ejercicio, periodo);
create index movimientos_nodo_idx on public.movimientos (nodo_id, estamento_id, ejercicio, periodo);
create index movimientos_turno_idx on public.movimientos (turno_id);
create index movimientos_autor_idx on public.movimientos (autor_id);

create table public.cierres (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  nodo_id uuid not null,
  estamento_id uuid not null,
  ejercicio integer not null check (ejercicio between 2000 and 2100),
  periodo integer not null check (periodo between 1 and 12),
  cerrado_por uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (nodo_id, estamento_id, ejercicio, periodo),
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action,
  foreign key (cerrado_por, entidad_id) references public.personas (id, entidad_id) on delete no action
);
comment on table public.cierres is
  'Mes cerrado para un nodo (y su subárbol) y un estamento. Lo que llega después se anota en el mes en curso.';
create index cierres_estamento_idx on public.cierres (estamento_id);

create table public.validaciones (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  nodo_id uuid not null,
  estamento_id uuid not null,
  ejercicio integer not null check (ejercicio between 2000 and 2100),
  periodo integer not null check (periodo between 1 and 12),
  validado_por uuid not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (nodo_id, estamento_id, ejercicio, periodo),
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action,
  foreign key (validado_por, entidad_id) references public.personas (id, entidad_id) on delete no action
);
comment on table public.validaciones is
  'Mes validado por el jefe en una unidad y estamento (validar_mes). Hasta entonces lo publicado sale como tentativo; sin validar, el mes no se cierra.';
create index validaciones_estamento_idx on public.validaciones (estamento_id);

create table public.festivos (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  nodo_id uuid,
  fecha date not null,
  nombre text not null check (char_length(btrim(nombre)) between 1 and 80),
  ambito text check (ambito in ('nacional', 'regional', 'local')),
  origen text not null default 'manual' check (origen in ('manual', 'calendario_publico')),
  estado text not null default 'confirmado' check (estado in ('propuesto', 'confirmado', 'descartado')),
  fuente text check (char_length(fuente) <= 120),
  cada_anio boolean not null default false,
  revisado_por uuid,
  revisado_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  pascua smallint,
  unique nulls not distinct (entidad_id, nodo_id, fecha),
  check (not cada_anio or origen = 'manual'),
  constraint festivos_pascua_check check (pascua is null or (cada_anio and pascua between -63 and 63)),
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (revisado_por, entidad_id) references public.personas (id, entidad_id) on delete no action
);
comment on column public.festivos.nodo_id is 'Vacío: festivo de toda la entidad. Con nodo: vale para ese nodo y lo que cuelga de él.';
comment on column public.festivos.cada_anio is
  'Se repite todos los años desde su fecha, sin volver a añadirlo: el mismo día (en Miramar, el 24 y el 31 de diciembre, o un festivo local de fecha fija como San Sebastián en Palma) o, si dice pascua, el mismo día respecto de la Semana Santa. Solo los manuales: si se dice de uno del calendario público, pasa a manual y el calendario deja de proponer ese día.';
comment on column public.festivos.pascua is
  'Si se repite con la Semana Santa: días desde el domingo de Pascua (Jueves Santo -3, Viernes Santo -2, Lunes de Pascua 1). Cada año cae ese día respecto de la Pascua de ese año. Vacío: se repite en la misma fecha.';
comment on column public.festivos.origen is
  'calendario_publico: lo trajo el sistema para el país y la región del nodo (proponer_festivos). manual: lo añadió una persona, por ejemplo un festivo local, o era del calendario y alguien dijo que se repite cada año (fuente sigue diciendo de dónde vino).';
comment on column public.festivos.estado is
  'propuesto: llegó del calendario público y nadie lo ha revisado; ya cuenta como festivo. confirmado: revisado o añadido a mano. descartado: el calendario oficial no lo trae (por ejemplo, un domingo que no se traslada) y no cuenta.';
create index festivos_nodo_idx on public.festivos (nodo_id);
create index festivos_fecha_idx on public.festivos (entidad_id, fecha);

create table public.tarifas (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  nodo_id uuid not null,
  tipo_turno_id uuid not null,
  clase text not null check (clase in ('laborable', 'fin_de_semana', 'festivo')),
  importe_hora bigint not null check (importe_hora >= 0),
  moneda text not null check (moneda ~ '^[A-Z]{3}$'),
  vigente_desde date not null,
  vigente_hasta date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (vigente_hasta is null or vigente_hasta >= vigente_desde),
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (tipo_turno_id, entidad_id) references public.tipos_turno (id, entidad_id) on delete no action,
  constraint tarifas_sin_solape exclude using gist (
    nodo_id with =, tipo_turno_id with =, clase with =,
    daterange(vigente_desde, vigente_hasta, '[]') with &&)
);
comment on column public.tarifas.importe_hora is
  'Valor de una hora en la unidad menor de la moneda: céntimos si es EUR, pesos si es CLP.';
create index tarifas_tipo_idx on public.tarifas (tipo_turno_id);


-- 6. Lo personal y los avisos ---------------------------------------------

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

create table public.turnos_externos (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  lugar text not null check (char_length(btrim(lugar)) between 1 and 120),
  inicio timestamptz not null,
  fin timestamptz not null,
  importe bigint check (importe >= 0),
  moneda text check (moneda ~ '^[A-Z]{3}$'),
  nota text check (char_length(nota) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  tipo_externo_id uuid,
  check (fin > inicio),
  check ((importe is null) = (moneda is null)),
  constraint turnos_externos_tipo_fkey foreign key (tipo_externo_id, usuario_id)
    references public.tipos_externos (id, usuario_id) on delete set null (tipo_externo_id)
);
comment on table public.turnos_externos is
  'Agenda personal: turnos de otros trabajos. Solo los ve su dueño; ningún centro tiene acceso.';
comment on column public.turnos_externos.importe is 'Lo que se cobra por ese turno, en la unidad menor de la moneda.';
comment on column public.turnos_externos.tipo_externo_id is
  'Su tipo propio, si tiene: de ahí salen la sigla y el color. Sin tipo, sale como «Fuera».';
create index turnos_externos_usuario_idx on public.turnos_externos (usuario_id, inicio);
create index turnos_externos_tipo_idx on public.turnos_externos (tipo_externo_id);

create table public.calendarios (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references auth.users (id) on delete cascade,
  token_hash text not null unique,
  incluir_externos boolean not null default false,
  revocado_en timestamptz,
  usado_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on column public.calendarios.token_hash is
  'SHA-256 del enlace secreto. El enlace solo se muestra una vez, al crearlo.';
create index calendarios_usuario_idx on public.calendarios (usuario_id);

create table public.avisos (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  persona_id uuid not null,
  tipo text not null check (char_length(tipo) between 1 and 40),
  asunto text not null check (char_length(asunto) between 1 and 160),
  cuerpo text check (char_length(cuerpo) <= 1000),
  enlace text check (char_length(enlace) <= 300),
  visto_en timestamptz,
  push_en timestamptz,
  correo_en timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete cascade
);
create index avisos_persona_idx on public.avisos (persona_id, created_at desc);

create table public.suscripciones_push (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  clave_auth text not null,
  dispositivo text check (char_length(dispositivo) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index suscripciones_push_usuario_idx on public.suscripciones_push (usuario_id);


-- 7. Registro de cambios --------------------------------------------------

create table public.cambios (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null,
  nodo_id uuid,
  estamento_id uuid,
  tabla text not null,
  fila_id uuid not null,
  evento text not null check (evento in ('alta', 'cambio', 'baja')),
  previo jsonb,
  nuevo jsonb,
  autor uuid,
  created_at timestamptz not null default now()
);
comment on table public.cambios is
  'Quién cambió qué y cuándo. Solo se añaden filas. entidad_id sin llave foránea para que borrar una entidad entera no choque con su propio registro.';
create index cambios_entidad_idx on public.cambios (entidad_id, created_at desc);
create index cambios_fila_idx on public.cambios (tabla, fila_id, created_at);


-- 8. Funciones de acceso --------------------------------------------------

create or replace function public.mis_personas()
returns setof uuid
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select p.id from public.personas p
  where p.usuario_id = (select auth.uid()) and p.activo
$$;

create or replace function public.mi_persona(p_entidad uuid)
returns uuid
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select p.id from public.personas p
  where p.usuario_id = (select auth.uid()) and p.activo and p.entidad_id = p_entidad
$$;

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

-- ¿Trabajo en este nodo o en uno que lo contiene? Lo da un contrato vigente.
create or replace function public.es_integrante(p_nodo uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1
    from public.contratos k
    join public.personas p on p.id = k.persona_id and p.activo
    join public.nodos kn on kn.id = k.nodo_id
    join public.nodos t on t.id = p_nodo
    where p.usuario_id = (select auth.uid())
      and t.ruta <@ kn.ruta
      and (k.vigente_hasta is null or k.vigente_hasta >= current_date))
$$;

-- Las dos siguientes devuelven todo el alcance de una vez. En las tablas
-- grandes (turnos, movimientos) las reglas de acceso las usan con "in (select ...)",
-- que Postgres calcula una sola vez por consulta en vez de fila por fila.
create or replace function public.nodos_de_mi_equipo()
returns setof uuid
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select distinct t.id
  from public.contratos k
  join public.personas p on p.id = k.persona_id and p.activo
  join public.nodos kn on kn.id = k.nodo_id
  join public.nodos t on t.entidad_id = kn.entidad_id and t.ruta <@ kn.ruta
  where p.usuario_id = (select auth.uid())
    and (k.vigente_hasta is null or k.vigente_hasta >= current_date)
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

create or replace function public._es_integrante_de(p_persona uuid, p_nodo uuid, p_estamento uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1
    from public.contratos k
    join public.personas p on p.id = k.persona_id and p.activo
    join public.nodos kn on kn.id = k.nodo_id
    join public.nodos t on t.id = p_nodo
    where k.persona_id = p_persona
      and k.estamento_id = p_estamento
      and t.ruta <@ kn.ruta
      and (k.vigente_hasta is null or k.vigente_hasta >= current_date))
$$;

-- ¿Tengo esta capacidad sobre alguno de los contratos de esa persona?
create or replace function public._puede_sobre_persona(p_capacidad text, p_persona uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
      select 1 from public.contratos k
      where k.persona_id = p_persona and public.puede(p_capacidad, k.nodo_id, k.estamento_id))
    or exists (
      select 1 from public.personas p
      where p.id = p_persona and public.es_administrador(p.entidad_id))
$$;

create or replace function public._puedo_ver_solicitud(p_solicitud uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1 from public.solicitudes s
    where s.id = p_solicitud
      and (s.solicitante_id in (select public.mis_personas())
        or exists (
          select 1 from public.partes pa
          where pa.solicitud_id = s.id
            and (pa.cede_id in (select public.mis_personas()) or pa.recibe_id in (select public.mis_personas())))
        or public.puede('ver', s.nodo_id, s.estamento_id)))
$$;

create or replace function public._gestiona_oferta(p_oferta uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1 from public.ofertas o
    where o.id = p_oferta and public.puede('gestionar', o.nodo_id, o.estamento_id))
$$;

create or replace function public._es_destinatario(p_oferta uuid)
returns boolean
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select exists (
    select 1 from public.destinatarios d
    where d.oferta_id = p_oferta and d.persona_id in (select public.mis_personas()))
$$;

-- Ajustes que valen para un nodo: los del nodo más cercano hacia arriba.
create or replace function public.ajustes_de(p_nodo uuid)
returns public.ajustes
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select a.*
  from public.ajustes a
  join public.nodos an on an.id = a.nodo_id
  join public.nodos n on n.id = p_nodo
  where n.ruta <@ an.ruta
  order by nlevel(an.ruta) desc
  limit 1
$$;

-- Nodo del que salen los festivos de otro: el más cercano hacia arriba que dice su país.
create or replace function public.calendario_de(p_nodo uuid)
returns uuid
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select an.id
  from public.nodos an
  join public.nodos n on n.id = p_nodo
  where n.ruta <@ an.ruta and an.pais is not null
  order by nlevel(an.ruta) desc
  limit 1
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

-- Clase de un día en un nodo: festivo, fin de semana o laborable.
create or replace function public._clase_dia(p_nodo uuid, p_fecha date)
returns text
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select case
    when exists (select 1 from public._festivo_de(p_nodo, p_fecha)) then 'festivo'
    when extract(isodow from p_fecha) in (6, 7) then 'fin_de_semana'
    else 'laborable'
  end
$$;

-- Lo previsto para un tipo de turno un día de una clase dada: personas
-- requeridas, tope y el turno cuyo lugar ocupan las personas de más. Vale la
-- fila de esa clase; un festivo sin fila propia usa la del fin de semana, y
-- después la que vale para cualquier día. Sin ninguna, no hay límite (vacío). Una
-- fila sin tope pide un mínimo y deja el tope vacío: nadie sobra.
create or replace function public._cobertura_clase(p_nodo uuid, p_estamento uuid, p_tipo uuid, p_fecha date, p_clase text)
returns table (requeridas integer, tope integer, reemplaza uuid)
language sql stable security definer rows 1
set search_path = public, extensions, pg_temp
as $$
  select co.requeridas, case when co.sin_tope then null else coalesce(co.tope, co.requeridas) end, co.reemplaza_tipo_id
  from public.coberturas co
  where co.nodo_id = p_nodo and co.estamento_id = p_estamento and co.tipo_turno_id = p_tipo
    and (co.vigente_desde is null or co.vigente_desde <= p_fecha)
    and (co.vigente_hasta is null or co.vigente_hasta >= p_fecha)
    and (co.clase = p_clase or (p_clase = 'festivo' and co.clase = 'fin_de_semana') or co.clase is null)
  order by case when co.clase = p_clase then 0 when co.clase is null then 2 else 1 end
  limit 1
$$;

-- «martes 02/03/2027»
create or replace function public._dia_texto(p_fecha date)
returns text
language sql immutable
set search_path = public, extensions, pg_temp
as $$
  select (array['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'])[extract(isodow from p_fecha)::integer]
    || ' ' || to_char(p_fecha, 'DD/MM/YYYY')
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

create or replace function public._gestores_de_persona(p_persona uuid)
returns uuid[]
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select coalesce(array_agg(distinct g), '{}')
  from public.contratos k
  cross join lateral unnest(public._gestores(k.nodo_id, k.estamento_id)) g
  where k.persona_id = p_persona
    and (k.vigente_hasta is null or k.vigente_hasta >= current_date)
$$;

create or replace function public._nombre(p_persona uuid)
returns text
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select concat_ws(' ', p.nombre, p.apellidos) from public.personas p where p.id = p_persona
$$;

create or replace function public._describir_tramo(p_turno uuid, p_inicio timestamptz, p_fin timestamptz)
returns text
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select format('%s del %s a las %s',
    tt.nombre,
    to_char(p_inicio at time zone n.zona_horaria, 'DD/MM/YYYY HH24:MI'),
    to_char(p_fin at time zone n.zona_horaria, 'HH24:MI'))
  from public.turnos t
  join public.tipos_turno tt on tt.id = t.tipo_turno_id
  join public.nodos n on n.id = t.nodo_id
  where t.id = p_turno
$$;

create or replace function public._describir_turno(p_turno uuid)
returns text
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select public._describir_tramo(t.id, t.inicio, t.fin) from public.turnos t where t.id = p_turno
$$;

-- Zona horaria con la que se le escriben fechas a una persona: la de su contrato vigente.
create or replace function public._zona_de_persona(p_persona uuid)
returns text
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select coalesce((
    select n.zona_horaria
    from public.contratos k
    join public.nodos n on n.id = k.nodo_id
    where k.persona_id = p_persona
    order by (k.vigente_hasta is null or k.vigente_hasta >= current_date) desc, k.vigente_desde desc
    limit 1), 'UTC')
$$;

create or replace function public._avisar(p_personas uuid[], p_tipo text, p_asunto text, p_cuerpo text, p_enlace text)
returns void
language sql security definer
set search_path = public, extensions, pg_temp
as $$
  insert into public.avisos (entidad_id, persona_id, tipo, asunto, cuerpo, enlace)
  select p.entidad_id, p.id, p_tipo, p_asunto, left(p_cuerpo, 1000), p_enlace
  from public.personas p
  where p.id = any (p_personas) and p.activo
$$;


-- 9. Disparadores ---------------------------------------------------------

create or replace function public._nodos_antes()
returns trigger
language plpgsql
set search_path = public, extensions, pg_temp
as $$
declare
  v_padre public.nodos;
begin
  -- actualización en cascada desde _nodos_despues: la ruta ya viene calculada
  if tg_op = 'UPDATE' and pg_trigger_depth() > 1 then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.entidad_id <> old.entidad_id then
    raise exception 'Un nodo no puede cambiar de entidad.';
  end if;
  if tg_op = 'UPDATE' and new.padre_id is not distinct from old.padre_id then
    new.ruta := old.ruta;
  elsif new.padre_id is null then
    new.ruta := text2ltree(replace(new.id::text, '-', '_'));
  else
    select * into v_padre from public.nodos where id = new.padre_id;
    if not found then
      raise exception 'El nodo padre no existe.';
    end if;
    if tg_op = 'UPDATE' and v_padre.ruta <@ old.ruta then
      raise exception 'Un nodo no puede quedar dentro de sí mismo.';
    end if;
    new.ruta := v_padre.ruta || text2ltree(replace(new.id::text, '-', '_'));
    new.zona_horaria := coalesce(new.zona_horaria, v_padre.zona_horaria);
  end if;
  if new.zona_horaria is null then
    raise exception 'Falta la zona horaria del nodo.';
  end if;
  if not exists (select 1 from pg_timezone_names where name = new.zona_horaria) then
    raise exception 'Zona horaria desconocida: %.', new.zona_horaria;
  end if;
  return new;
end
$$;

create trigger nodos_antes before insert or update on public.nodos
  for each row execute function public._nodos_antes();

create or replace function public._nodos_despues()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if new.padre_id is null then
      insert into public.ajustes (entidad_id, nodo_id) values (new.entidad_id, new.id)
      on conflict (nodo_id) do nothing;
    end if;
  elsif new.ruta is distinct from old.ruta then
    update public.nodos
    set ruta = new.ruta || subpath(ruta, nlevel(old.ruta))
    where ruta <@ old.ruta and id <> new.id;
  end if;
  return null;
end
$$;

create trigger nodos_despues after insert or update on public.nodos
  for each row execute function public._nodos_despues();

create or replace function public._turnos_validar()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if tg_op = 'INSERT'
     or new.tipo_turno_id <> old.tipo_turno_id
     or new.nodo_id <> old.nodo_id
     or new.estamento_id <> old.estamento_id then
    if not exists (
      select 1
      from public.tipos_turno tt
      join public.nodos tn on tn.id = tt.nodo_id
      join public.nodos n on n.id = new.nodo_id
      where tt.id = new.tipo_turno_id
        and n.ruta <@ tn.ruta
        and (tt.estamento_id is null or tt.estamento_id = new.estamento_id)) then
      raise exception 'Ese tipo de turno no corresponde a este nodo o estamento.';
    end if;
  end if;
  return new;
end
$$;

create trigger turnos_validar before insert or update on public.turnos
  for each row execute function public._turnos_validar();

-- Nadie entra en un turno durante una baja, unas vacaciones o un permiso aprobados, venga
-- de donde venga: el jefe, un colega, el generador o la planilla. Lo que ya tenía sigue a
-- su nombre, por cambiar, hasta que otro lo haga. Un curso o un congreso no bloquean.
create or replace function public._turnos_disponible()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_zona text;
begin
  if new.persona_id is null or new.estado not in ('borrador', 'publicado') then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.persona_id is not distinct from old.persona_id
     and new.inicio = old.inicio and new.fin = old.fin then
    return new;
  end if;
  if exists (
    select 1 from public.ausencias a
    where a.persona_id = new.persona_id and a.estado = 'aprobada' and public._ausencia_bloquea(a.tipo)
      and a.inicio < new.fin and a.fin > new.inicio) then
    select n.zona_horaria into v_zona from public.nodos n where n.id = new.nodo_id;
    raise exception '% no está disponible el %.', public._nombre(new.persona_id),
      to_char(new.inicio at time zone v_zona, 'DD/MM/YYYY');
  end if;
  return new;
end
$$;

create trigger turnos_disponible before insert or update of persona_id, inicio, fin on public.turnos
  for each row execute function public._turnos_disponible();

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

-- Libro de horas: cada turno realizado deja hasta tres apuntes. "realizado"
-- con los minutos de reloj local, otro "realizado" con el pase de guardia si
-- quien lo hizo lo cierra, y "cambio_hora" con la hora de más o de menos si el
-- turno cruzó un cambio de hora. Si el turno cambia, se revierte lo anterior y
-- se apunta lo nuevo.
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

create or replace function public._turnos_horas()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_viejo boolean := tg_op = 'UPDATE' and old.estado = 'realizado' and old.persona_id is not null;
  v_nuevo boolean := tg_op in ('INSERT', 'UPDATE') and new.estado = 'realizado' and new.persona_id is not null;
begin
  if tg_op = 'UPDATE' and v_viejo and v_nuevo
     and old.persona_id = new.persona_id and old.inicio = new.inicio and old.fin = new.fin
     and old.tipo_turno_id = new.tipo_turno_id and old.nodo_id = new.nodo_id
     and old.estamento_id = new.estamento_id then
    return null;
  end if;
  if v_viejo then
    perform public._registrar_horas(old, -1);
  end if;
  if v_nuevo then
    perform public._registrar_horas(new, 1);
  end if;
  return null;
end
$$;

-- Sin borrados: un turno realizado solo desaparece al borrar la entidad entera.
create trigger turnos_horas after insert or update on public.turnos
  for each row execute function public._turnos_horas();

-- Mes cerrado: lo que llega del turno se anota en el mes en curso, con motivo.
-- Un saldo, pago o ajuste manual sobre un mes cerrado se rechaza.
create or replace function public._movimientos_cierre()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_zona text;
begin
  if exists (
    select 1
    from public.cierres c
    join public.nodos cn on cn.id = c.nodo_id
    join public.nodos mn on mn.id = new.nodo_id
    where mn.ruta <@ cn.ruta
      and c.estamento_id = new.estamento_id
      and c.ejercicio = extract(year from new.fecha)
      and c.periodo = extract(month from new.fecha)) then
    if new.tipo in ('realizado', 'cambio_hora') then
      select zona_horaria into v_zona from public.nodos where id = new.nodo_id;
      new.motivo := concat_ws('. ', new.motivo, format('Corrige %s, mes ya cerrado', to_char(new.fecha, 'MM/YYYY')));
      new.fecha := (now() at time zone v_zona)::date;
      if exists (
        select 1
        from public.cierres c
        join public.nodos cn on cn.id = c.nodo_id
        join public.nodos mn on mn.id = new.nodo_id
        where mn.ruta <@ cn.ruta
          and c.estamento_id = new.estamento_id
          and c.ejercicio = extract(year from new.fecha)
          and c.periodo = extract(month from new.fecha)) then
        raise exception 'El mes en curso también está cerrado: hay que reabrirlo para anotar esta corrección.';
      end if;
    else
      raise exception 'El mes %/% ya está cerrado.', extract(month from new.fecha), extract(year from new.fecha);
    end if;
  end if;
  return new;
end
$$;

create trigger movimientos_cierre before insert on public.movimientos
  for each row execute function public._movimientos_cierre();

-- «noviembre de 2026», para los mensajes.
create or replace function public._nombre_mes(p_ejercicio integer, p_periodo integer)
returns text
language sql immutable
set search_path = public, extensions, pg_temp
as $$
  select (array['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre',
                'octubre', 'noviembre', 'diciembre'])[p_periodo] || ' de ' || p_ejercicio
$$;

create or replace function public._mayuscula(p_texto text)
returns text
language sql immutable
set search_path = public, extensions, pg_temp
as $$
  select upper(left(p_texto, 1)) || substr(p_texto, 2)
$$;

-- Un mes no se cierra sin validar: cada turno de ese mes en el nodo que se cierra (y lo que
-- cuelga de él) tiene que estar en una unidad con el mes validado.
create or replace function public._cierre_validado()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if exists (
    select 1
    from public.turnos t
    join public.nodos tn on tn.id = t.nodo_id
    join public.nodos cn on cn.id = new.nodo_id
    where tn.ruta <@ cn.ruta
      and t.estamento_id = new.estamento_id
      and t.estado <> 'anulado'
      and extract(year from t.inicio at time zone tn.zona_horaria) = new.ejercicio
      and extract(month from t.inicio at time zone tn.zona_horaria) = new.periodo
      and not exists (
        select 1
        from public.validaciones v
        join public.nodos vn on vn.id = v.nodo_id
        where tn.ruta <@ vn.ruta
          and v.estamento_id = new.estamento_id
          and v.ejercicio = new.ejercicio
          and v.periodo = new.periodo)) then
    raise exception 'El jefe tiene que validar % antes de cerrarlo.', public._nombre_mes(new.ejercicio, new.periodo);
  end if;
  return new;
end
$$;

create trigger cierre_validado before insert on public.cierres
  for each row execute function public._cierre_validado();

-- Una validación se puede quitar mientras el mes siga abierto.
create or replace function public._validacion_abierta()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if exists (
    select 1 from public.cierres c
    where c.nodo_id = old.nodo_id and c.estamento_id = old.estamento_id
      and c.ejercicio = old.ejercicio and c.periodo = old.periodo) then
    raise exception '% está cerrado: hay que reabrirlo antes de quitar la validación.', public._mayuscula(public._nombre_mes(old.ejercicio, old.periodo));
  end if;
  return old;
end
$$;

create trigger validacion_abierta before delete on public.validaciones
  for each row execute function public._validacion_abierta();

-- El jefe valida el mes publicado de su unidad y estamento: deja de salir como tentativo y ya
-- se puede cerrar cuando termine. No se valida con turnos en borrador ni sin nada publicado.
create or replace function public.validar_mes(p_nodo uuid, p_estamento uuid, p_ejercicio integer, p_periodo integer)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_entidad uuid;
  v_zona text;
  v_persona uuid;
  v_borradores integer;
  v_publicados integer;
  v_id uuid;
begin
  if not public.puede('validar', p_nodo, p_estamento) then
    raise exception 'Solo el jefe de la unidad puede validar el mes.';
  end if;
  select entidad_id, zona_horaria into v_entidad, v_zona from public.nodos where id = p_nodo;
  v_persona := public.mi_persona(v_entidad);
  select count(*) filter (where t.estado = 'borrador'),
         count(*) filter (where t.estado in ('publicado', 'realizado'))
  into v_borradores, v_publicados
  from public.turnos t
  join public.nodos tn on tn.id = t.nodo_id
  join public.nodos n on n.id = p_nodo
  where tn.ruta <@ n.ruta
    and t.estamento_id = p_estamento
    and extract(year from t.inicio at time zone tn.zona_horaria) = p_ejercicio
    and extract(month from t.inicio at time zone tn.zona_horaria) = p_periodo;
  if v_borradores > 0 then
    raise exception '% en borrador en %: publícalos antes de validar el mes.',
      case when v_borradores = 1 then 'Queda 1 turno' else 'Quedan ' || v_borradores || ' turnos' end, public._nombre_mes(p_ejercicio, p_periodo);
  end if;
  if v_publicados = 0 then
    raise exception 'No hay turnos publicados en %.', public._nombre_mes(p_ejercicio, p_periodo);
  end if;
  insert into public.validaciones (entidad_id, nodo_id, estamento_id, ejercicio, periodo, validado_por)
  values (v_entidad, p_nodo, p_estamento, p_ejercicio, p_periodo, v_persona)
  on conflict (nodo_id, estamento_id, ejercicio, periodo) do nothing
  returning id into v_id;
  if v_id is null then
    raise exception '% ya está validado.', public._mayuscula(public._nombre_mes(p_ejercicio, p_periodo));
  end if;
  return v_id;
end
$$;

create or replace function public._ofertas_antes()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
begin
  select t.entidad_id, t.nodo_id, t.estamento_id
  into new.entidad_id, new.nodo_id, new.estamento_id
  from public.turnos t where t.id = new.turno_id;
  if new.nodo_id is null then
    raise exception 'El turno de la oferta no existe.';
  end if;
  return new;
end
$$;

create trigger ofertas_antes before insert on public.ofertas
  for each row execute function public._ofertas_antes();

create or replace function public._reglas_validar()
returns trigger
language plpgsql
set search_path = public, extensions, pg_temp
as $$
begin
  if new.clave in ('descanso_entre_turnos', 'trabajo_continuo') then
    if jsonb_typeof(new.valores -> 'minutos') is distinct from 'number' then
      raise exception 'Esta regla necesita "minutos" como número entero positivo.';
    end if;
    if (new.valores ->> 'minutos')::numeric <= 0
       or (new.valores ->> 'minutos')::numeric <> trunc((new.valores ->> 'minutos')::numeric) then
      raise exception 'Esta regla necesita "minutos" como número entero positivo.';
    end if;
  elsif new.clave = 'acompanado' then
    if new.persona_id is null then
      raise exception 'Esta regla es de una persona: elige a quién.';
    end if;
    if not exists (
      select 1 from public.tipos_turno tt
      where tt.entidad_id = new.entidad_id and tt.id::text = new.valores ->> 'tipo_turno_id') then
      raise exception 'Esta regla necesita el tipo de turno.';
    end if;
  elsif new.clave in ('descanso_tras_turno', 'maximo_al_mes') then
    if not exists (
      select 1 from public.tipos_turno tt
      where tt.entidad_id = new.entidad_id and tt.id::text = new.valores ->> 'tipo_turno_id') then
      raise exception 'Esta regla necesita el tipo de turno.';
    end if;
    if jsonb_typeof(new.valores -> case new.clave when 'descanso_tras_turno' then 'minutos' else 'veces' end)
         is distinct from 'number' then
      raise exception 'Esta regla necesita "%" como número entero positivo.',
        case new.clave when 'descanso_tras_turno' then 'minutos' else 'veces' end;
    end if;
    if (new.valores ->> case new.clave when 'descanso_tras_turno' then 'minutos' else 'veces' end)::numeric <= 0
       or (new.valores ->> case new.clave when 'descanso_tras_turno' then 'minutos' else 'veces' end)::numeric
         <> trunc((new.valores ->> case new.clave when 'descanso_tras_turno' then 'minutos' else 'veces' end)::numeric) then
      raise exception 'Esta regla necesita "%" como número entero positivo.',
        case new.clave when 'descanso_tras_turno' then 'minutos' else 'veces' end;
    end if;
    if new.valores ? 'valorado' and jsonb_typeof(new.valores -> 'valorado') <> 'boolean' then
      raise exception 'En esta regla, "valorado" es sí o no.';
    end if;
  end if;
  return new;
end
$$;

create trigger reglas_validar before insert or update on public.reglas
  for each row execute function public._reglas_validar();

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

create trigger festivos_antes before insert or update on public.festivos
  for each row execute function public._festivos_antes();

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

create trigger escalones_antes before insert or update on public.escalones
  for each row execute function public._escalones_antes();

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

create trigger cargos_antes before insert or update on public.cargos
  for each row execute function public._cargos_antes();

create or replace function public._auditar()
returns trigger
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_fila jsonb := case when tg_op = 'DELETE' then to_jsonb(old) else to_jsonb(new) end;
begin
  if tg_op = 'UPDATE' and (to_jsonb(old) - 'updated_at') = (to_jsonb(new) - 'updated_at') then
    return null;
  end if;
  insert into public.cambios (entidad_id, nodo_id, estamento_id, tabla, fila_id, evento, previo, nuevo, autor)
  values (
    (v_fila ->> 'entidad_id')::uuid,
    (v_fila ->> 'nodo_id')::uuid,
    (v_fila ->> 'estamento_id')::uuid,
    tg_table_name,
    (v_fila ->> 'id')::uuid,
    case tg_op when 'INSERT' then 'alta' when 'UPDATE' then 'cambio' else 'baja' end,
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end,
    (select auth.uid()));
  return null;
end
$$;

do $$
declare
  t text;
begin
  foreach t in array array['turnos', 'solicitudes', 'ofertas', 'ausencias', 'reglas', 'contratos',
                           'cargos', 'tarifas', 'cierres', 'validaciones', 'ajustes', 'nodos', 'rotaciones', 'fijos',
                           'coberturas', 'festivos', 'formatos_planilla', 'escalones', 'reducciones', 'peticiones']
  loop
    execute format(
      'create trigger auditar after insert or update or delete on public.%I
         for each row execute function public._auditar()', t);
  end loop;
  for t in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables tb
      on tb.table_schema = c.table_schema and tb.table_name = c.table_name and tb.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'updated_at'
  loop
    execute format(
      'create trigger poner_updated_at before update on public.%I
         for each row execute function public.poner_updated_at()', t);
  end loop;
end
$$;


-- 10. Motor de reglas -----------------------------------------------------
-- Un solo motor con tres usos: validar cada cambio (dentro de la misma
-- transacción, así nadie se lo salta), sugerir reemplazos y revisar lo que
-- proponga el generador. Los turnos pegados cuentan como un solo bloque de
-- trabajo. Solo se informan incumplimientos en los que participa algún turno
-- cambiado, y no se repiten los que ya quedaron registrados.

create or replace function public._evaluar(p_cambiados uuid[])
returns table (
  regla_id uuid, clave text, dureza text, compensable boolean,
  persona_id uuid, turno_id uuid, minutos_faltantes integer, detalle text)
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
#variable_conflict use_column
declare
  v_desde timestamptz;
  v_hasta timestamptz;
  v_personas uuid[];
begin
  select min(t.inicio) - interval '8 days', max(t.fin) + interval '8 days',
         array_agg(distinct t.persona_id) filter (where t.persona_id is not null)
  into v_desde, v_hasta, v_personas
  from public.turnos t
  where t.id = any (p_cambiados) and t.estado in ('borrador', 'publicado', 'realizado');

  if v_personas is null then
    return;
  end if;

  return query
  with t as (
    select tu.id, tu.persona_id, tu.inicio, tu.fin, tu.tipo_turno_id
    from public.turnos tu
    where tu.persona_id = any (v_personas)
      and tu.estado in ('borrador', 'publicado', 'realizado')
      and tu.fin > v_desde and tu.inicio < v_hasta
  ),
  marcas as (
    select t.*,
      case when t.inicio <= lag(t.fin) over (partition by t.persona_id order by t.inicio) then 0 else 1 end as nuevo
    from t
  ),
  grupos as (
    select m.*, sum(m.nuevo) over (partition by m.persona_id order by m.inicio rows unbounded preceding) as bloque
    from marcas m
  ),
  bloques as (
    select g.persona_id, g.bloque, min(g.inicio) as b_inicio, max(g.fin) as b_fin,
           array_agg(g.id order by g.inicio) as ids,
           array_agg(g.tipo_turno_id order by g.inicio) as tipos
    from grupos g
    group by g.persona_id, g.bloque
  ),
  seguidos as (
    select b.*,
      lag(b.b_fin) over w as fin_previo,
      lag(b.ids) over w as ids_previos,
      lag(b.tipos) over w as tipos_previos
    from bloques b
    window w as (partition by b.persona_id order by b.b_inicio)
  ),
  hechos as (
    select s.persona_id, s.ids[1] as turno_id, s.ids || s.ids_previos as implicados,
           'descanso_entre_turnos'::text as clave,
           round(extract(epoch from (s.b_inicio - s.fin_previo)) / 60)::integer as medida,
           null::uuid[] as tipos_previos, null::uuid as previo_id
    from seguidos s
    where s.fin_previo is not null
    union all
    select s.persona_id, s.ids[cardinality(s.ids)], s.ids,
           'trabajo_continuo'::text,
           round(extract(epoch from (s.b_fin - s.b_inicio)) / 60)::integer,
           null::uuid[], null::uuid
    from seguidos s
    union all
    -- el descanso tras un tipo de turno se mide desde el fin de ese turno hasta el
    -- siguiente de la persona, aunque vaya pegado (entonces el descanso es cero)
    select a.persona_id, n.id, array[n.id, a.id], 'descanso_tras_turno'::text,
           round(extract(epoch from (n.inicio - a.fin)) / 60)::integer,
           array[a.tipo_turno_id], a.id
    from t a
    join lateral (
      select t2.id, t2.inicio from t t2
      where t2.persona_id = a.persona_id and t2.inicio >= a.fin and t2.id <> a.id
      order by t2.inicio limit 1) n on true
  ),
  -- la regla se busca donde está el turno que la pide: el descanso tras un turno, en la unidad
  -- de ese turno (aunque el siguiente sea en otra); lo demás, en la del turno que se mide
  aplicables as (
    select h.persona_id, h.turno_id, h.implicados, h.clave, h.medida, h.previo_id,
           r.id as r_id, r.dureza as r_dureza, r.compensable as r_compensable,
           (r.valores ->> 'minutos')::integer as limite
    from hechos h
    join public.turnos tu on tu.id = coalesce(h.previo_id, h.turno_id)
    join public.nodos tn on tn.id = tu.nodo_id
    join public.reglas r on r.entidad_id = tu.entidad_id and r.activa and r.clave = h.clave
    join public.nodos rn on rn.id = r.nodo_id
    where tn.ruta <@ rn.ruta
      and (r.estamento_id is null or r.estamento_id = tu.estamento_id)
      and (r.persona_id is null or r.persona_id = tu.persona_id)
      and (r.vigente_desde is null or (tu.inicio at time zone tn.zona_horaria)::date >= r.vigente_desde)
      and (r.vigente_hasta is null or (tu.inicio at time zone tn.zona_horaria)::date <= r.vigente_hasta)
      and h.implicados && p_cambiados
      and (h.clave <> 'descanso_tras_turno' or (r.valores ->> 'tipo_turno_id')::uuid = any (h.tipos_previos))
  )
  select a.r_id, a.clave, a.r_dureza, a.r_compensable, a.persona_id, a.turno_id,
    case when a.clave in ('descanso_entre_turnos', 'descanso_tras_turno') then a.limite - a.medida end,
    case a.clave
      when 'descanso_entre_turnos' then
        format('%s: descanso de %s antes de su %s; el mínimo es %s.',
          public._nombre(a.persona_id), public._horas(a.medida), public._describir_turno(a.turno_id), public._horas(a.limite))
      when 'descanso_tras_turno' then
        format('%s: descanso de %s entre su %s y su %s; el mínimo después de ese turno es %s.',
          public._nombre(a.persona_id), public._horas(a.medida), public._describir_turno(a.previo_id),
          public._describir_turno(a.turno_id), public._horas(a.limite))
      else
        format('%s: %s seguidas de trabajo hasta su %s; el máximo es %s.',
          public._nombre(a.persona_id), public._horas(a.medida), public._describir_turno(a.turno_id), public._horas(a.limite))
    end
  from aplicables a
  where ((a.clave in ('descanso_entre_turnos', 'descanso_tras_turno') and a.medida < a.limite)
      or (a.clave = 'trabajo_continuo' and a.medida > a.limite))
    and not exists (
      select 1 from public.incumplimientos i
      where i.regla_id = a.r_id and i.turno_id = a.turno_id and i.persona_id = a.persona_id);

  -- Quien necesita compañía en un tipo de turno y lo tiene sin nadie más del
  -- mismo tipo que coincida en el tiempo.
  return query
  select r.id, r.clave, r.dureza, r.compensable, tu.persona_id, tu.id, null::integer,
         format('%s necesita compañía en la %s: en su %s no hay nadie más.',
           public._nombre(tu.persona_id), tt.sigla, public._describir_turno(tu.id))
  from public.turnos tu
  join public.tipos_turno tt on tt.id = tu.tipo_turno_id
  join public.nodos tn on tn.id = tu.nodo_id
  join public.reglas r on r.entidad_id = tu.entidad_id and r.activa and r.clave = 'acompanado'
    and r.persona_id = tu.persona_id and r.valores ->> 'tipo_turno_id' = tu.tipo_turno_id::text
  join public.nodos rn on rn.id = r.nodo_id
  where tu.id = any (p_cambiados) and tu.estado in ('borrador', 'publicado', 'realizado')
    and tn.ruta <@ rn.ruta
    and (r.estamento_id is null or r.estamento_id = tu.estamento_id)
    and (r.vigente_desde is null or (tu.inicio at time zone tn.zona_horaria)::date >= r.vigente_desde)
    and (r.vigente_hasta is null or (tu.inicio at time zone tn.zona_horaria)::date <= r.vigente_hasta)
    and not exists (
      select 1 from public.turnos o
      where o.nodo_id = tu.nodo_id and o.estamento_id = tu.estamento_id and o.tipo_turno_id = tu.tipo_turno_id
        and o.estado in ('borrador', 'publicado', 'realizado')
        and o.persona_id is not null and o.persona_id <> tu.persona_id
        and o.inicio < tu.fin and o.fin > tu.inicio)
    and not exists (
      select 1 from public.incumplimientos i
      where i.regla_id = r.id and i.turno_id = tu.id and i.persona_id = tu.persona_id);

  -- Quien pasa del máximo de un tipo de turno en el mes (por ejemplo, tres módulos de tarde). Un
  -- incumplimiento por persona y mes en cada cambio, en el último de sus turnos cambiados: al
  -- publicar un mes con cuatro módulos de alguien no salen cuatro.
  return query
  select distinct on (r.id, tu.persona_id, date_trunc('month', tu.inicio at time zone tn.zona_horaria))
         r.id, r.clave, r.dureza, r.compensable, tu.persona_id, tu.id, null::integer,
         format('%s: %s %s en %s; el máximo es %s.', public._nombre(tu.persona_id), x.n, tt.sigla,
           public._nombre_mes(extract(year from tu.inicio at time zone tn.zona_horaria)::integer,
                              extract(month from tu.inicio at time zone tn.zona_horaria)::integer),
           r.valores ->> 'veces')
  from public.turnos tu
  join public.tipos_turno tt on tt.id = tu.tipo_turno_id
  join public.nodos tn on tn.id = tu.nodo_id
  join public.reglas r on r.entidad_id = tu.entidad_id and r.activa and r.clave = 'maximo_al_mes'
    and r.valores ->> 'tipo_turno_id' = tu.tipo_turno_id::text
  join public.nodos rn on rn.id = r.nodo_id
  cross join lateral (
    select count(*)::integer as n
    from public.turnos o
    where o.persona_id = tu.persona_id and o.tipo_turno_id = tu.tipo_turno_id
      and o.estado in ('borrador', 'publicado', 'realizado')
      and date_trunc('month', o.inicio at time zone tn.zona_horaria) = date_trunc('month', tu.inicio at time zone tn.zona_horaria)) x
  where tu.id = any (p_cambiados) and tu.estado in ('borrador', 'publicado', 'realizado') and tu.persona_id is not null
    and tn.ruta <@ rn.ruta
    and (r.estamento_id is null or r.estamento_id = tu.estamento_id)
    and (r.persona_id is null or r.persona_id = tu.persona_id)
    and (r.vigente_desde is null or (tu.inicio at time zone tn.zona_horaria)::date >= r.vigente_desde)
    and (r.vigente_hasta is null or (tu.inicio at time zone tn.zona_horaria)::date <= r.vigente_hasta)
    and x.n > (r.valores ->> 'veces')::integer
    and not exists (
      select 1 from public.incumplimientos i
      where i.regla_id = r.id and i.turno_id = tu.id and i.persona_id = tu.persona_id)
  order by r.id, tu.persona_id, date_trunc('month', tu.inicio at time zone tn.zona_horaria), tu.inicio desc;
end
$$;

-- Aplica el veredicto: una absoluta bloquea; una relativa pide forzar con
-- motivo y queda registrada; una preferencia no frena. Devuelve cuántos
-- incumplimientos quedaron registrados.
create or replace function public._aplicar_reglas(p_cambiados uuid[], p_forzar boolean, p_motivo text)
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v record;
  v_absolutas jsonb := '[]';
  v_relativas jsonb := '[]';
  v_actor uuid;
  v_n integer := 0;
begin
  if p_cambiados is null or cardinality(p_cambiados) = 0 then
    return 0;
  end if;
  for v in select * from public._evaluar(p_cambiados) loop
    if v.dureza in ('absoluta', 'relativa') then
      if v.dureza = 'absoluta' then
        v_absolutas := v_absolutas || jsonb_build_array(to_jsonb(v));
      else
        v_relativas := v_relativas || jsonb_build_array(to_jsonb(v));
      end if;
    end if;
  end loop;

  if jsonb_array_length(v_absolutas) > 0 then
    raise exception using
      errcode = 'RG001',
      message = 'No se puede: ' || (select string_agg(e ->> 'detalle', ' ') from jsonb_array_elements(v_absolutas) e),
      detail = v_absolutas::text,
      hint = 'Esta regla no admite excepciones.';
  end if;

  if jsonb_array_length(v_relativas) > 0 then
    if not coalesce(p_forzar, false) or char_length(btrim(coalesce(p_motivo, ''))) < 3 then
      raise exception using
        errcode = 'RG002',
        message = 'Se incumple una regla: ' || (select string_agg(e ->> 'detalle', ' ') from jsonb_array_elements(v_relativas) e),
        detail = v_relativas::text,
        hint = 'Se puede seguir indicando un motivo; quedará registrado.';
    end if;
    select public.mi_persona(t.entidad_id) into v_actor
    from public.turnos t where t.id = (v_relativas -> 0 ->> 'turno_id')::uuid;
    insert into public.incumplimientos
      (entidad_id, regla_id, persona_id, turno_id, dureza, minutos_faltantes, detalle, forzado_por, motivo, compensable)
    select t.entidad_id, (e ->> 'regla_id')::uuid, (e ->> 'persona_id')::uuid, t.id, 'relativa',
           (e ->> 'minutos_faltantes')::integer, e ->> 'detalle', v_actor, btrim(p_motivo),
           (e ->> 'compensable')::boolean
    from jsonb_array_elements(v_relativas) e
    join public.turnos t on t.id = (e ->> 'turno_id')::uuid;
    get diagnostics v_n = row_count;
  end if;
  return v_n;
end
$$;

-- Revisión de turnos (por ejemplo, un borrador en el editor) sin cambiar nada.
create or replace function public.revisar_turnos(p_turnos uuid[])
returns table (
  regla_id uuid, clave text, dureza text, compensable boolean,
  persona_id uuid, turno_id uuid, minutos_faltantes integer, detalle text)
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if exists (
    select 1 from public.turnos t
    where t.id = any (p_turnos) and not public.puede('gestionar', t.nodo_id, t.estamento_id)) then
    raise exception 'No tienes permiso para revisar alguno de esos turnos.';
  end if;
  return query select * from public._evaluar(p_turnos);
end
$$;


-- 11. Funciones de cambios ------------------------------------------------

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

-- Da de alta a una persona en un nodo y estamento, con su jornada. Si el
-- correo ya existe en la entidad, solo añade el contrato.
create or replace function public.invitar_persona(
  p_nodo uuid, p_estamento uuid, p_nombre text, p_apellidos text, p_correo text,
  p_jornada_minutos integer default 0, p_jornada_periodo text default 'ejercicio', p_desde date default null)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_entidad uuid;
  v_persona uuid;
begin
  if not public.puede('configurar', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para dar de alta personas en este nodo.';
  end if;
  select entidad_id into v_entidad from public.nodos where id = p_nodo;
  select c.persona_id into v_persona
  from public.correos c
  where c.entidad_id = v_entidad and lower(c.correo) = lower(btrim(p_correo));
  if v_persona is null then
    insert into public.personas (entidad_id, nombre, apellidos)
    values (v_entidad, btrim(p_nombre), btrim(p_apellidos))
    returning id into v_persona;
    insert into public.correos (entidad_id, persona_id, correo)
    values (v_entidad, v_persona, lower(btrim(p_correo)));
  end if;
  insert into public.contratos (entidad_id, persona_id, nodo_id, estamento_id, jornada_minutos, jornada_periodo, vigente_desde)
  values (v_entidad, v_persona, p_nodo, p_estamento, coalesce(p_jornada_minutos, 0),
          coalesce(p_jornada_periodo, 'ejercicio'), coalesce(p_desde, current_date));
  return v_persona;
end
$$;

-- Al entrar por primera vez con un correo verificado, la cuenta se une a las
-- personas dadas de alta con ese correo.
create or replace function public.vincular_cuenta()
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_uid uuid := auth.uid();
  v_correo text;
  v_n integer;
begin
  select u.email into v_correo
  from auth.users u
  where u.id = v_uid and u.email_confirmed_at is not null;
  if v_correo is null then
    return 0;
  end if;
  update public.personas p
  set usuario_id = v_uid
  from public.correos c
  where c.persona_id = p.id and lower(c.correo) = lower(v_correo)
    and p.usuario_id is null and p.activo;
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

-- Supresión de datos: la persona deja de ser identificable, pero sus turnos y
-- horas quedan para el centro (registro de jornada).
create or replace function public.anonimizar_persona(p_persona uuid)
returns void
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_entidad uuid;
begin
  select entidad_id into v_entidad from public.personas where id = p_persona;
  if v_entidad is null or not public.es_administrador(v_entidad) then
    raise exception 'Solo un administrador de la entidad puede hacerlo.';
  end if;
  update public.personas
  set nombre = 'Persona', apellidos = 'dada de baja', usuario_id = null, activo = false
  where id = p_persona;
  delete from public.correos where persona_id = p_persona;
  delete from public.consentimientos where persona_id = p_persona;
  delete from public.avisos where persona_id = p_persona;
  delete from public.cargos where persona_id = p_persona;
  delete from public.nombres_planilla where persona_id = p_persona;
  update public.contratos
  set vigente_hasta = greatest(vigente_desde, current_date)
  where persona_id = p_persona and (vigente_hasta is null or vigente_hasta > current_date);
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
      where a.persona_id = d.persona_id and a.estado = 'aprobada' and public._ausencia_bloquea(a.tipo)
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
        where a.persona_id = v_f.persona_id and a.estado = 'aprobada' and public._ausencia_bloquea(a.tipo)
          and a.inicio < v_pf and a.fin > v_pi) then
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
  -- Un turno por tramos se va con sus tramos.
  perform public._cerrar_original(t.id)
  from public.turnos t
  where t.nodo_id = p_nodo and t.estamento_id = p_estamento and t.estado = 'fraccionado' and t.inicio > now()
    and extract(year from t.inicio at time zone v_n.zona_horaria) = p_ejercicio
    and extract(month from t.inicio at time zone v_n.zona_horaria) = p_periodo;
  return v_total;
end
$$;

-- Lo que necesita el generador para proponer un mes: los días, los tipos de turno (cuáles son
-- guardia y cuál es la jornada ordinaria), los puestos que pide la cobertura cada día con su
-- hora de inicio y de fin, el equipo con lo que cada uno pidió para el mes y los días de su
-- contrato en la unidad, las ausencias aprobadas (el generador no pone a nadie en ellas, aunque
-- un curso solo avise y el jefe pueda hacerlo a mano), los turnos que ya hay (para el generador
-- son fijos; la propuesta anterior del generador no cuenta, y un puesto sin nadie que sigue en
-- borrador lo puede ocupar la propuesta), las reglas de descanso y el reparto de guardias del
-- año hasta el mes anterior. Mira tres días antes y después del mes, por los descansos que
-- cruzan de un mes a otro.
create or replace function public.datos_sugerencia(p_nodo uuid, p_estamento uuid, p_ejercicio integer, p_periodo integer)
returns jsonb
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_n public.nodos;
  v_ini date := make_date(p_ejercicio, p_periodo, 1);
  v_fin date := (make_date(p_ejercicio, p_periodo, 1) + interval '1 month - 1 day')::date;
  v_desde timestamptz;
  v_hasta timestamptz;
  v_equipo uuid[];
begin
  if not public.puede('gestionar', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para gestionar este cuadrante.';
  end if;
  select * into v_n from public.nodos where id = p_nodo;
  v_desde := (v_ini - 3)::timestamp at time zone v_n.zona_horaria;
  v_hasta := (v_fin + 4)::timestamp at time zone v_n.zona_horaria;
  select coalesce(array_agg(distinct k.persona_id), '{}') into v_equipo
  from public.contratos k
  join public.personas p on p.id = k.persona_id and p.activo
  where k.nodo_id = p_nodo and k.estamento_id = p_estamento
    and k.vigente_desde <= v_fin and (k.vigente_hasta is null or k.vigente_hasta >= v_ini);
  return jsonb_build_object(
    'zona', v_n.zona_horaria,
    'tipos', (
      select coalesce(jsonb_agg(jsonb_build_object('id', tt.id, 'guardia', tt.guardia, 'ordinario', tt.ordinario)
             order by tt.inicio_local, tt.sigla), '[]')
      from public.tipos_turno tt
      join public.nodos tn on tn.id = tt.nodo_id
      where v_n.ruta <@ tn.ruta and tt.activo and (tt.estamento_id is null or tt.estamento_id = p_estamento)),
    'dias', (
      select jsonb_agg(jsonb_build_object(
               'fecha', g::date, 'clase', public._clase_dia(p_nodo, g::date), 'dia_semana', extract(isodow from g)::integer)
             order by g)
      from generate_series(v_ini::timestamp, v_fin::timestamp, interval '1 day') g),
    'puestos', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'fecha', g::date, 'tipo_turno_id', tt.id,
               'inicio', (g::date + tt.inicio_local) at time zone v_n.zona_horaria,
               'fin', (g::date + tt.inicio_local + make_interval(mins => tt.minutos)) at time zone v_n.zona_horaria,
               'requeridas', c.requeridas, 'tope', c.tope)
             order by g, tt.inicio_local, tt.sigla), '[]')
      from generate_series(v_ini::timestamp, v_fin::timestamp, interval '1 day') g
      cross join public.tipos_turno tt
      join public.nodos tn on tn.id = tt.nodo_id
      cross join lateral public._cobertura_clase(p_nodo, p_estamento, tt.id, g::date, public._clase_dia(p_nodo, g::date)) c
      where v_n.ruta <@ tn.ruta and tt.activo and (tt.estamento_id is null or tt.estamento_id = p_estamento)
        and c.requeridas is not null),
    'personas', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', p.id, 'nombre', public._nombre(p.id),
               'guardias_min', pe.guardias_min, 'guardias_max', pe.guardias_max,
               'contratos', (
                 select jsonb_agg(jsonb_build_object('desde', k.vigente_desde, 'hasta', k.vigente_hasta) order by k.vigente_desde)
                 from public.contratos k
                 where k.persona_id = p.id and k.nodo_id = p_nodo and k.estamento_id = p_estamento
                   and k.vigente_desde <= v_fin and (k.vigente_hasta is null or k.vigente_hasta >= v_ini)))
             order by p.apellidos, p.nombre), '[]')
      from public.personas p
      left join public.peticiones pe on pe.persona_id = p.id and pe.nodo_id = p_nodo and pe.estamento_id = p_estamento
        and pe.ejercicio = p_ejercicio and pe.periodo = p_periodo
      where p.id = any (v_equipo)),
    'ausencias', (
      select coalesce(jsonb_agg(jsonb_build_object('persona_id', a.persona_id, 'inicio', a.inicio, 'fin', a.fin) order by a.inicio), '[]')
      from public.ausencias a
      where a.persona_id = any (v_equipo) and a.estado = 'aprobada'
        and a.inicio < v_hasta and a.fin > v_desde),
    'turnos', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'persona_id', t.persona_id, 'tipo_turno_id', t.tipo_turno_id, 'inicio', t.inicio, 'fin', t.fin,
               'de_la_unidad', t.nodo_id = p_nodo and t.estamento_id = p_estamento,
               -- un puesto sin nadie, en borrador, entero y sin oferta: la propuesta lo ocupa
               'rellenable', t.persona_id is null and t.estado = 'borrador' and t.turno_origen_id is null
                 and not exists (select 1 from public.ofertas o where o.turno_id = t.id and o.estado = 'abierta'))
             order by t.inicio), '[]')
      from public.turnos t
      where t.estado in ('borrador', 'publicado', 'realizado')
        and t.inicio < v_hasta and t.fin > v_desde
        and (t.persona_id = any (v_equipo) or (t.nodo_id = p_nodo and t.estamento_id = p_estamento))
        and not (t.nodo_id = p_nodo and t.estamento_id = p_estamento and t.estado = 'borrador' and t.origen = 'generador'
                 and (t.inicio at time zone v_n.zona_horaria)::date between v_ini and v_fin)),
    'reglas', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'clave', r.clave, 'persona_id', r.persona_id, 'tipo_turno_id', r.valores ->> 'tipo_turno_id',
               'minutos', (r.valores ->> 'minutos')::integer)), '[]')
      from public.reglas r
      join public.nodos rn on rn.id = r.nodo_id
      where r.activa and v_n.ruta <@ rn.ruta and (r.estamento_id is null or r.estamento_id = p_estamento)
        and r.clave in ('descanso_entre_turnos', 'descanso_tras_turno')
        and (r.vigente_desde is null or r.vigente_desde <= v_fin)
        and (r.vigente_hasta is null or r.vigente_hasta >= v_ini)),
    'reparto', (
      select coalesce(jsonb_agg(to_jsonb(x)), '[]')
      from public.reparto_guardias(p_nodo, p_estamento, make_date(p_ejercicio, 1, 1), v_ini - 1) x));
end
$$;

-- Guarda la propuesta del generador para un mes, en borrador: quita la anterior (los
-- borradores del generador de ese mes, también los sin cubrir), pone los turnos que trae
-- [{"persona_id": "...", "tipo_turno_id": "...", "fecha": "2027-02-01"}, ...] y deja un
-- turno sin cubrir por cada puesto que la cobertura pide y nadie ocupa. Un puesto sin nadie
-- que sigue en borrador (entero y sin oferta) lo ocupa la propuesta, que lo hace suyo; uno
-- publicado o en oferta sigue como está. No toca lo publicado ni lo puesto a mano, y no se
-- guarda sobre un mes validado. Las ausencias que bloquean y los turnos que se cruzan los
-- frena la base, como siempre.
create or replace function public.aplicar_sugerencia(
  p_nodo uuid, p_estamento uuid, p_ejercicio integer, p_periodo integer, p_turnos jsonb)
returns jsonb
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_n public.nodos;
  v_ini date := make_date(p_ejercicio, p_periodo, 1);
  v_fin date := (make_date(p_ejercicio, p_periodo, 1) + interval '1 month - 1 day')::date;
  v_turnos integer;
  v_huecos integer;
begin
  if not public.puede('gestionar', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para gestionar este cuadrante.';
  end if;
  if jsonb_typeof(p_turnos) is distinct from 'array' then
    raise exception 'La propuesta tiene que ser una lista de turnos.';
  end if;
  select * into v_n from public.nodos where id = p_nodo;
  if exists (
    select 1 from public.validaciones v
    join public.nodos vn on vn.id = v.nodo_id
    where v_n.ruta <@ vn.ruta and v.estamento_id = p_estamento
      and v.ejercicio = p_ejercicio and v.periodo = p_periodo) then
    raise exception '% está validado: no se guarda una propuesta encima.',
      public._mayuscula(public._nombre_mes(p_ejercicio, p_periodo));
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_turnos) f
    where (f ->> 'fecha')::date not between v_ini and v_fin
       or not exists (
         select 1 from public.tipos_turno tt
         join public.nodos tn on tn.id = tt.nodo_id
         where tt.id = (f ->> 'tipo_turno_id')::uuid and v_n.ruta <@ tn.ruta and tt.activo
           and (tt.estamento_id is null or tt.estamento_id = p_estamento))
       or not exists (
         select 1 from public.contratos k
         where k.persona_id = (f ->> 'persona_id')::uuid and k.nodo_id = p_nodo and k.estamento_id = p_estamento
           and k.vigente_desde <= (f ->> 'fecha')::date
           and (k.vigente_hasta is null or k.vigente_hasta >= (f ->> 'fecha')::date))) then
    raise exception 'La propuesta trae un turno fuera del mes, de otra unidad o de alguien sin contrato en ella.';
  end if;
  delete from public.turnos t
  where t.nodo_id = p_nodo and t.estamento_id = p_estamento
    and t.estado = 'borrador' and t.origen = 'generador' and t.turno_origen_id is null
    and not exists (select 1 from public.turnos x where x.turno_origen_id = t.id)
    and (t.inicio at time zone v_n.zona_horaria)::date between v_ini and v_fin;
  -- Cada turno propuesto ocupa, si lo hay, un puesto sin nadie de su tipo y su hora que siga en
  -- borrador; los demás entran nuevos.
  with propuesta as (
    select (f ->> 'persona_id')::uuid as persona_id, tt.id as tipo_turno_id,
           ((f ->> 'fecha')::date + tt.inicio_local) at time zone v_n.zona_horaria as inicio,
           ((f ->> 'fecha')::date + tt.inicio_local + make_interval(mins => tt.minutos)) at time zone v_n.zona_horaria as fin
    from jsonb_array_elements(p_turnos) f
    join public.tipos_turno tt on tt.id = (f ->> 'tipo_turno_id')::uuid
  ),
  numerada as (
    select p.*, row_number() over (partition by p.tipo_turno_id, p.inicio order by p.persona_id) as n
    from propuesta p
  ),
  huecos as (
    select t.id, t.tipo_turno_id, t.inicio, row_number() over (partition by t.tipo_turno_id, t.inicio order by t.created_at, t.id) as n
    from public.turnos t
    where t.nodo_id = p_nodo and t.estamento_id = p_estamento
      and t.estado = 'borrador' and t.persona_id is null and t.turno_origen_id is null
      and (t.inicio at time zone v_n.zona_horaria)::date between v_ini and v_fin
      and not exists (select 1 from public.ofertas o where o.turno_id = t.id and o.estado = 'abierta')
  ),
  ocupados as (
    update public.turnos t set persona_id = p.persona_id, origen = 'generador'
    from huecos h
    join numerada p on p.tipo_turno_id = h.tipo_turno_id and p.inicio = h.inicio and p.n = h.n
    where t.id = h.id
    returning t.id
  ),
  nuevos as (
    insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado, origen)
    select v_n.entidad_id, p_nodo, p_estamento, p.tipo_turno_id, p.persona_id, p.inicio, p.fin, 'borrador', 'generador'
    from numerada p
    where not exists (select 1 from huecos h where h.tipo_turno_id = p.tipo_turno_id and h.inicio = p.inicio and h.n = p.n)
    returning id
  )
  select (select count(*) from ocupados) + (select count(*) from nuevos) into v_turnos;
  insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado, origen)
  select v_n.entidad_id, p_nodo, p_estamento, c.tipo_turno_id, null,
         (c.fecha + c.inicio_local) at time zone v_n.zona_horaria,
         (c.fecha + c.inicio_local + make_interval(mins => c.minutos)) at time zone v_n.zona_horaria,
         'borrador', 'generador'
  from public._cobertura_rango(p_nodo, p_estamento, v_ini, v_fin, array['borrador', 'publicado', 'realizado']) c
  cross join lateral generate_series(1, c.requeridas - c.ocupados - c.sin_cubrir) g
  where c.requeridas > c.ocupados + c.sin_cubrir;
  get diagnostics v_huecos = row_count;
  return jsonb_build_object('turnos', v_turnos, 'sin_cubrir', v_huecos);
end
$$;

-- Publica los borradores de un rango y avisa a cada persona. Revisa las
-- reglas sobre lo publicado. Si algún turno lleva gente de más sin motivo, no
-- publica nada: eso se arregla en el cuadrante (motivo o quitar la asignación),
-- porque el motivo de un refuerzo no es el de saltarse una regla.
create or replace function public.publicar_turnos(
  p_nodo uuid, p_estamento uuid, p_desde date, p_hasta date,
  p_forzar boolean default false, p_motivo text default null)
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_zona text;
  v_ids uuid[];
  v_personas uuid[];
  v_excesos jsonb;
begin
  if not public.puede('gestionar', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para publicar este cuadrante.';
  end if;
  select zona_horaria into v_zona from public.nodos where id = p_nodo;
  with u as (
    update public.turnos t
    set estado = 'publicado', publicado_en = now(), persona_publicada_id = t.persona_id
    where t.nodo_id = p_nodo and t.estamento_id = p_estamento and t.estado = 'borrador'
      and (t.inicio at time zone v_zona)::date between p_desde and p_hasta
    returning t.id, t.persona_id
  )
  select coalesce(array_agg(u.id), '{}'),
         coalesce(array_agg(distinct u.persona_id) filter (where u.persona_id is not null), '{}')
  into v_ids, v_personas
  from u;

  select coalesce(jsonb_agg(to_jsonb(e)), '[]') into v_excesos from public._excesos(v_ids) e;
  if jsonb_array_length(v_excesos) > 0 then
    raise exception using
      errcode = 'RG003',
      message = 'No se publicó: ' || (select string_agg(e ->> 'detalle', ' ') from jsonb_array_elements(v_excesos) e),
      detail = v_excesos::text,
      hint = 'En el cuadrante, indica el motivo de cada persona de más o quita la asignación, y vuelve a publicar.';
  end if;
  perform public._aplicar_reglas(v_ids, p_forzar, p_motivo);
  perform public._avisar(v_personas, 'cuadrante', 'Cuadrante publicado',
    format('Ya puedes ver tus turnos del %s al %s.', to_char(p_desde, 'DD/MM/YYYY'), to_char(p_hasta, 'DD/MM/YYYY')),
    '/mi-horario');
  return cardinality(v_ids);
end
$$;

-- Comprobaciones comunes de quien propone un cambio sobre su turno.
create or replace function public._puede_proponer(p_turno public.turnos, p_yo uuid)
returns void
language plpgsql stable
set search_path = public, extensions, pg_temp
as $$
begin
  if p_yo is null then
    raise exception 'No perteneces a esta organización.';
  end if;
  if p_turno.persona_id is distinct from p_yo then
    raise exception 'Solo puedes proponer cambios sobre tus turnos.';
  end if;
  if p_turno.estado <> 'publicado' then
    raise exception 'Solo se pueden cambiar turnos publicados.';
  end if;
  if p_turno.inicio <= now() then
    raise exception 'Ese turno ya empezó.';
  end if;
end
$$;

-- Una sola solicitud pendiente por turno.
create or replace function public._sin_pendientes(p_turnos uuid[])
returns void
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if exists (
    select 1
    from public.partes pa
    join public.solicitudes s on s.id = pa.solicitud_id
    where pa.turno_id = any (p_turnos) and s.estado in ('pendiente_colega', 'pendiente_jefe')) then
    raise exception 'Ya hay una solicitud pendiente sobre ese turno.';
  end if;
end
$$;

-- ¿Está libre esa persona en ese horario? p_excepto: turnos que va a soltar. Un curso
-- o un congreso no la ocupan: solo avisan.
create or replace function public._libre(p_persona uuid, p_inicio timestamptz, p_fin timestamptz, p_excepto uuid[])
returns void
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if exists (
    select 1 from public.turnos t
    where t.persona_id = p_persona
      and t.estado in ('borrador', 'publicado', 'realizado')
      and tstzrange(t.inicio, t.fin, '[)') && tstzrange(p_inicio, p_fin, '[)')
      and not (t.id = any (coalesce(p_excepto, '{}')))) then
    raise exception '% ya tiene otro turno que se cruza con ese horario.', public._nombre(p_persona);
  end if;
  if exists (
    select 1 from public.ausencias a
    where a.persona_id = p_persona and a.estado = 'aprobada' and public._ausencia_bloquea(a.tipo)
      and tstzrange(a.inicio, a.fin, '[)') && tstzrange(p_inicio, p_fin, '[)')) then
    raise exception '% no está disponible en ese horario.', public._nombre(p_persona);
  end if;
end
$$;

create or replace function public._nueva_solicitud(p_turno public.turnos, p_tipo text, p_yo uuid, p_mensaje text)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_aj public.ajustes := public.ajustes_de(p_turno.nodo_id);
  v_id uuid;
begin
  insert into public.solicitudes (entidad_id, nodo_id, estamento_id, tipo, solicitante_id, mensaje, caduca_en)
  values (
    p_turno.entidad_id, p_turno.nodo_id, p_turno.estamento_id, p_tipo, p_yo, nullif(btrim(p_mensaje), ''),
    case when p_tipo = 'horas' then null
         else least(now() + make_interval(hours => v_aj.horas_para_responder), p_turno.inicio) end)
  returning id into v_id;
  return v_id;
end
$$;

-- Comprueba que los tramos vayan seguidos y cubran el turno entero.
-- Devuelve los tramos ordenados.
create or replace function public._validar_tramos(p_turno public.turnos, p_tramos jsonb, p_permite_hueco boolean)
returns jsonb
language plpgsql stable
set search_path = public, extensions, pg_temp
as $$
declare
  v_previo timestamptz := p_turno.inicio;
  v_tramo jsonb;
  v_inicio timestamptz;
  v_fin timestamptz;
  v_salida jsonb := '[]';
begin
  if p_tramos is null or jsonb_typeof(p_tramos) <> 'array' or jsonb_array_length(p_tramos) < 2 then
    raise exception 'Para fraccionar hacen falta al menos dos tramos.';
  end if;
  for v_tramo in
    select value from jsonb_array_elements(p_tramos) order by (value ->> 'inicio')::timestamptz
  loop
    v_inicio := (v_tramo ->> 'inicio')::timestamptz;
    v_fin := (v_tramo ->> 'fin')::timestamptz;
    if v_inicio is null or v_fin is null then
      raise exception 'Cada tramo necesita inicio y fin.';
    end if;
    if v_inicio <> v_previo then
      raise exception 'Los tramos tienen que ir seguidos, sin huecos ni solapes, desde el inicio del turno.';
    end if;
    if v_fin <= v_inicio then
      raise exception 'Cada tramo tiene que terminar después de empezar.';
    end if;
    if nullif(v_tramo ->> 'persona_id', '') is null and not p_permite_hueco then
      raise exception 'Cada tramo necesita una persona.';
    end if;
    v_salida := v_salida || jsonb_build_array(jsonb_build_object(
      'inicio', v_inicio, 'fin', v_fin, 'persona_id', nullif(v_tramo ->> 'persona_id', '')));
    v_previo := v_fin;
  end loop;
  if v_previo <> p_turno.fin then
    raise exception 'Los tramos tienen que cubrir el turno completo, hasta su fin.';
  end if;
  return v_salida;
end
$$;

-- Divide un turno: el original queda como "fraccionado" (historia) y cada
-- tramo es un turno nuevo que apunta a él. Devuelve los turnos nuevos.
create or replace function public._fraccionar(p_turno uuid, p_tramos jsonb)
returns uuid[]
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_t public.turnos;
  v_tramo jsonb;
  v_id uuid;
  v_ids uuid[] := '{}';
begin
  select * into v_t from public.turnos where id = p_turno for update;
  if v_t.estado not in ('borrador', 'publicado') then
    raise exception 'Solo se puede fraccionar un turno en borrador o publicado.';
  end if;
  perform public._validar_tramos(v_t, p_tramos, true);
  update public.turnos set estado = 'fraccionado' where id = v_t.id;
  for v_tramo in select value from jsonb_array_elements(p_tramos) loop
    insert into public.turnos (
      entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, persona_publicada_id,
      inicio, fin, estado, origen, turno_origen_id, publicado_en, nota, exceso_motivo, exceso_por)
    values (
      v_t.entidad_id, v_t.nodo_id, v_t.estamento_id, v_t.tipo_turno_id,
      nullif(v_tramo ->> 'persona_id', '')::uuid, v_t.persona_publicada_id,
      (v_tramo ->> 'inicio')::timestamptz, (v_tramo ->> 'fin')::timestamptz,
      v_t.estado, 'fraccionamiento', v_t.id, v_t.publicado_en, v_t.nota, v_t.exceso_motivo, v_t.exceso_por)
    returning id into v_id;
    v_ids := v_ids || v_id;
  end loop;
  return v_ids;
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

-- Aplica los cambios de una solicitud (sin reglas) y devuelve los turnos
-- tocados. Comprueba que nada haya cambiado desde que se pidió.
create or replace function public._cambios_solicitud(p_solicitud uuid)
returns uuid[]
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_s public.solicitudes;
  v_turno uuid;
  v_t public.turnos;
  v_pa public.partes;
  v_n integer;
  v_enteros uuid[] := '{}';
  v_cambiados uuid[] := '{}';
begin
  select * into v_s from public.solicitudes where id = p_solicitud for update;
  -- bloquea los turnos en orden fijo para no cruzarse con otra transacción
  perform t.id from public.turnos t
  where t.id in (select pa.turno_id from public.partes pa where pa.solicitud_id = p_solicitud)
  order by t.id
  for update;

  begin
    for v_turno in select distinct pa.turno_id from public.partes pa where pa.solicitud_id = p_solicitud loop
      select * into v_t from public.turnos where id = v_turno;
      if exists (
        select 1 from public.partes pa
        where pa.solicitud_id = p_solicitud and pa.turno_id = v_turno
          and pa.cede_id is distinct from v_t.persona_id) then
        raise exception 'El turno % cambió desde que se pidió el cambio.', public._describir_turno(v_turno);
      end if;
      select count(*) into v_n from public.partes pa where pa.solicitud_id = p_solicitud and pa.turno_id = v_turno;

      if v_s.tipo = 'horas' then
        select * into v_pa from public.partes pa where pa.solicitud_id = p_solicitud and pa.turno_id = v_turno;
        if v_t.estado not in ('publicado', 'realizado') or v_t.fin > now() then
          raise exception 'Solo se corrigen las horas de turnos ya trabajados.';
        end if;
        update public.turnos set inicio = v_pa.inicio, fin = v_pa.fin where id = v_turno;
        v_cambiados := v_cambiados || v_turno;
      elsif v_n = 1 then
        select * into v_pa from public.partes pa where pa.solicitud_id = p_solicitud and pa.turno_id = v_turno;
        if v_t.estado <> 'publicado' or v_t.inicio <= now() then
          raise exception 'El turno % ya no se puede cambiar.', public._describir_turno(v_turno);
        end if;
        if v_pa.inicio <> v_t.inicio or v_pa.fin <> v_t.fin then
          raise exception 'El turno % cambió de horario desde que se pidió el cambio.', public._describir_turno(v_turno);
        end if;
        v_enteros := v_enteros || v_turno;
      else
        if v_t.estado <> 'publicado' or v_t.inicio <= now() then
          raise exception 'El turno % ya no se puede cambiar.', public._describir_turno(v_turno);
        end if;
        v_cambiados := v_cambiados || public._fraccionar(v_turno, (
          select jsonb_agg(jsonb_build_object('inicio', pa.inicio, 'fin', pa.fin, 'persona_id', pa.recibe_id) order by pa.inicio)
          from public.partes pa
          where pa.solicitud_id = p_solicitud and pa.turno_id = v_turno));
      end if;
    end loop;

    if cardinality(v_enteros) > 0 then
      -- en dos pasos, para que una permuta entre turnos que se cruzan no choque consigo misma
      update public.turnos set persona_id = null where id = any (v_enteros);
      update public.turnos t
      set persona_id = pa.recibe_id, origen = v_s.tipo
      from public.partes pa
      where pa.solicitud_id = p_solicitud and pa.turno_id = t.id and t.id = any (v_enteros);
      v_cambiados := v_cambiados || v_enteros;
    end if;
  exception
    when exclusion_violation then
      raise exception 'Una de las personas ya tiene otro turno que se cruza con este horario.';
  end;
  return v_cambiados;
end
$$;

create or replace function public._aplicar_solicitud(p_solicitud uuid, p_forzar boolean, p_motivo text)
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_n integer;
begin
  v_n := public._aplicar_reglas(public._cambios_solicitud(p_solicitud), p_forzar, p_motivo);
  update public.solicitudes
  set estado = 'aprobada', resuelta_en = now(), forzada = v_n > 0,
      motivo = case when v_n > 0 then btrim(p_motivo) else motivo end
  where id = p_solicitud;
  return v_n;
end
$$;

create or replace function public._participantes(p_solicitud uuid)
returns uuid[]
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select coalesce(array_agg(distinct x), '{}')
  from (
    select s.solicitante_id as x from public.solicitudes s where s.id = p_solicitud
    union select pa.cede_id from public.partes pa where pa.solicitud_id = p_solicitud
    union select pa.recibe_id from public.partes pa where pa.solicitud_id = p_solicitud) y
$$;

create or replace function public._nombre_tipo(p_tipo text)
returns text
language sql immutable
set search_path = public, extensions, pg_temp
as $$
  select case p_tipo
    when 'permuta' then 'permuta'
    when 'traspaso' then 'cesión de turno'
    when 'fraccionamiento' then 'reparto de turno por tramos'
    when 'horas' then 'corrección de horas'
    else p_tipo end
$$;

create or replace function public.proponer_permuta(p_mi_turno uuid, p_su_turno uuid, p_mensaje text default null)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_x public.turnos;
  v_y public.turnos;
  v_yo uuid;
  v_s uuid;
begin
  perform t.id from public.turnos t where t.id in (p_mi_turno, p_su_turno) order by t.id for update;
  select * into v_x from public.turnos where id = p_mi_turno;
  select * into v_y from public.turnos where id = p_su_turno;
  if v_x.id is null or v_y.id is null then
    raise exception 'No encuentro alguno de los dos turnos.';
  end if;
  v_yo := public.mi_persona(v_x.entidad_id);
  perform public._puede_proponer(v_x, v_yo);
  if v_y.entidad_id <> v_x.entidad_id or v_y.persona_id is null or v_y.persona_id = v_yo then
    raise exception 'El otro turno tiene que ser de un colega.';
  end if;
  if v_y.estado <> 'publicado' or v_y.inicio <= now() then
    raise exception 'El turno del colega ya no se puede cambiar.';
  end if;
  if v_y.nodo_id <> v_x.nodo_id or v_y.estamento_id <> v_x.estamento_id then
    raise exception 'La permuta es entre turnos de la misma unidad y estamento.';
  end if;
  perform public._sin_pendientes(array[v_x.id, v_y.id]);
  perform public._libre(v_yo, v_y.inicio, v_y.fin, array[v_x.id]);
  perform public._libre(v_y.persona_id, v_x.inicio, v_x.fin, array[v_y.id]);
  v_s := public._nueva_solicitud(v_x, 'permuta', v_yo, p_mensaje);
  update public.solicitudes set caduca_en = least(caduca_en, v_y.inicio) where id = v_s;
  insert into public.partes (entidad_id, solicitud_id, turno_id, inicio, fin, cede_id, recibe_id)
  values (v_x.entidad_id, v_s, v_x.id, v_x.inicio, v_x.fin, v_yo, v_y.persona_id),
         (v_x.entidad_id, v_s, v_y.id, v_y.inicio, v_y.fin, v_y.persona_id, v_yo);
  perform public._avisar(array[v_y.persona_id], 'permuta', 'Te proponen una permuta',
    format('%s te propone cambiar su %s por tu %s.', public._nombre(v_yo),
           public._describir_turno(v_x.id), public._describir_turno(v_y.id)),
    '/solicitudes/' || v_s);
  return v_s;
end
$$;

create or replace function public.proponer_traspaso(p_turno uuid, p_persona uuid, p_mensaje text default null)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_t public.turnos;
  v_yo uuid;
  v_s uuid;
begin
  select * into v_t from public.turnos where id = p_turno for update;
  if not found then
    raise exception 'No encuentro ese turno.';
  end if;
  v_yo := public.mi_persona(v_t.entidad_id);
  perform public._puede_proponer(v_t, v_yo);
  if p_persona = v_yo then
    raise exception 'No puedes cederte un turno a ti mismo.';
  end if;
  if not public._es_integrante_de(p_persona, v_t.nodo_id, v_t.estamento_id) then
    raise exception 'Esa persona no pertenece a la unidad y estamento del turno.';
  end if;
  perform public._sin_pendientes(array[p_turno]);
  perform public._libre(p_persona, v_t.inicio, v_t.fin, null);
  v_s := public._nueva_solicitud(v_t, 'traspaso', v_yo, p_mensaje);
  insert into public.partes (entidad_id, solicitud_id, turno_id, inicio, fin, cede_id, recibe_id)
  values (v_t.entidad_id, v_s, v_t.id, v_t.inicio, v_t.fin, v_yo, p_persona);
  perform public._avisar(array[p_persona], 'traspaso', 'Te ofrecen un turno',
    format('%s te ofrece su %s.', public._nombre(v_yo), public._describir_turno(v_t.id)),
    '/solicitudes/' || v_s);
  return v_s;
end
$$;

-- p_tramos: [{"inicio": ..., "fin": ..., "persona_id": ...}, ...]. Quien
-- propone puede quedarse con algún tramo. Cada receptor acepta lo suyo.
create or replace function public.proponer_fraccionamiento(p_turno uuid, p_tramos jsonb, p_mensaje text default null)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_t public.turnos;
  v_yo uuid;
  v_s uuid;
  v_tramos jsonb;
  v_tramo jsonb;
  v_persona uuid;
  v_receptores uuid[] := '{}';
begin
  select * into v_t from public.turnos where id = p_turno for update;
  if not found then
    raise exception 'No encuentro ese turno.';
  end if;
  v_yo := public.mi_persona(v_t.entidad_id);
  perform public._puede_proponer(v_t, v_yo);
  v_tramos := public._validar_tramos(v_t, p_tramos, false);
  for v_tramo in select value from jsonb_array_elements(v_tramos) loop
    v_persona := (v_tramo ->> 'persona_id')::uuid;
    if v_persona <> v_yo then
      if not public._es_integrante_de(v_persona, v_t.nodo_id, v_t.estamento_id) then
        raise exception 'Una de las personas no pertenece a la unidad y estamento del turno.';
      end if;
      perform public._libre(v_persona, (v_tramo ->> 'inicio')::timestamptz, (v_tramo ->> 'fin')::timestamptz, null);
      v_receptores := v_receptores || v_persona;
    end if;
  end loop;
  if cardinality(v_receptores) = 0 then
    raise exception 'Asigna al menos un tramo a otra persona.';
  end if;
  perform public._sin_pendientes(array[p_turno]);
  v_s := public._nueva_solicitud(v_t, 'fraccionamiento', v_yo, p_mensaje);
  insert into public.partes (entidad_id, solicitud_id, turno_id, inicio, fin, cede_id, recibe_id, aceptada_en)
  select v_t.entidad_id, v_s, v_t.id, (e ->> 'inicio')::timestamptz, (e ->> 'fin')::timestamptz, v_yo,
         (e ->> 'persona_id')::uuid,
         case when (e ->> 'persona_id')::uuid = v_yo then now() end
  from jsonb_array_elements(v_tramos) e;
  perform public._avisar(array(select distinct unnest(v_receptores)), 'fraccionamiento', 'Te ofrecen un tramo de turno',
    format('%s quiere repartir su %s por tramos y te ofrece una parte.', public._nombre(v_yo), public._describir_turno(v_t.id)),
    '/solicitudes/' || v_s);
  return v_s;
end
$$;

-- Corrección del horario de un turno ya trabajado.
create or replace function public.proponer_ajuste_horas(p_turno uuid, p_inicio timestamptz, p_fin timestamptz, p_mensaje text default null)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_t public.turnos;
  v_yo uuid;
  v_s uuid;
begin
  select * into v_t from public.turnos where id = p_turno for update;
  if not found then
    raise exception 'No encuentro ese turno.';
  end if;
  v_yo := public.mi_persona(v_t.entidad_id);
  if v_yo is null or v_t.persona_id is distinct from v_yo then
    raise exception 'Solo puedes corregir las horas de tus turnos.';
  end if;
  if v_t.estado not in ('publicado', 'realizado') or v_t.fin > now() then
    raise exception 'Solo se corrigen las horas de turnos ya trabajados.';
  end if;
  if p_fin <= p_inicio then
    raise exception 'El fin tiene que ser posterior al inicio.';
  end if;
  perform public._sin_pendientes(array[p_turno]);
  v_s := public._nueva_solicitud(v_t, 'horas', v_yo, p_mensaje);
  insert into public.partes (entidad_id, solicitud_id, turno_id, inicio, fin, cede_id, recibe_id, aceptada_en)
  values (v_t.entidad_id, v_s, v_t.id, p_inicio, p_fin, v_yo, v_yo, now());
  perform public._pasar_al_jefe(v_s);
  return v_s;
end
$$;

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
  delete from public.turnos t where t.id = v_origen and t.estado = 'borrador'
    and not exists (select 1 from public.turnos x where x.turno_origen_id = t.id);
  get diagnostics v_borrados = row_count;
  v_n := v_n + v_borrados;
  perform public._cerrar_original(v_origen);
  return v_n;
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
    when 'reduccion' then 'un día de reducción de jornada'
    else 'no estar disponible' end
$$;

-- La persona pide una ausencia. Pedirla no toca sus turnos; si tiene alguno en
-- esas fechas, el aviso al jefe lo dice. El detalle no va en el aviso, que se
-- pensó para salir también por push y por correo (todavía no hay quien los
-- mande): el jefe lo lee en la app.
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

-- El jefe registra una ausencia ya aprobada (por ejemplo, una baja avisada por
-- teléfono, que va como no disponible).
create or replace function public.registrar_ausencia(
  p_persona uuid, p_tipo text, p_inicio timestamptz, p_fin timestamptz, p_detalle text default null)
returns uuid[]
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_entidad uuid;
  v_id uuid;
begin
  if not public._puede_sobre_persona('gestionar', p_persona) then
    raise exception 'No tienes permiso para registrar ausencias de esta persona.';
  end if;
  select entidad_id into v_entidad from public.personas where id = p_persona;
  insert into public.ausencias (entidad_id, persona_id, tipo, detalle, inicio, fin, estado, resuelta_por, resuelta_en)
  values (v_entidad, p_persona, p_tipo, nullif(btrim(p_detalle), ''), p_inicio, p_fin, 'aprobada', public.mi_persona(v_entidad), now())
  returning id into v_id;
  return public._aplicar_ausencia(v_id);
end
$$;

-- Lo que ven los compañeros: que no está disponible, sin el tipo.
create or replace function public.no_disponibles(p_nodo uuid, p_desde timestamptz, p_hasta timestamptz)
returns table (persona_id uuid, inicio timestamptz, fin timestamptz)
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
begin
  if not (public.es_integrante(p_nodo) or public.puede_algo('ver', p_nodo)) then
    raise exception 'No puedes ver este nodo.';
  end if;
  return query
  select a.persona_id, a.inicio, a.fin
  from public.ausencias a
  where a.estado = 'aprobada' and a.fin > p_desde and a.inicio < p_hasta
    and exists (
      select 1
      from public.contratos k
      join public.nodos kn on kn.id = k.nodo_id
      join public.nodos t on t.id = p_nodo
      where k.persona_id = a.persona_id
        and (kn.ruta <@ t.ruta or t.ruta <@ kn.ruta)
        and (k.vigente_hasta is null or k.vigente_hasta >= current_date));
end
$$;

-- Turnos que siguen a nombre de alguien con una ausencia aprobada en esas
-- horas: hay que cambiarlos. El equipo ve los publicados de su unidad, sin el
-- motivo, como turnos que necesitan a alguien; los jefes ven también los borradores.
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

-- Reemplazos para un turno: quienes están libres, con lo que incumpliría cada
-- uno. Primero los que no incumplen nada y, entre ellos, quien lleva menos horas.
create or replace function public.sugerir_reemplazos(p_turno uuid)
returns table (persona_id uuid, nombre text, apellidos text, bloqueado boolean, avisos jsonb, minutos_ejercicio integer)
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
#variable_conflict use_column
declare
  v_t public.turnos;
  v_zona text;
  v_c record;
  v_avisos jsonb;
  v_bloqueado boolean;
begin
  select * into v_t from public.turnos where id = p_turno;
  if not found or not public.puede('gestionar', v_t.nodo_id, v_t.estamento_id) then
    raise exception 'No tienes permiso para buscar reemplazos de este turno.';
  end if;
  select n.zona_horaria into v_zona from public.nodos n where n.id = v_t.nodo_id;
  create temporary table if not exists _candidatos (
    persona_id uuid, nombre text, apellidos text, bloqueado boolean, avisos jsonb, minutos_ejercicio integer
  ) on commit drop;
  truncate _candidatos;

  for v_c in
    select p.id, p.nombre, p.apellidos
    from public.personas p
    where p.entidad_id = v_t.entidad_id and p.activo
      and p.id is distinct from v_t.persona_id
      and public._es_integrante_de(p.id, v_t.nodo_id, v_t.estamento_id)
      and not exists (
        select 1 from public.ausencias a
        where a.persona_id = p.id and a.estado = 'aprobada'
          and tstzrange(a.inicio, a.fin, '[)') && tstzrange(v_t.inicio, v_t.fin, '[)'))
      and not exists (
        select 1 from public.turnos o
        where o.persona_id = p.id and o.estado in ('borrador', 'publicado', 'realizado')
          and tstzrange(o.inicio, o.fin, '[)') && tstzrange(v_t.inicio, v_t.fin, '[)'))
  loop
    v_avisos := '[]';
    v_bloqueado := false;
    begin
      update public.turnos set persona_id = v_c.id where id = p_turno;
      select coalesce(jsonb_agg(jsonb_build_object('dureza', e.dureza, 'detalle', e.detalle)), '[]'),
             coalesce(bool_or(e.dureza = 'absoluta'), false)
      into v_avisos, v_bloqueado
      from public._evaluar(array[p_turno]) e;
      raise exception using errcode = 'SIM01';
    exception
      when sqlstate 'SIM01' then null;
    end;
    insert into _candidatos values (
      v_c.id, v_c.nombre, v_c.apellidos, v_bloqueado, v_avisos,
      (select coalesce(sum(m.minutos), 0)::integer from public.movimientos m
       where m.persona_id = v_c.id and m.en_jornada
         and m.ejercicio = extract(year from v_t.inicio at time zone v_zona)));
  end loop;

  return query
  select c.persona_id, c.nombre, c.apellidos, c.bloqueado, c.avisos, c.minutos_ejercicio
  from _candidatos c
  order by c.bloqueado, jsonb_array_length(c.avisos), c.minutos_ejercicio, c.apellidos;
end
$$;

-- Enlace secreto para suscribir el calendario. Se devuelve una sola vez.
create or replace function public.crear_calendario(p_incluir_externos boolean default false)
returns text
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  if auth.uid() is null then
    raise exception 'Hace falta iniciar sesión.';
  end if;
  insert into public.calendarios (usuario_id, token_hash, incluir_externos)
  values (auth.uid(), encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), coalesce(p_incluir_externos, false));
  return v_token;
end
$$;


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

comment on function public.calendario_ics(text) is
  'Los turnos publicados o hechos de la cuenta dueña de un enlace de calendario (sin sesión: lo llama la ruta .ics). Comprueba la huella del enlace y que siga activo.';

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


-- 11b. Cobertura y festivos -----------------------------------------------
-- La cobertura dice cuántas personas lleva cada tipo de turno de una unidad y
-- estamento según la clase de día. Cada turno vivo es un puesto; los tramos de
-- un turno fraccionado son uno solo, con la fecha y el tipo del turno original.
-- Un puesto cuyo titular tiene una ausencia aprobada (por cambiar) sigue
-- ocupado, pero no cuenta como cubierto. Si un tipo dice a quién reemplaza, sus
-- personas por encima de lo requerido ocupan el lugar de las de ese otro tipo:
-- ese día al otro le hace falta menos gente y a este le cabe más.

-- 1 -> "1 persona"; 3 -> "3 personas"
create or replace function public._n_personas(p_n integer)
returns text
language sql immutable
set search_path = public, extensions, pg_temp
as $$
  select p_n || case when p_n = 1 then ' persona' else ' personas' end
$$;

-- "Guardia 24 h" -> "turno de guardia 24 h"
create or replace function public._turno_de(p_tipo uuid)
returns text
language sql stable security definer
set search_path = public, extensions, pg_temp
as $$
  select 'turno de ' || lower(left(tt.nombre, 1)) || substr(tt.nombre, 2)
  from public.tipos_turno tt where tt.id = p_tipo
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

-- Cobertura día por día y tipo de turno, sin mirar quién pregunta: lo previsto
-- (con los reemplazos de ese día), lo que hay y quiénes. p_sin deja fuera unos
-- puestos, para ver cómo estaba el día antes de un cambio.
create or replace function public._cobertura_rango(
  p_nodo uuid, p_estamento uuid, p_desde date, p_hasta date, p_estados text[], p_sin uuid[] default '{}')
returns table (
  fecha date, clase text, festivo text, festivo_sin_revisar boolean,
  tipo_turno_id uuid, inicio_local time, minutos integer,
  requeridas_base integer, tope_base integer, requeridas integer, tope integer,
  en_lugar_de uuid, cubierto_por uuid, reemplazos integer,
  ocupados integer, cubiertas integer, por_cambiar integer, sin_cubrir integer, justificados integer)
language sql stable security definer
set search_path = public, extensions, pg_temp
set jit = off
as $$
  with dias as materialized (
    select g::date as fecha, fe.nombre as festivo, fe.estado as festivo_estado,
           case when fe.nombre is not null then 'festivo'
                when extract(isodow from g) in (6, 7) then 'fin_de_semana'
                else 'laborable' end as clase
    from generate_series(p_desde::timestamp, p_hasta::timestamp, interval '1 day') g
    left join lateral public._festivo_de(p_nodo, g::date) fe on true
  ),
  tipos as (
    select tt.id, tt.inicio_local, tt.minutos
    from public.tipos_turno tt
    join public.nodos tn on tn.id = tt.nodo_id
    join public.nodos n on n.id = p_nodo
    where n.ruta <@ tn.ruta and tt.activo
      and (tt.estamento_id is null or tt.estamento_id = p_estamento)
  ),
  previsto as materialized (
    select d.fecha, d.clase, d.festivo, d.festivo_estado, ti.id as tipo, ti.inicio_local, ti.minutos,
           c.requeridas, c.tope, c.reemplaza
    from dias d
    cross join tipos ti
    left join lateral public._cobertura_clase(p_nodo, p_estamento, ti.id, d.fecha, d.clase) c on true
  ),
  p as materialized (
    select pu.* from public._puestos(p_nodo, p_estamento, p_desde, p_hasta, p_estados) pu
    where not (pu.puesto = any (coalesce(p_sin, '{}')))
  ),
  base as materialized (
    select pr.fecha, pr.clase, pr.festivo, pr.festivo_estado, pr.tipo, pr.inicio_local, pr.minutos,
           pr.requeridas, pr.tope, pr.reemplaza,
           (count(p.puesto) filter (where p.ocupado))::integer as ocupados,
           (count(p.puesto) filter (where p.cubierto))::integer as cubiertas,
           (count(p.puesto) filter (where p.ocupado and not p.cubierto))::integer as por_cambiar,
           (count(p.puesto) filter (where not p.ocupado))::integer as sin_cubrir,
           (count(p.puesto) filter (where p.ocupado and p.justificado))::integer as justificados
    from previsto pr
    left join p on p.fecha = pr.fecha and p.tipo_turno_id = pr.tipo
    group by pr.fecha, pr.clase, pr.festivo, pr.festivo_estado, pr.tipo, pr.inicio_local, pr.minutos,
             pr.requeridas, pr.tope, pr.reemplaza
  ),
  -- quien necesita compañía en un tipo de turno hace que ese día la segunda
  -- persona no sea opcional: el turno pide al menos dos
  comp as (
    select b.fecha, b.tipo, greatest(2 - b.requeridas, 0) as extra
    from base b
    join public.nodos n on n.id = p_nodo
    where b.requeridas is not null and exists (
      select 1
      from p
      join public.reglas r on r.clave = 'acompanado' and r.activa and r.persona_id = any (p.personas)
        and r.valores ->> 'tipo_turno_id' = p.tipo_turno_id::text
        and (r.estamento_id is null or r.estamento_id = p_estamento)
        and (r.vigente_desde is null or r.vigente_desde <= p.fecha)
        and (r.vigente_hasta is null or r.vigente_hasta >= p.fecha)
      join public.nodos rn on rn.id = r.nodo_id
      where p.fecha = b.fecha and p.tipo_turno_id = b.tipo and n.ruta <@ rn.ruta)
  ),
  -- las personas de un tipo por encima de lo requerido ocupan el lugar de las
  -- del tipo que reemplaza, hasta lo que ese requiere; la que pide quien necesita
  -- compañía lo ocupa aunque todavía no esté
  sust as (
    select a.fecha, a.tipo as tipo_a, b.tipo as tipo_b,
           least(greatest(a.ocupados - a.requeridas, coalesce(cp.extra, 0), 0), b.requeridas) as n
    from base a
    join base b on b.fecha = a.fecha and b.tipo = a.reemplaza
    left join comp cp on cp.fecha = a.fecha and cp.tipo = a.tipo
    where a.requeridas is not null and b.requeridas is not null
  ),
  sa as (
    select s.fecha, s.tipo_a as tipo, sum(s.n)::integer as n, min(s.tipo_b::text)::uuid as otro
    from sust s where s.n > 0 group by s.fecha, s.tipo_a
  ),
  sb as (
    select s.fecha, s.tipo_b as tipo, sum(s.n)::integer as n, min(s.tipo_a::text)::uuid as otro
    from sust s where s.n > 0 group by s.fecha, s.tipo_b
  )
  select b.fecha, b.clase, b.festivo, b.festivo_estado = 'propuesto',
         b.tipo, b.inicio_local, b.minutos,
         b.requeridas, b.tope,
         case when b.requeridas is null then null
              else greatest(b.requeridas - coalesce(sb.n, 0), 0) + coalesce(cp.extra, 0) end,
         case when b.tope is null then null
              else greatest(b.tope - coalesce(sb.n, 0), 0) + greatest(coalesce(sa.n, 0), coalesce(cp.extra, 0)) end,
         sa.otro, sb.otro, coalesce(sa.n, 0) + coalesce(sb.n, 0),
         b.ocupados, b.cubiertas, b.por_cambiar, b.sin_cubrir, b.justificados
  from base b
  left join sa on sa.fecha = b.fecha and sa.tipo = b.tipo
  left join sb on sb.fecha = b.fecha and sb.tipo = b.tipo
  left join comp cp on cp.fecha = b.fecha and cp.tipo = b.tipo
$$;

-- Cobertura de una unidad y estamento, día por día y tipo de turno: lo previsto
-- (requeridas y tope, ya con los reemplazos del día) y lo que hay. en_lugar_de
-- dice qué turno cubren las personas de más de este; cubierto_por, qué turno
-- cubre a este. El equipo ve lo publicado; quien tiene cargo, también los borradores.
create or replace function public.cobertura(p_nodo uuid, p_estamento uuid, p_desde date, p_hasta date)
returns table (
  fecha date, clase text, festivo text, festivo_sin_revisar boolean,
  tipo_turno_id uuid, requeridas integer, tope integer,
  cubiertas integer, por_cambiar integer, sin_cubrir integer,
  falta integer, de_mas integer, de_mas_sin_motivo integer,
  en_lugar_de uuid, cubierto_por uuid, reemplazos integer)
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
set jit = off
as $$
#variable_conflict use_column
declare
  v_estados text[];
begin
  if public.puede('ver', p_nodo, p_estamento) then
    v_estados := array['borrador', 'publicado', 'realizado'];
  elsif public.es_integrante(p_nodo) then
    v_estados := array['publicado', 'realizado'];
  else
    raise exception 'No puedes ver este nodo.';
  end if;
  if p_hasta < p_desde or p_hasta - p_desde > 92 then
    raise exception 'El rango de fechas no es válido (máximo 93 días).';
  end if;
  return query
  select r.fecha, r.clase, r.festivo, r.festivo_sin_revisar,
         r.tipo_turno_id, r.requeridas, r.tope,
         r.cubiertas, r.por_cambiar, r.sin_cubrir,
         greatest(coalesce(r.requeridas, 0) - r.cubiertas, 0),
         case when r.tope is null then 0 else greatest(r.ocupados - r.tope, 0) end,
         case when r.tope is null then 0 else greatest(r.ocupados - r.tope - r.justificados, 0) end,
         r.en_lugar_de, r.cubierto_por, r.reemplazos
  from public._cobertura_rango(p_nodo, p_estamento, p_desde, p_hasta, v_estados) r
  order by r.fecha, r.inicio_local, r.minutos;
end
$$;

-- Personas de más que deja un cambio: unos turnos nuevos o tocados. Se mira
-- cada día que tocan, antes y después del cambio, y sobra lo que el cambio suma
-- por encima del tope sin contar a quien ya tiene motivo; lo de más que ya
-- estaba lo ve el cuadrante. Sobran primero los puestos del cambio, los más
-- nuevos. Si el cambio llena un turno que reemplaza a otro (la segunda persona
-- de la guardia), sobra el puesto del otro, aunque no se haya tocado. Con tope
-- 0 (ese día no se prevé el turno), cualquiera sobra.
create or replace function public._excesos(p_cambiados uuid[])
returns table (
  nodo_id uuid, estamento_id uuid, tipo_turno_id uuid, fecha date, clase text,
  ocupados integer, tope integer, sobran integer, sobrantes uuid[], detalle text)
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
set jit = off
as $$
#variable_conflict use_column
declare
  v_vivos constant text[] := array['borrador', 'publicado', 'realizado'];
begin
  return query
  with c as (
    select distinct t.nodo_id, t.estamento_id,
           (coalesce(o.inicio, t.inicio) at time zone n.zona_horaria)::date as fecha
    from public.turnos t
    left join public.turnos o on o.id = t.turno_origen_id
    join public.nodos n on n.id = t.nodo_id
    where t.id = any (p_cambiados) and t.persona_id is not null and t.estado = any (v_vivos)
  ),
  r as (
    select c.nodo_id, c.estamento_id, min(c.fecha) as desde, max(c.fecha) as hasta
    from c group by c.nodo_id, c.estamento_id
  ),
  pu as materialized (
    select r.nodo_id, r.estamento_id, p.puesto, p.tipo_turno_id, p.fecha, p.personas, p.ausentes,
           p.ocupado, p.justificado, p.creado, p.turnos && p_cambiados as cambiado
    from r
    cross join lateral public._puestos(r.nodo_id, r.estamento_id, r.desde, r.hasta, v_vivos) p
    join c on c.nodo_id = r.nodo_id and c.estamento_id = r.estamento_id and c.fecha = p.fecha
  ),
  sin as (
    select r.nodo_id, r.estamento_id, r.desde, r.hasta,
           coalesce(array_agg(pu.puesto) filter (where pu.cambiado), '{}') as puestos
    from r
    left join pu on pu.nodo_id = r.nodo_id and pu.estamento_id = r.estamento_id
    group by r.nodo_id, r.estamento_id, r.desde, r.hasta
  ),
  despues as materialized (
    select s.nodo_id, s.estamento_id, x.fecha, x.clase, x.festivo, x.tipo_turno_id,
           x.tope_base, x.tope, x.en_lugar_de, x.cubierto_por, x.reemplazos, x.ocupados, x.justificados
    from sin s
    cross join lateral public._cobertura_rango(s.nodo_id, s.estamento_id, s.desde, s.hasta, v_vivos) x
    join c on c.nodo_id = s.nodo_id and c.estamento_id = s.estamento_id and c.fecha = x.fecha
    where x.tope is not null
  ),
  antes as materialized (
    select s.nodo_id, s.estamento_id, x.fecha, x.tipo_turno_id,
           greatest(x.ocupados - x.tope - x.justificados, 0) as exceso
    from sin s
    cross join lateral public._cobertura_rango(s.nodo_id, s.estamento_id, s.desde, s.hasta, v_vivos, s.puestos) x
    join c on c.nodo_id = s.nodo_id and c.estamento_id = s.estamento_id and c.fecha = x.fecha
    where x.tope is not null
  ),
  k as (
    select d.*,
           greatest(d.ocupados - d.tope - d.justificados, 0) - coalesce(a.exceso, 0) as n,
           (select array_agg(q.puesto order by q.cambiado desc, q.creado desc, q.puesto)
            from pu q
            where q.nodo_id = d.nodo_id and q.estamento_id = d.estamento_id and q.fecha = d.fecha
              and q.tipo_turno_id = d.tipo_turno_id and q.ocupado and not q.justificado) as candidatos,
           (select array_agg(q.puesto order by q.creado, q.puesto)
            from pu q
            where q.nodo_id = d.nodo_id and q.estamento_id = d.estamento_id and q.fecha = d.fecha
              and q.tipo_turno_id = d.tipo_turno_id and q.ocupado and not q.cambiado) as previos
    from despues d
    left join antes a on a.nodo_id = d.nodo_id and a.estamento_id = d.estamento_id
                     and a.fecha = d.fecha and a.tipo_turno_id = d.tipo_turno_id
  ),
  s as (
    select k.*, (k.candidatos)[1:least(k.n, coalesce(cardinality(k.candidatos), 0))] as sobran_puestos
    from k
    where k.n > 0 and coalesce(cardinality(k.candidatos), 0) > 0
  ),
  -- nombres de un conjunto de puestos, en su orden, con «(por cambiar)» si toca
  nombres as (
    select s.nodo_id, s.estamento_id, s.fecha, s.tipo_turno_id, l.lista, string_agg(
             public._nombre(x.persona) || case when x.persona = any (x.ausentes) then ' (por cambiar)' else '' end,
             ', ' order by x.orden) as texto,
           count(*)::integer as cuantas
    from s
    cross join lateral (values
      ('previos', s.previos),
      ('otro', (select array_agg(q.puesto order by q.creado, q.puesto) from pu q
                where q.nodo_id = s.nodo_id and q.estamento_id = s.estamento_id and q.fecha = s.fecha
                  and q.tipo_turno_id = s.cubierto_por and q.ocupado)),
      ('sobran_previos', (select array_agg(sp.puesto order by sp.orden)
                          from unnest(s.sobran_puestos) with ordinality sp (puesto, orden)
                          where sp.puesto = any (coalesce(s.previos, '{}'))))
    ) l (lista, puestos)
    cross join lateral (
      select pe.persona, q.ausentes, o.orden * 100 + pe.orden as orden
      from unnest(coalesce(l.puestos, '{}')) with ordinality o (puesto, orden)
      join pu q on q.puesto = o.puesto
      cross join lateral unnest(q.personas) with ordinality pe (persona, orden)
    ) x
    group by s.nodo_id, s.estamento_id, s.fecha, s.tipo_turno_id, l.lista
  )
  select s.nodo_id, s.estamento_id, s.tipo_turno_id, s.fecha, s.clase, s.ocupados, s.tope,
         cardinality(s.sobran_puestos)::integer, s.sobran_puestos,
         case
           when s.tope_base = 0 then
             format('El %s no está previsto el %s%s.', public._turno_de(s.tipo_turno_id), public._dia_texto(s.fecha),
                    case when s.festivo is not null then format(' (festivo: %s)', s.festivo)
                         when s.clase = 'fin_de_semana' then ' (fin de semana)' else '' end)
           when s.cubierto_por is not null and s.tope = 0 then
             format('El %s no hace falta el %s: el %s va con %s (%s).%s',
                    public._turno_de(s.tipo_turno_id), public._dia_texto(s.fecha), public._turno_de(s.cubierto_por),
                    public._n_personas(no.cuantas), no.texto,
                    case when ns.texto is not null then format(' Lo tiene %s.', ns.texto) else '' end)
           when s.cubierto_por is not null then
             format('El %s del %s queda con %s y lo previsto es %s, porque el %s va con %s (%s).',
                    public._turno_de(s.tipo_turno_id), public._dia_texto(s.fecha), public._n_personas(s.ocupados),
                    s.tope, public._turno_de(s.cubierto_por), public._n_personas(no.cuantas), no.texto)
           when coalesce(cardinality(s.previos), 0) >= s.tope then
             format('Ya hay %s en el %s del %s: %s. Lo previsto es %s.',
                    public._n_personas(cardinality(s.previos)), public._turno_de(s.tipo_turno_id), public._dia_texto(s.fecha),
                    np.texto,
                    case when s.en_lugar_de is not null
                         then format('%s y %s más en lugar del %s', s.tope_base, s.reemplazos, public._turno_de(s.en_lugar_de))
                         else s.tope::text end)
           else
             format('El %s del %s queda con %s y lo previsto es %s.',
                    public._turno_de(s.tipo_turno_id), public._dia_texto(s.fecha), public._n_personas(s.ocupados), s.tope)
         end
  from s
  left join nombres np on np.nodo_id = s.nodo_id and np.estamento_id = s.estamento_id and np.fecha = s.fecha
                      and np.tipo_turno_id = s.tipo_turno_id and np.lista = 'previos'
  left join nombres no on no.nodo_id = s.nodo_id and no.estamento_id = s.estamento_id and no.fecha = s.fecha
                      and no.tipo_turno_id = s.tipo_turno_id and no.lista = 'otro'
  left join nombres ns on ns.nodo_id = s.nodo_id and ns.estamento_id = s.estamento_id and ns.fecha = s.fecha
                      and ns.tipo_turno_id = s.tipo_turno_id and ns.lista = 'sobran_previos';
end
$$;

-- Aviso de personas de más (RG003). Sin forzar o sin motivo, frena el cambio y
-- no queda nada hecho. Con forzar y motivo, el motivo queda en los puestos que
-- sobran (también el del turno que la guardia doble deja de más), y el cuadrante lo muestra.
create or replace function public._aplicar_cobertura(p_cambiados uuid[], p_forzar boolean, p_motivo text)
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_excesos jsonb;
  v record;
  v_n integer := 0;
  v_k integer;
begin
  if p_cambiados is null or cardinality(p_cambiados) = 0 then
    return 0;
  end if;
  select coalesce(jsonb_agg(to_jsonb(e)), '[]') into v_excesos from public._excesos(p_cambiados) e;
  if jsonb_array_length(v_excesos) = 0 then
    return 0;
  end if;
  if not coalesce(p_forzar, false) or char_length(btrim(coalesce(p_motivo, ''))) < 3 then
    raise exception using
      errcode = 'RG003',
      message = (select string_agg(e ->> 'detalle', ' ') from jsonb_array_elements(v_excesos) e),
      detail = v_excesos::text,
      hint = 'Se puede añadir igualmente indicando el motivo, que verá el equipo, o cancelar la asignación.';
  end if;
  for v in select * from public._excesos(p_cambiados) loop
    update public.turnos t
    set exceso_motivo = left(btrim(p_motivo), 500), exceso_por = public.mi_persona(t.entidad_id)
    where coalesce(t.turno_origen_id, t.id) = any (v.sobrantes)
      and t.estado in ('borrador', 'publicado', 'realizado') and t.exceso_motivo is null;
    get diagnostics v_k = row_count;
    v_n := v_n + v_k;
  end loop;
  return v_n;
end
$$;

-- El director o un jefe define la cobertura de una unidad y estamento desde una
-- fecha (por defecto, hoy). Lo que empezaba ese día o después se reemplaza; lo
-- que seguía vigente queda como historia hasta el día antes.
-- p_filas: [{"tipo_turno_id": "...", "clase": "laborable", "requeridas": 1, "tope": null,
--            "sin_tope": false, "reemplaza_tipo_id": "..."}, ...]
-- sin_tope (opcional) hace de lo requerido un mínimo: nadie sobra.
-- reemplaza_tipo_id es opcional: en una clase de día, cada turno reemplaza como
-- mucho a uno, a cada turno lo reemplaza como mucho uno y no hay cadenas.
create or replace function public.definir_cobertura(
  p_nodo uuid, p_estamento uuid, p_filas jsonb, p_desde date default null)
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_entidad uuid;
  v_desde date;
  v_n integer;
begin
  if not public.puede('cobertura', p_nodo, p_estamento) then
    raise exception 'Solo el director o un jefe de esta unidad pueden definir su cobertura.';
  end if;
  if jsonb_typeof(p_filas) is distinct from 'array' or jsonb_array_length(p_filas) = 0 then
    raise exception 'Faltan las filas de la cobertura.';
  end if;
  select n.entidad_id, coalesce(p_desde, (now() at time zone n.zona_horaria)::date)
  into v_entidad, v_desde
  from public.nodos n where n.id = p_nodo;
  if exists (
    select 1 from jsonb_array_elements(p_filas) f
    where not exists (
      select 1
      from public.tipos_turno tt
      join public.nodos tn on tn.id = tt.nodo_id
      join public.nodos n on n.id = p_nodo
      where tt.id = (f ->> 'tipo_turno_id')::uuid and n.ruta <@ tn.ruta
        and (tt.estamento_id is null or tt.estamento_id = p_estamento))) then
    raise exception 'Algún tipo de turno no corresponde a esta unidad o estamento.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_filas) f
    where nullif(f ->> 'reemplaza_tipo_id', '') is not null
      and ((f ->> 'reemplaza_tipo_id') = (f ->> 'tipo_turno_id')
           or not exists (
             select 1
             from public.tipos_turno tt
             join public.nodos tn on tn.id = tt.nodo_id
             join public.nodos n on n.id = p_nodo
             where tt.id = (f ->> 'reemplaza_tipo_id')::uuid and n.ruta <@ tn.ruta
               and (tt.estamento_id is null or tt.estamento_id = p_estamento)))) then
    raise exception 'Un turno solo puede ocupar el lugar de otro tipo de turno de esta unidad y estamento.';
  end if;
  if exists (
    with r as (
      select coalesce(nullif(f ->> 'clase', ''), '*') as clase, f ->> 'tipo_turno_id' as tipo,
             nullif(f ->> 'reemplaza_tipo_id', '') as reemplaza
      from jsonb_array_elements(p_filas) f)
    select 1 from r where r.reemplaza is not null
    group by r.clase, r.reemplaza having count(*) > 1
    union all
    select 1 from r a join r b on b.clase = a.clase and b.reemplaza = a.tipo
    where a.reemplaza is not null) then
    raise exception 'En un mismo tipo de día, a cada turno lo reemplaza uno solo y quien reemplaza no puede ser reemplazado.';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_filas) f
    where coalesce((f ->> 'sin_tope')::boolean, false) and nullif(f ->> 'tope', '') is not null) then
    raise exception 'Un turno sin tope no lleva número de tope.';
  end if;
  delete from public.coberturas
  where nodo_id = p_nodo and estamento_id = p_estamento and vigente_desde >= v_desde;
  update public.coberturas set vigente_hasta = v_desde - 1
  where nodo_id = p_nodo and estamento_id = p_estamento
    and (vigente_desde is null or vigente_desde < v_desde)
    and (vigente_hasta is null or vigente_hasta >= v_desde);
  insert into public.coberturas (entidad_id, nodo_id, estamento_id, tipo_turno_id, clase, requeridas, tope,
                                 reemplaza_tipo_id, vigente_desde, sin_tope)
  select v_entidad, p_nodo, p_estamento, (f ->> 'tipo_turno_id')::uuid, nullif(f ->> 'clase', ''),
         (f ->> 'requeridas')::integer, (f ->> 'tope')::integer, nullif(f ->> 'reemplaza_tipo_id', '')::uuid, v_desde,
         coalesce((f ->> 'sin_tope')::boolean, false)
  from jsonb_array_elements(p_filas) f;
  get diagnostics v_n = row_count;
  return v_n;
end
$$;

-- El jefe pone a una persona en un turno del cuadrante (borrador). Si ese día ya
-- hay un puesto de ese tipo sin cubrir, lo ocupa; si no, crea el turno. Si con
-- ella el turno pasa de lo previsto, avisa (RG003) y no hace nada; con forzar y
-- motivo, la añade y el motivo queda en el turno. Lo que pone el jefe es suyo: un
-- puesto que dejó sin cubrir el generador deja de ser de la propuesta y no se va
-- al volver a sugerirla.
create or replace function public.asignar_turno(
  p_nodo uuid, p_estamento uuid, p_tipo_turno uuid, p_fecha date, p_persona uuid,
  p_forzar boolean default false, p_motivo text default null)
returns uuid
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_entidad uuid;
  v_zona text;
  v_tt public.tipos_turno;
  v_id uuid;
begin
  if not public.puede('gestionar', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para gestionar este cuadrante.';
  end if;
  if p_persona is null or not public._es_integrante_de(p_persona, p_nodo, p_estamento) then
    raise exception 'Esa persona no pertenece a la unidad y estamento del turno.';
  end if;
  select n.entidad_id, n.zona_horaria into v_entidad, v_zona from public.nodos n where n.id = p_nodo;
  select * into v_tt from public.tipos_turno where id = p_tipo_turno;
  if not found then
    raise exception 'Ese tipo de turno no existe.';
  end if;
  select t.id into v_id
  from public.turnos t
  where t.nodo_id = p_nodo and t.estamento_id = p_estamento and t.tipo_turno_id = p_tipo_turno
    and t.estado = 'borrador' and t.persona_id is null and t.turno_origen_id is null
    and (t.inicio at time zone v_zona)::date = p_fecha
  order by t.created_at
  limit 1
  for update;
  begin
    if v_id is not null then
      update public.turnos set persona_id = p_persona, origen = case when origen = 'generador' then 'manual' else origen end
      where id = v_id;
    else
      insert into public.turnos (entidad_id, nodo_id, estamento_id, tipo_turno_id, persona_id, inicio, fin, estado, origen)
      values (v_entidad, p_nodo, p_estamento, p_tipo_turno, p_persona,
              (p_fecha + v_tt.inicio_local) at time zone v_zona,
              (p_fecha + v_tt.inicio_local + make_interval(mins => v_tt.minutos)) at time zone v_zona,
              'borrador', 'manual')
      returning id into v_id;
    end if;
  exception
    when exclusion_violation then
      raise exception '% ya tiene otro turno que se cruza con este.', public._nombre(p_persona);
  end;
  perform public._aplicar_cobertura(array[v_id], p_forzar, p_motivo);
  return v_id;
end
$$;

-- Motivo de una persona de más que ya está en el cuadrante (por ejemplo, la
-- puso un ciclo). Quitarla es borrar el borrador o anular el turno publicado.
create or replace function public.justificar_exceso(p_turno uuid, p_motivo text)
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
  if char_length(btrim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Escribe el motivo: lo verá el equipo.';
  end if;
  update public.turnos
  set exceso_motivo = left(btrim(p_motivo), 500), exceso_por = public.mi_persona(v_t.entidad_id)
  where id = p_turno;
end
$$;

-- Festivos del calendario público para el nodo que dice su país y un año. La
-- lista sale de date-holidays (scripts/festivos.mts, modo json) y la entrega
-- quien tiene la clave de servicio: todavía no hay tarea anual ni se piden solos
-- al poner o cambiar el país de un nodo. Entran como propuestos y ya cuentan; a quien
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

comment on function public.importar_turnos(uuid, uuid, jsonb, jsonb, jsonb) is
  'Aplica una importación revisada de la planilla (S12): crea lo nuevo en borrador, cambia los días que se toman de la planilla (con aviso si estaban publicados) y guarda el formato y los nombres. Devuelve cuántos turnos creó, borró y anuló, y los avisos de cobertura de esos días.';


-- 12. Tareas periódicas ---------------------------------------------------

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

create or replace function public.caducar_solicitudes()
returns integer
language plpgsql security definer
set search_path = public, extensions, pg_temp
as $$
declare
  v_s record;
  v_n integer := 0;
begin
  for v_s in
    update public.solicitudes set estado = 'caducada', resuelta_en = now()
    where estado in ('pendiente_colega', 'pendiente_jefe') and caduca_en is not null and caduca_en <= now()
    returning id, solicitante_id, tipo
  loop
    perform public._avisar(array[v_s.solicitante_id], 'solicitud', 'Cambio caducado',
      format('Tu %s caducó sin respuesta.', public._nombre_tipo(v_s.tipo)), '/solicitudes/' || v_s.id);
    v_n := v_n + 1;
  end loop;
  update public.ofertas set estado = 'cerrada'
  where estado = 'abierta' and cierra_en is not null and cierra_en <= now();
  return v_n;
end
$$;

create or replace function public.tareas_periodicas()
returns void
language sql security definer
set search_path = public, extensions, pg_temp
as $$
  select public.caducar_solicitudes();
  select public.marcar_realizados();
$$;


-- 13. Horas: saldos e informes --------------------------------------------

-- Objetivo de un año según los contratos, prorrateado por días de vigencia.
create or replace function public.objetivo_minutos(p_persona uuid, p_ejercicio integer)
returns integer
language sql stable
set search_path = public, extensions, pg_temp
as $$
  select coalesce(round(sum(
    case k.jornada_periodo
      when 'ejercicio' then k.jornada_minutos::numeric * x.vigentes / x.largo_ejercicio
      when 'mes' then k.jornada_minutos::numeric * 12 * x.vigentes / x.largo_ejercicio
      else k.jornada_minutos::numeric * x.vigentes / 7
    end))::integer, 0)
  from public.contratos k
  cross join lateral (
    select (make_date(p_ejercicio, 12, 31) - make_date(p_ejercicio, 1, 1) + 1) as largo_ejercicio,
           (least(coalesce(k.vigente_hasta, make_date(p_ejercicio, 12, 31)), make_date(p_ejercicio, 12, 31))
            - greatest(k.vigente_desde, make_date(p_ejercicio, 1, 1)) + 1) as vigentes) x
  where k.persona_id = p_persona
    and k.vigente_desde <= make_date(p_ejercicio, 12, 31)
    and (k.vigente_hasta is null or k.vigente_hasta >= make_date(p_ejercicio, 1, 1))
$$;

create view public.saldos with (security_invoker = true) as
select m.entidad_id, m.persona_id, m.ejercicio, m.periodo,
  coalesce(sum(m.minutos) filter (where m.en_jornada), 0)::integer as minutos_jornada,
  coalesce(sum(m.minutos) filter (where not m.en_jornada), 0)::integer as minutos_aparte,
  coalesce(sum(m.minutos) filter (where m.tipo = 'realizado'), 0)::integer as realizado,
  coalesce(sum(m.minutos) filter (where m.tipo = 'cambio_hora'), 0)::integer as cambio_hora,
  coalesce(sum(m.minutos) filter (where m.tipo = 'saldo_anterior'), 0)::integer as saldo_anterior,
  coalesce(sum(m.minutos) filter (where m.tipo = 'pago_extra'), 0)::integer as pago_extra,
  coalesce(sum(m.minutos) filter (where m.tipo = 'ajuste'), 0)::integer as ajuste
from public.movimientos m
group by m.entidad_id, m.persona_id, m.ejercicio, m.periodo;

create view public.saldos_anuales with (security_invoker = true) as
select s.entidad_id, s.persona_id, s.ejercicio,
  sum(s.minutos_jornada)::integer as minutos_jornada,
  sum(s.minutos_aparte)::integer as minutos_aparte,
  public.objetivo_minutos(s.persona_id, s.ejercicio) as objetivo,
  (sum(s.minutos_jornada) - public.objetivo_minutos(s.persona_id, s.ejercicio))::integer as saldo
from public.saldos s
group by s.entidad_id, s.persona_id, s.ejercicio;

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

-- Guardias de cada persona en un rango de días, por clase de día: viernes, sábados,
-- domingos y festivos entre semana (un festivo en viernes cuenta como festivo). Con esto se
-- ve si el reparto del año es parejo en proporción a las guardias de cada uno; lo usa el
-- generador. Cuenta cada turno vivo de un tipo que es guardia, también cada tramo.
create or replace function public.reparto_guardias(p_nodo uuid, p_estamento uuid, p_desde date, p_hasta date)
returns table (persona_id uuid, guardias integer, viernes integer, sabados integer, domingos integer, festivos integer)
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
#variable_conflict use_column
declare
  v_zona text;
begin
  if not public.puede('ver', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para ver este cuadrante.';
  end if;
  select n.zona_horaria into v_zona from public.nodos n where n.id = p_nodo;
  return query
  with g as (
    select t.persona_id, (t.inicio at time zone v_zona)::date as fecha
    from public.turnos t
    join public.tipos_turno tt on tt.id = t.tipo_turno_id and tt.guardia
    where t.nodo_id = p_nodo and t.estamento_id = p_estamento and t.persona_id is not null
      and t.estado in ('borrador', 'publicado', 'realizado')
      and (t.inicio at time zone v_zona)::date between p_desde and p_hasta
  ),
  c as (
    select g.persona_id, public._clase_dia(p_nodo, g.fecha) as clase, extract(isodow from g.fecha)::integer as dia
    from g
  )
  select c.persona_id, count(*)::integer,
         (count(*) filter (where c.dia = 5 and c.clase <> 'festivo'))::integer,
         (count(*) filter (where c.dia = 6))::integer,
         (count(*) filter (where c.dia = 7))::integer,
         (count(*) filter (where c.dia < 6 and c.clase = 'festivo'))::integer
  from c
  group by c.persona_id;
end
$$;

-- La cuenta de la jornada ordinaria de un mes, persona por persona, en una unidad que la
-- lleva por días laborables (tiene un turno de jornada ordinaria, como la mañana de un
-- hospital público). Cada día laborable de cada persona es una de estas cosas, en este
-- orden: trabajado (tiene su turno ordinario), valorado (cae en el descanso tras una
-- guardia que cuenta como trabajado), reducción (un día de su reducción de jornada),
-- ausencia (otra ausencia aprobada) o sin justificar. Junto a eso, la bolsa de la
-- reducción del mes y de su periodo, las guardias frente a lo que pidió y los demás turnos,
-- que se pagan aparte (los módulos). Cuenta lo previsto: borradores, publicados y hechos.
-- De la bolsa de la reducción se gastan solo los días que quedan como reducción: uno que ya
-- era descanso tras una guardia no la gasta. Las guardias y los demás turnos son los de esta
-- unidad; los de otra no se cuentan aquí.
create or replace function public.cuenta_mes(p_nodo uuid, p_estamento uuid, p_ejercicio integer, p_periodo integer)
returns table (
  persona_id uuid, nombre text,
  laborables integer, minutos_jornada integer,
  trabajados integer, valorados integer, reduccion integer, ausencias integer, sin_justificar integer,
  reduccion_porcentaje numeric, reduccion_bolsa_mes integer,
  reduccion_desde date, reduccion_hasta date, reduccion_bolsa integer, reduccion_usada integer,
  guardias integer, guardias_min integer, guardias_max integer, minutos_guardia integer,
  otros integer, minutos_otros integer)
language plpgsql stable security definer
set search_path = public, extensions, pg_temp
as $$
#variable_conflict use_column
declare
  v_zona text;
  v_ruta extensions.ltree;
  v_ini date := make_date(p_ejercicio, p_periodo, 1);
  v_fin date := (make_date(p_ejercicio, p_periodo, 1) + interval '1 month - 1 day')::date;
  v_ord public.tipos_turno;
begin
  if not public.puede('gestionar', p_nodo, p_estamento) then
    raise exception 'No tienes permiso para gestionar este cuadrante.';
  end if;
  select n.zona_horaria, n.ruta into v_zona, v_ruta from public.nodos n where n.id = p_nodo;
  select tt.* into v_ord
  from public.tipos_turno tt
  join public.nodos tn on tn.id = tt.nodo_id
  where v_ruta <@ tn.ruta and tt.activo and tt.ordinario
    and (tt.estamento_id is null or tt.estamento_id = p_estamento)
  order by extensions.nlevel(tn.ruta) desc, tt.estamento_id nulls last
  limit 1;
  if v_ord.id is null then
    raise exception 'Esta unidad no tiene turno de jornada ordinaria: su jornada no se cuenta por días laborables.';
  end if;
  return query
  with equipo as (
    select distinct k.persona_id
    from public.contratos k
    join public.personas p on p.id = k.persona_id and p.activo
    where k.nodo_id = p_nodo and k.estamento_id = p_estamento
      and k.vigente_desde <= v_fin and (k.vigente_hasta is null or k.vigente_hasta >= v_ini)
  ),
  -- la reducción de cada uno que toca el mes (si hay dos, la última)
  rjs as (
    select distinct on (r1.persona_id) r1.persona_id, r1.porcentaje, r1.desde, r1.hasta
    from public.reducciones r1
    where r1.persona_id in (select e.persona_id from equipo e) and r1.desde <= v_fin and r1.hasta >= v_ini
    order by r1.persona_id, r1.desde desc
  ),
  -- los días laborables del mes y, para quien tiene reducción, también los de su periodo hasta
  -- el mes: lo gastado de la bolsa sale de cómo quedó cada uno de esos días
  rango as (
    select least(v_ini, min(r.desde)) as desde from rjs r
  ),
  dias as (
    select g::date as fecha,
           (g::date + v_ord.inicio_local) at time zone v_zona as entra,
           (g::date + v_ord.inicio_local + make_interval(mins => v_ord.minutos)) at time zone v_zona as sale
    from rango, generate_series(rango.desde::timestamp, v_fin::timestamp, interval '1 day') g
    where public._clase_dia(p_nodo, g::date) = 'laborable'
  ),
  vivos as (
    select t.persona_id, t.tipo_turno_id, t.inicio, t.fin, tt.guardia, tt.ordinario, tt.minutos_pase,
           (t.inicio at time zone v_zona)::date as fecha,
           t.nodo_id = p_nodo and t.estamento_id = p_estamento as de_la_unidad
    from public.turnos t
    join public.tipos_turno tt on tt.id = t.tipo_turno_id
    where t.persona_id in (select e.persona_id from equipo e)
      and t.estado in ('borrador', 'publicado', 'realizado')
      and t.fin > ((select r.desde from rango r) - 3)::timestamp at time zone v_zona
      and t.inicio < (v_fin + 1)::timestamp at time zone v_zona
  ),
  descansos as (
    select v.persona_id, v.fin as desde,
           v.fin + make_interval(mins => max((r.valores ->> 'minutos')::integer)) as hasta
    from vivos v
    join public.reglas r on r.clave = 'descanso_tras_turno' and r.activa
      and r.valores ->> 'tipo_turno_id' = v.tipo_turno_id::text
      and coalesce((r.valores ->> 'valorado')::boolean, false)
      and (r.persona_id is null or r.persona_id = v.persona_id)
      and (r.estamento_id is null or r.estamento_id = p_estamento)
      and (r.vigente_desde is null or r.vigente_desde <= v.fecha)
      and (r.vigente_hasta is null or r.vigente_hasta >= v.fecha)
    join public.nodos rn on rn.id = r.nodo_id and v_ruta <@ rn.ruta
    group by v.persona_id, v.fin
  ),
  estados as (
    select e.persona_id, d.fecha,
      case
        when exists (select 1 from vivos v where v.persona_id = e.persona_id and v.ordinario
                     and v.inicio < d.sale and v.fin > d.entra) then 'trabajado'
        when exists (select 1 from descansos x where x.persona_id = e.persona_id
                     and d.entra >= x.desde and d.entra < x.hasta) then 'valorado'
        when exists (select 1 from public.ausencias a where a.persona_id = e.persona_id and a.estado = 'aprobada'
                     and a.tipo = 'reduccion' and a.inicio < d.sale and a.fin > d.entra) then 'reduccion'
        when exists (select 1 from public.ausencias a where a.persona_id = e.persona_id and a.estado = 'aprobada'
                     and a.inicio < d.sale and a.fin > d.entra) then 'ausencia'
        else 'sin_justificar'
      end as que
    from equipo e
    cross join dias d
    left join rjs r on r.persona_id = e.persona_id
    where d.fecha >= v_ini or d.fecha >= r.desde
  ),
  cuenta as (
    select s.persona_id,
           (count(*) filter (where s.que = 'trabajado'))::integer as trabajados,
           (count(*) filter (where s.que = 'valorado'))::integer as valorados,
           (count(*) filter (where s.que = 'reduccion'))::integer as reduccion,
           (count(*) filter (where s.que = 'ausencia'))::integer as ausencias,
           (count(*) filter (where s.que = 'sin_justificar'))::integer as sin_justificar
    from estados s
    where s.fecha >= v_ini
    group by s.persona_id
  ),
  rj as (
    select r.persona_id, r.porcentaje, r.desde, r.hasta,
      (select round(sum(r2.porcentaje / 100 * v_ord.minutos))::integer
       from public.reducciones r2
       join dias d on d.fecha between r2.desde and r2.hasta and d.fecha >= v_ini
       where r2.persona_id = r.persona_id) as bolsa_mes,
      (select round(r.porcentaje / 100 * v_ord.minutos * count(*))::integer
       from generate_series(r.desde::timestamp, r.hasta::timestamp, interval '1 day') g
       where public._clase_dia(p_nodo, g::date) = 'laborable') as bolsa,
      ((select count(*) from estados s
        where s.persona_id = r.persona_id and s.que = 'reduccion' and s.fecha between r.desde and least(r.hasta, v_fin))
       * v_ord.minutos)::integer as usada
    from rjs r
  ),
  turnos_mes as (
    select v.persona_id,
           (count(*) filter (where v.guardia))::integer as guardias,
           (sum(round(extract(epoch from (v.fin - v.inicio)) / 60) + v.minutos_pase) filter (where v.guardia))::integer as minutos_guardia,
           (count(*) filter (where not v.guardia and not v.ordinario))::integer as otros,
           (sum(round(extract(epoch from (v.fin - v.inicio)) / 60)) filter (where not v.guardia and not v.ordinario))::integer as minutos_otros
    from vivos v
    where v.fecha between v_ini and v_fin and v.de_la_unidad
    group by v.persona_id
  ),
  laborables as (
    select count(*)::integer as n from dias d where d.fecha >= v_ini
  )
  select e.persona_id, public._nombre(e.persona_id),
         l.n, l.n * v_ord.minutos,
         coalesce(c.trabajados, 0), coalesce(c.valorados, 0), coalesce(c.reduccion, 0),
         coalesce(c.ausencias, 0), coalesce(c.sin_justificar, 0),
         rj.porcentaje, coalesce(rj.bolsa_mes, 0), rj.desde, rj.hasta, rj.bolsa, rj.usada,
         coalesce(tm.guardias, 0), pe.guardias_min, pe.guardias_max, coalesce(tm.minutos_guardia, 0),
         coalesce(tm.otros, 0), coalesce(tm.minutos_otros, 0)
  from equipo e
  cross join laborables l
  left join cuenta c on c.persona_id = e.persona_id
  left join rj on rj.persona_id = e.persona_id
  left join turnos_mes tm on tm.persona_id = e.persona_id
  left join public.peticiones pe on pe.persona_id = e.persona_id and pe.nodo_id = p_nodo
    and pe.estamento_id = p_estamento and pe.ejercicio = p_ejercicio and pe.periodo = p_periodo
  order by 2;
end
$$;


-- Pone la reducción de jornada de una persona entre dos fechas (un mes o el año) y recorta
-- las que se cruzan: la de antes termina el día anterior, la de después empieza el día
-- siguiente y una que lo abarca se parte en dos. Con porcentaje 0 deja esas fechas sin
-- reducción. La cambia la propia persona o quien gestiona su unidad; las reglas por fila
-- de reducciones hacen el resto.
create or replace function public.definir_reduccion(p_persona uuid, p_porcentaje numeric, p_desde date, p_hasta date)
returns void
language plpgsql security invoker
set search_path = public, extensions, pg_temp
as $$
declare
  v_entidad uuid;
  r public.reducciones;
begin
  if p_persona is null or not (p_persona in (select public.mis_personas()) or public._puede_sobre_persona('gestionar', p_persona)) then
    raise exception 'No puedes cambiar la reducción de jornada de esta persona.' using errcode = '42501';
  end if;
  if p_desde is null or p_hasta is null or p_hasta < p_desde then
    raise exception 'La reducción necesita un periodo: la fecha final no puede ser anterior a la inicial.';
  end if;
  if p_porcentaje is null or p_porcentaje < 0 or p_porcentaje >= 100 then
    raise exception 'El porcentaje de reducción va de 0 a 99.';
  end if;
  select p.entidad_id into v_entidad from public.personas p where p.id = p_persona;
  for r in
    select * from public.reducciones x
    where x.persona_id = p_persona and x.desde <= p_hasta and x.hasta >= p_desde
    order by x.desde
    for update
  loop
    if r.desde < p_desde and r.hasta > p_hasta then
      update public.reducciones set hasta = p_desde - 1 where id = r.id;
      insert into public.reducciones (entidad_id, persona_id, porcentaje, desde, hasta)
      values (r.entidad_id, r.persona_id, r.porcentaje, p_hasta + 1, r.hasta);
    elsif r.desde < p_desde then
      update public.reducciones set hasta = p_desde - 1 where id = r.id;
    elsif r.hasta > p_hasta then
      update public.reducciones set desde = p_hasta + 1 where id = r.id;
    else
      delete from public.reducciones where id = r.id;
    end if;
  end loop;
  if p_porcentaje > 0 then
    insert into public.reducciones (entidad_id, persona_id, porcentaje, desde, hasta)
    values (v_entidad, p_persona, round(p_porcentaje, 2), p_desde, p_hasta);
  end if;
end
$$;


-- 14. Reglas de acceso por fila -------------------------------------------

do $$
declare
  t text;
begin
  for t in
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end
$$;

create policy entidades_ver on public.entidades for select to authenticated
  using (public.es_de_entidad(id));
create policy entidades_editar on public.entidades for update to authenticated
  using (public.es_administrador(id)) with check (public.es_administrador(id));

create policy nodos_ver on public.nodos for select to authenticated
  using (public.es_de_entidad(entidad_id));
create policy nodos_alta on public.nodos for insert to authenticated
  with check (padre_id is not null and public.puede('configurar', padre_id, null));
create policy nodos_editar on public.nodos for update to authenticated
  using (public.puede('configurar', id, null))
  with check (public.puede('configurar', coalesce(padre_id, id), null));
create policy nodos_baja on public.nodos for delete to authenticated
  using (padre_id is not null and public.puede('configurar', padre_id, null));

create policy estamentos_ver on public.estamentos for select to authenticated
  using (public.es_de_entidad(entidad_id));
create policy estamentos_escribir on public.estamentos for all to authenticated
  using (public.es_administrador(entidad_id)) with check (public.es_administrador(entidad_id));

create policy personas_ver on public.personas for select to authenticated
  using (public.es_de_entidad(entidad_id));
create policy personas_editar on public.personas for update to authenticated
  using (id in (select public.mis_personas()) or public.es_administrador(entidad_id))
  with check (id in (select public.mis_personas()) or public.es_administrador(entidad_id));

create policy correos_ver on public.correos for select to authenticated
  using (persona_id in (select public.mis_personas()) or public._puede_sobre_persona('configurar', persona_id));

create policy consentimientos_ver on public.consentimientos for select to authenticated
  using (persona_id in (select public.mis_personas()) or public.es_administrador(entidad_id));
create policy consentimientos_alta on public.consentimientos for insert to authenticated
  with check (persona_id in (select public.mis_personas()));
create policy consentimientos_retirar on public.consentimientos for update to authenticated
  using (persona_id in (select public.mis_personas()))
  with check (persona_id in (select public.mis_personas()));

create policy escalones_ver on public.escalones for select to authenticated
  using (public.es_de_entidad(entidad_id));
create policy escalones_escribir on public.escalones for all to authenticated
  using (public.es_administrador(entidad_id)) with check (public.es_administrador(entidad_id));

create policy cargos_ver on public.cargos for select to authenticated
  using (persona_id in (select public.mis_personas()) or public.puede_algo('ver', nodo_id));
create policy cargos_escribir on public.cargos for all to authenticated
  using (public.es_administrador(entidad_id)) with check (public.es_administrador(entidad_id));

create policy contratos_ver on public.contratos for select to authenticated
  using (persona_id in (select public.mis_personas()) or public.puede('ver', nodo_id, estamento_id));
create policy contratos_escribir on public.contratos for all to authenticated
  using (public.puede('configurar', nodo_id, estamento_id))
  with check (public.puede('configurar', nodo_id, estamento_id));

create policy ajustes_ver on public.ajustes for select to authenticated
  using (public.es_de_entidad(entidad_id));
create policy ajustes_escribir on public.ajustes for all to authenticated
  using (public.puede('configurar', nodo_id, null)) with check (public.puede('configurar', nodo_id, null));

create policy tipos_turno_ver on public.tipos_turno for select to authenticated
  using (public.es_de_entidad(entidad_id));
create policy tipos_turno_escribir on public.tipos_turno for all to authenticated
  using (public.puede('configurar', nodo_id, estamento_id))
  with check (public.puede('configurar', nodo_id, estamento_id));

create policy ciclos_ver on public.ciclos for select to authenticated
  using (public.es_de_entidad(entidad_id));
create policy ciclos_escribir on public.ciclos for all to authenticated
  using (public.puede('configurar', nodo_id, estamento_id))
  with check (public.puede('configurar', nodo_id, estamento_id));

create policy pasos_ver on public.pasos for select to authenticated
  using (public.es_de_entidad(entidad_id));
create policy pasos_escribir on public.pasos for all to authenticated
  using (exists (select 1 from public.ciclos c where c.id = ciclo_id and public.puede('configurar', c.nodo_id, c.estamento_id)))
  with check (exists (select 1 from public.ciclos c where c.id = ciclo_id and public.puede('configurar', c.nodo_id, c.estamento_id)));

create policy rotaciones_ver on public.rotaciones for select to authenticated
  using (persona_id in (select public.mis_personas()) or public.puede('ver', nodo_id, estamento_id));
create policy rotaciones_escribir on public.rotaciones for all to authenticated
  using (public.puede('gestionar', nodo_id, estamento_id))
  with check (public.puede('gestionar', nodo_id, estamento_id));

create policy fijos_ver on public.fijos for select to authenticated
  using (persona_id in (select public.mis_personas()) or public.puede('ver', nodo_id, estamento_id));
create policy fijos_escribir on public.fijos for all to authenticated
  using (public.puede('gestionar', nodo_id, estamento_id))
  with check (public.puede('gestionar', nodo_id, estamento_id));

-- La reducción de jornada y lo que pide cada persona para el mes: la propia persona y
-- quien la gestiona.
create policy reducciones_ver on public.reducciones for select to authenticated
  using (persona_id in (select public.mis_personas()) or public._puede_sobre_persona('gestionar', persona_id));
create policy reducciones_escribir on public.reducciones for all to authenticated
  using (persona_id in (select public.mis_personas()) or public._puede_sobre_persona('gestionar', persona_id))
  with check (persona_id in (select public.mis_personas()) or public._puede_sobre_persona('gestionar', persona_id));

create policy peticiones_ver on public.peticiones for select to authenticated
  using (persona_id in (select public.mis_personas()) or public.puede('gestionar', nodo_id, estamento_id));
create policy peticiones_escribir on public.peticiones for all to authenticated
  using (persona_id in (select public.mis_personas()) or public.puede('gestionar', nodo_id, estamento_id))
  with check (persona_id in (select public.mis_personas()) or public.puede('gestionar', nodo_id, estamento_id));

create policy coberturas_ver on public.coberturas for select to authenticated
  using (public.es_de_entidad(entidad_id));
create policy coberturas_escribir on public.coberturas for all to authenticated
  using (public.puede('cobertura', nodo_id, estamento_id))
  with check (public.puede('cobertura', nodo_id, estamento_id));

-- El formato de la planilla y los nombres que usa: solo quien gestiona el cuadrante (quien importa).
create policy formatos_planilla_ver on public.formatos_planilla for select to authenticated
  using (public.puede('gestionar', nodo_id, estamento_id));
create policy formatos_planilla_escribir on public.formatos_planilla for all to authenticated
  using (public.puede('gestionar', nodo_id, estamento_id))
  with check (public.puede('gestionar', nodo_id, estamento_id));
create policy nombres_planilla_ver on public.nombres_planilla for select to authenticated
  using (exists (select 1 from public.formatos_planilla f where f.id = formato_id and public.puede('gestionar', f.nodo_id, f.estamento_id)));
create policy nombres_planilla_escribir on public.nombres_planilla for all to authenticated
  using (exists (select 1 from public.formatos_planilla f where f.id = formato_id and public.puede('gestionar', f.nodo_id, f.estamento_id)))
  with check (exists (select 1 from public.formatos_planilla f where f.id = formato_id and public.puede('gestionar', f.nodo_id, f.estamento_id)));

-- Turnos: el equipo ve lo publicado de su unidad, con todos los estamentos;
-- los borradores solo quien gestiona. Escribir directamente, solo borradores.
create policy turnos_ver on public.turnos for select to authenticated
  using (
    (estado <> 'borrador'
      and (nodo_id in (select public.nodos_de_mi_equipo()) or persona_id in (select public.mis_personas())))
    or nodo_id in (select a.nodo_id from public.alcance('ver') a where a.estamento_id is null)
    or (nodo_id, estamento_id) in (select a.nodo_id, a.estamento_id from public.alcance('ver') a where a.estamento_id is not null));
create policy turnos_alta on public.turnos for insert to authenticated
  with check (estado = 'borrador' and public.puede('gestionar', nodo_id, estamento_id));
create policy turnos_editar on public.turnos for update to authenticated
  using (estado = 'borrador' and public.puede('gestionar', nodo_id, estamento_id))
  with check (estado = 'borrador' and public.puede('gestionar', nodo_id, estamento_id));
create policy turnos_baja on public.turnos for delete to authenticated
  using (estado = 'borrador' and public.puede('gestionar', nodo_id, estamento_id));

create policy solicitudes_ver on public.solicitudes for select to authenticated
  using (public._puedo_ver_solicitud(id));
create policy partes_ver on public.partes for select to authenticated
  using (public._puedo_ver_solicitud(solicitud_id));

create policy ofertas_ver on public.ofertas for select to authenticated
  using (
    public.puede('ver', nodo_id, estamento_id)
    or (alcance = 'abierta' and public.es_integrante(nodo_id))
    or public._es_destinatario(id));
create policy ofertas_alta on public.ofertas for insert to authenticated
  with check (creada_por in (select public.mis_personas()) and public.puede('gestionar', nodo_id, estamento_id));
create policy ofertas_editar on public.ofertas for update to authenticated
  using (public.puede('gestionar', nodo_id, estamento_id))
  with check (public.puede('gestionar', nodo_id, estamento_id));

create policy destinatarios_ver on public.destinatarios for select to authenticated
  using (persona_id in (select public.mis_personas()) or public._gestiona_oferta(oferta_id));
create policy destinatarios_escribir on public.destinatarios for all to authenticated
  using (public._gestiona_oferta(oferta_id)) with check (public._gestiona_oferta(oferta_id));

create policy intereses_ver on public.intereses for select to authenticated
  using (persona_id in (select public.mis_personas()) or public._gestiona_oferta(oferta_id));

create policy ausencias_ver on public.ausencias for select to authenticated
  using (persona_id in (select public.mis_personas()) or public._puede_sobre_persona('ver', persona_id));

create policy reglas_catalogo_ver on public.reglas_catalogo for select to authenticated
  using (true);

create policy reglas_ver on public.reglas for select to authenticated
  using (public.es_de_entidad(entidad_id));
create policy reglas_escribir on public.reglas for all to authenticated
  using (public.puede('configurar', nodo_id, estamento_id))
  with check (public.puede('configurar', nodo_id, estamento_id));

create policy incumplimientos_ver on public.incumplimientos for select to authenticated
  using (
    persona_id in (select public.mis_personas())
    or exists (select 1 from public.turnos t where t.id = turno_id and public.puede('ver', t.nodo_id, t.estamento_id)));
create policy incumplimientos_compensar on public.incumplimientos for update to authenticated
  using (exists (select 1 from public.turnos t where t.id = turno_id and public.puede('gestionar', t.nodo_id, t.estamento_id)))
  with check (exists (select 1 from public.turnos t where t.id = turno_id and public.puede('gestionar', t.nodo_id, t.estamento_id)));

create policy movimientos_ver on public.movimientos for select to authenticated
  using (
    persona_id in (select public.mis_personas())
    or nodo_id in (select a.nodo_id from public.alcance('ver') a where a.estamento_id is null)
    or (nodo_id, estamento_id) in (select a.nodo_id, a.estamento_id from public.alcance('ver') a where a.estamento_id is not null));
create policy movimientos_alta on public.movimientos for insert to authenticated
  with check (
    tipo in ('saldo_anterior', 'pago_extra', 'ajuste')
    and autor_id in (select public.mis_personas())
    and public.puede('gestionar', nodo_id, estamento_id));

create policy cierres_ver on public.cierres for select to authenticated
  using (public.puede('ver', nodo_id, estamento_id));
create policy cierres_alta on public.cierres for insert to authenticated
  with check (cerrado_por in (select public.mis_personas()) and public.puede('gestionar', nodo_id, estamento_id));
create policy cierres_reabrir on public.cierres for delete to authenticated
  using (public.puede('configurar', nodo_id, estamento_id));

-- Si el mes está validado lo ve el equipo de la unidad (el calendario dice tentativo o validado);
-- se valida con validar_mes y quitar la validación es cosa del jefe.
create policy validaciones_ver on public.validaciones for select to authenticated
  using (nodo_id in (select public.nodos_de_mi_equipo()) or public.puede('ver', nodo_id, estamento_id));
create policy validaciones_quitar on public.validaciones for delete to authenticated
  using (public.puede('validar', nodo_id, estamento_id));

create policy festivos_ver on public.festivos for select to authenticated
  using (public.es_de_entidad(entidad_id));
create policy festivos_escribir on public.festivos for all to authenticated
  using (case when nodo_id is null then public.es_administrador(entidad_id) else public._puede_calendario(nodo_id) end)
  with check (case when nodo_id is null then public.es_administrador(entidad_id) else public._puede_calendario(nodo_id) end);

create policy tarifas_ver on public.tarifas for select to authenticated
  using (public.es_integrante(nodo_id) or public.puede_algo('ver', nodo_id));
create policy tarifas_escribir on public.tarifas for all to authenticated
  using (exists (select 1 from public.tipos_turno tt where tt.id = tipo_turno_id and public.puede('configurar', nodo_id, tt.estamento_id)))
  with check (exists (select 1 from public.tipos_turno tt where tt.id = tipo_turno_id and public.puede('configurar', nodo_id, tt.estamento_id)));

create policy turnos_externos_propios on public.turnos_externos for all to authenticated
  using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));
create policy tipos_externos_propios on public.tipos_externos for all to authenticated
  using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

create policy calendarios_propios on public.calendarios for select to authenticated
  using (usuario_id = (select auth.uid()));
create policy calendarios_editar on public.calendarios for update to authenticated
  using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));
create policy calendarios_borrar on public.calendarios for delete to authenticated
  using (usuario_id = (select auth.uid()));

create policy avisos_propios on public.avisos for select to authenticated
  using (persona_id in (select public.mis_personas()));
create policy avisos_marcar on public.avisos for update to authenticated
  using (persona_id in (select public.mis_personas())) with check (persona_id in (select public.mis_personas()));

create policy suscripciones_propias on public.suscripciones_push for all to authenticated
  using (usuario_id = (select auth.uid())) with check (usuario_id = (select auth.uid()));

create policy cambios_ver on public.cambios for select to authenticated
  using (
    case when nodo_id is null then public.es_administrador(entidad_id)
         when estamento_id is null then public.puede_algo('ver', nodo_id)
         else public.puede('ver', nodo_id, estamento_id) end);


-- 15. Permisos ------------------------------------------------------------
-- Nadie sin sesión toca nada. Con sesión se lee lo que las reglas de acceso
-- dejan, y se escribe solo donde hace falta; el resto va por funciones.

revoke all on all tables in schema public from anon, authenticated;
grant select on all tables in schema public to authenticated;
-- quién administra Relevo no se lee desde la app: lo dice mis_perfiles
revoke select on public.administradores from authenticated;

grant insert, update, delete on
  public.nodos, public.estamentos, public.escalones, public.cargos, public.contratos, public.ajustes,
  public.tipos_turno, public.ciclos, public.pasos, public.rotaciones, public.fijos, public.coberturas,
  public.turnos, public.ofertas, public.destinatarios, public.reglas, public.festivos,
  public.tarifas, public.turnos_externos, public.tipos_externos, public.suscripciones_push, public.formatos_planilla,
  public.nombres_planilla, public.reducciones, public.peticiones
to authenticated;
grant update (nombre) on public.entidades to authenticated;
grant update (nombre, apellidos) on public.personas to authenticated;
grant insert, update (retirado_en) on public.consentimientos to authenticated;
grant insert on public.movimientos, public.cierres to authenticated;
grant delete on public.cierres, public.validaciones to authenticated;
grant update (compensado_en, compensado_por, nota) on public.incumplimientos to authenticated;
grant update (incluir_externos, revocado_en), delete on public.calendarios to authenticated;
grant update (visto_en) on public.avisos to authenticated;

revoke all on all functions in schema public from public, anon, authenticated;

-- lo que usan las reglas de acceso y las vistas
grant execute on function
  public.mis_personas(), public.mi_persona(uuid), public.es_de_entidad(uuid), public.es_administrador(uuid),
  public.puede(text, uuid, uuid), public.puede_algo(text, uuid), public.es_integrante(uuid),
  public._puede_sobre_persona(text, uuid), public._puedo_ver_solicitud(uuid), public._gestiona_oferta(uuid),
  public._es_destinatario(uuid), public.ajustes_de(uuid), public.objetivo_minutos(uuid, integer),
  public.domingo_de_pascua(integer), public._festivo_cae(date, boolean, smallint, date),
  public.nodos_de_mi_equipo(), public.alcance(text), public._puede_calendario(uuid)
to authenticated;

-- lo que llama la app
grant execute on function
  public.mis_perfiles(),
  public.invitar_persona(uuid, uuid, text, text, text, integer, text, date),
  public.vincular_cuenta(),
  public.anonimizar_persona(uuid),
  public.materializar_ciclos(uuid, uuid, date, date),
  public.materializar_fijos(uuid, uuid, date, date),
  public.generar_cuadrante(uuid, uuid, date, date),
  public.eliminar_propuesta(uuid, uuid, integer, integer),
  public.publicar_turnos(uuid, uuid, date, date, boolean, text),
  public.importar_turnos(uuid, uuid, jsonb, jsonb, jsonb),
  public.validar_mes(uuid, uuid, integer, integer),
  public.revisar_turnos(uuid[]),
  public.proponer_permuta(uuid, uuid, text),
  public.proponer_traspaso(uuid, uuid, text),
  public.proponer_fraccionamiento(uuid, jsonb, text),
  public.proponer_ajuste_horas(uuid, timestamptz, timestamptz, text),
  public.responder_solicitud(uuid, boolean, text),
  public.resolver_solicitud(uuid, boolean, text, boolean),
  public.cancelar_solicitud(uuid),
  public.simular_solicitud(uuid),
  public.fraccionar_turno(uuid, jsonb, boolean, text),
  public.modificar_turno(uuid, uuid, timestamptz, timestamptz, boolean, text),
  public.apuntarse(uuid),
  public.borrarse(uuid),
  public.asignar_oferta(uuid, uuid, boolean, text),
  public.pedir_ausencia(uuid, text, timestamptz, timestamptz, text),
  public.resolver_ausencia(uuid, boolean),
  public.registrar_ausencia(uuid, text, timestamptz, timestamptz, text),
  public.no_disponibles(uuid, timestamptz, timestamptz),
  public.turnos_por_cambiar(uuid, timestamptz, timestamptz),
  public.sugerir_reemplazos(uuid),
  public.crear_calendario(boolean),
  public.horas_por_clase(uuid, date, date, text[]),
  public.calendario_de(uuid),
  public.definir_cobertura(uuid, uuid, jsonb, date),
  public.cobertura(uuid, uuid, date, date),
  public.asignar_turno(uuid, uuid, uuid, date, uuid, boolean, text),
  public.justificar_exceso(uuid, text),
  public.reasignar_turno(uuid, uuid, boolean, text),
  public.permutar_turnos(uuid, uuid, boolean, text),
  public.liberar_turno(uuid, text),
  public.mover_turno(uuid, date, boolean, text),
  public.quitar_turno(uuid),
  public.avisos_agenda(timestamptz, timestamptz, boolean, uuid),
  public._minutos_pase(public.turnos),
  public.cuenta_mes(uuid, uuid, integer, integer),
  public.reparto_guardias(uuid, uuid, date, date),
  public.datos_sugerencia(uuid, uuid, integer, integer),
  public.aplicar_sugerencia(uuid, uuid, integer, integer, jsonb),
  public.definir_reduccion(uuid, numeric, date, date)
to authenticated;

-- lo que llama la ruta del calendario suscrito, sin sesión
grant execute on function public.calendario_ics(text) to anon, authenticated;

-- lo que corre en segundo plano (pg_cron corre como postgres) o desde el servidor
-- con la clave de servicio: los festivos del calendario público y los centros
-- nuevos no los crea nadie desde el navegador.
grant execute on function public.marcar_realizados(), public.caducar_solicitudes(), public.tareas_periodicas(),
  public.proponer_festivos(uuid, integer, jsonb, text),
  public.crear_entidad(text, text, text, text)
to service_role;

-- lo que llama Supabase Auth antes de crear una cuenta (hook «Before User Created»)
grant execute on function public.hook_antes_de_crear_usuario(jsonb) to supabase_auth_admin;

-- funciones nuevas que se creen más adelante: cerradas hasta que se abran a mano
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;


-- 16. Tiempo real ---------------------------------------------------------
-- Supabase Realtime respeta las reglas de acceso al entregar cada cambio.

alter publication supabase_realtime add table
  public.turnos, public.avisos, public.solicitudes, public.partes, public.ofertas, public.intereses;


-- 17. Catálogo de reglas --------------------------------------------------

insert into public.reglas_catalogo (clave, nombre, ayuda, formato) values
  ('descanso_entre_turnos', 'Descanso mínimo entre turnos',
   'Minutos libres que deben quedar entre el fin de un bloque de trabajo y el inicio del siguiente. Los turnos pegados cuentan como un solo bloque.',
   '{"minutos": "entero mayor que 0"}'),
  ('trabajo_continuo', 'Máximo de trabajo continuo',
   'Minutos máximos de un bloque de trabajo sin pausa: un turno solo o varios pegados.',
   '{"minutos": "entero mayor que 0"}'),
  ('acompanado', 'Necesita compañía en el turno',
   'La persona no hace ese tipo de turno sin nadie más. El día que lo tiene, el turno pide dos personas y la segunda ocupa el lugar del turno al que reemplaza (en Miramar, el D12 entre semana y el M6 el fin de semana).',
   '{"tipo_turno_id": "tipo de turno"}'),
  ('descanso_tras_turno', 'Descanso después de un tipo de turno',
   'Minutos libres que deben quedar después de un bloque de trabajo con ese tipo de turno (en un hospital público, 24 h tras la guardia de entre semana y 36 h tras la de fin de semana). Si es valorado, los días de jornada ordinaria que caen en ese descanso cuentan como trabajados.',
   '{"tipo_turno_id": "tipo de turno", "minutos": "entero mayor que 0", "valorado": "sí o no"}'),
  ('maximo_al_mes', 'Máximo de un tipo de turno al mes',
   'Cuántas veces al mes puede hacer cada persona ese tipo de turno (por ejemplo, tres módulos de tarde).',
   '{"tipo_turno_id": "tipo de turno", "veces": "entero mayor que 0"}');


-- 18. Tareas programadas ---------------------------------------------------
-- Cada 15 minutos, con Supabase Cron: db/migraciones/20261207010734_tareas_periodicas.sql
-- (en el Postgres local de pruebas no hay pg_cron; ahí se llama a mano).
-- create extension if not exists pg_cron with schema pg_catalog;
-- select cron.schedule('tareas-turnos', '*/15 * * * *', $$select public.tareas_periodicas()$$);
--
-- Los festivos del calendario público no tienen tarea ni ruta todavía: los de un
-- país, una región y un año salen de scripts/festivos.mts (modo json) y se
-- guardan con proponer_festivos desde SQL o con la clave de servicio.
