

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
  tipo text not null check (tipo in ('vacaciones', 'permiso', 'curso_congreso', 'otro', 'no_disponible')),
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
comment on column public.ausencias.tipo is
  'Una baja o licencia médica se registra como no_disponible, sin detalle. Nunca se guarda el motivo clínico.';
comment on column public.ausencias.detalle is
  'Qué es, en palabras de quien la pide (por ejemplo, el nombre del congreso). Obligatorio en otro y prohibido en no_disponible, para que una baja no deje rastro clínico. Lo ven la persona y quien la gestiona; el equipo solo ve que no está disponible.';
create index ausencias_persona_idx on public.ausencias (persona_id, inicio);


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
  unique nulls not distinct (entidad_id, nodo_id, fecha),
  check (not cada_anio or origen = 'manual'),
  foreign key (nodo_id, entidad_id) references public.nodos (id, entidad_id) on delete no action,
  foreign key (revisado_por, entidad_id) references public.personas (id, entidad_id) on delete no action
);
comment on column public.festivos.nodo_id is 'Vacío: festivo de toda la entidad. Con nodo: vale para ese nodo y lo que cuelga de él.';
comment on column public.festivos.cada_anio is
  'Se repite el mismo día todos los años desde su fecha, sin volver a añadirlo: en Miramar, el 24 y el 31 de diciembre, o un festivo local de fecha fija como San Sebastián en Palma. Solo los que añade una persona; los del calendario público llegan año a año.';
comment on column public.festivos.origen is
  'calendario_publico: lo trajo el sistema para el país y la región del nodo (proponer_festivos). manual: lo añadió una persona, por ejemplo un festivo local.';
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
  check (fin > inicio),
  check ((importe is null) = (moneda is null))
);
comment on table public.turnos_externos is
  'Agenda personal: turnos de otros trabajos. Solo los ve su dueño; ningún centro tiene acceso.';
comment on column public.turnos_externos.importe is 'Lo que se cobra por ese turno, en la unidad menor de la moneda.';
create index turnos_externos_usuario_idx on public.turnos_externos (usuario_id, inicio);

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
