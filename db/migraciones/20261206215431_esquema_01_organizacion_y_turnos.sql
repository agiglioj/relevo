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

create table public.cargos (
  id uuid primary key default gen_random_uuid(),
  entidad_id uuid not null references public.entidades (id) on delete cascade,
  persona_id uuid not null,
  nodo_id uuid not null,
  estamento_id uuid,
  rol text not null check (rol in ('administrador', 'director', 'jefe_estamento', 'jefe_servicio', 'coordinador')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique nulls not distinct (persona_id, nodo_id, estamento_id, rol),
  check (rol <> 'jefe_estamento' or estamento_id is not null),
  foreign key (persona_id, entidad_id) references public.personas (id, entidad_id) on delete no action,
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action
);
comment on table public.cargos is
  'Roles con alcance: el nodo y todo lo que cuelga de él; el estamento, o todos si va vacío. Ser funcionario no es un cargo: lo da el contrato.';
create index cargos_persona_idx on public.cargos (persona_id);
create index cargos_nodo_idx on public.cargos (nodo_id);
create index cargos_estamento_idx on public.cargos (estamento_id);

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
  unique (id, entidad_id),
  unique nulls not distinct (nodo_id, estamento_id, sigla),
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action
);
comment on column public.tipos_turno.minutos is
  'Duración nominal en hora de reloj local: una guardia de 24 h termina a la misma hora del día siguiente aunque ese día dure 23 o 25 h.';
comment on column public.tipos_turno.cuenta_en_jornada is
  'Falso para lo que se lleva aparte de la jornada (por ejemplo, guardias que se pagan siempre).';
comment on column public.tipos_turno.color is
  'Clave de la paleta de tipos de turno (replica/tokens.json), no un hexadecimal: la app pinta la etiqueta con los colores de esa clave en modo claro u oscuro, que pasan el contraste AA.';
create index tipos_turno_estamento_idx on public.tipos_turno (estamento_id);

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
  unique (id, entidad_id),
  unique nulls not distinct (nodo_id, estamento_id, nombre),
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action
);
comment on table public.ciclos is
  'Patrones que se repiten: cuarto turno (D-N-L-L), tercer turno, 24 h cada 6 días...';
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
  unique nulls not distinct (nodo_id, estamento_id, tipo_turno_id, clase, vigente_desde),
  check (vigente_hasta is null or vigente_desde is null or vigente_hasta >= vigente_desde),
  check (reemplaza_tipo_id is null or reemplaza_tipo_id <> tipo_turno_id),
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (estamento_id, entidad_id) references public.estamentos (id, entidad_id) on delete no action,
  foreign key (tipo_turno_id, entidad_id) references public.tipos_turno (id, entidad_id) on delete no action,
  foreign key (reemplaza_tipo_id, entidad_id) references public.tipos_turno (id, entidad_id) on delete no action,
  constraint coberturas_sin_solape exclude using gist (
    nodo_id with =, estamento_id with =, tipo_turno_id with =, (coalesce(clase, '*')) with =,
    daterange(vigente_desde, vigente_hasta, '[]') with &&)
);
comment on table public.coberturas is
  'Cuántas personas lleva cada tipo de turno de una unidad y estamento según la clase de día (laborable, fin de semana o festivo; vacía: cualquiera). Sin tope, el tope es lo requerido. La definen el director o los jefes (definir_cobertura). Un festivo sin fila propia usa la del fin de semana. La usan el cuadrante, el aviso de personas de más y el generador.';
comment on column public.coberturas.reemplaza_tipo_id is
  'Las personas que este turno lleve por encima de lo requerido ocupan el lugar de las de ese otro tipo, hasta lo que ese requiera: ese día no hace falta y no cuentan como de más. En Miramar, la guardia de 24 h que va con dos cubre entre semana el turno de 12 h y el fin de semana el de 6 h.';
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
    check (origen in ('manual', 'ciclo', 'generador', 'permuta', 'traspaso', 'fraccionamiento', 'oferta', 'ajuste')),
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
