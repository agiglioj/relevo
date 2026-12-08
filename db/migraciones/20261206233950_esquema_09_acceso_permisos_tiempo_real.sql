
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
    select t.id, t.persona_id, t.tipo_turno_id, t.entidad_id, t.inicio, t.fin,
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

grant insert, update, delete on
  public.nodos, public.estamentos, public.cargos, public.contratos, public.ajustes,
  public.tipos_turno, public.ciclos, public.pasos, public.rotaciones, public.coberturas,
  public.turnos, public.ofertas, public.destinatarios, public.reglas, public.festivos,
  public.tarifas, public.turnos_externos, public.suscripciones_push, public.formatos_planilla, public.nombres_planilla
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
  public.roles_para(text), public.puede(text, uuid, uuid), public.puede_algo(text, uuid), public.es_integrante(uuid),
  public._puede_sobre_persona(text, uuid), public._puedo_ver_solicitud(uuid), public._gestiona_oferta(uuid),
  public._es_destinatario(uuid), public.ajustes_de(uuid), public.objetivo_minutos(uuid, integer),
  public.nodos_de_mi_equipo(), public.alcance(text), public._puede_calendario(uuid)
to authenticated;

-- lo que llama la app
grant execute on function
  public.crear_entidad(text, text, text, text, text, text),
  public.invitar_persona(uuid, uuid, text, text, text, integer, text, date),
  public.vincular_cuenta(),
  public.anonimizar_persona(uuid),
  public.materializar_ciclos(uuid, uuid, date, date),
  public.publicar_turnos(uuid, uuid, date, date, boolean, text),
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
  public.anular_turno(uuid),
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
  public.justificar_exceso(uuid, text)
to authenticated;

-- lo que corre en segundo plano (pg_cron corre como postgres) o desde el servidor
-- de la app con la clave de servicio: los festivos del calendario público no los
-- escribe nadie desde el navegador.
grant execute on function public.marcar_realizados(), public.caducar_solicitudes(), public.tareas_periodicas(),
  public.proponer_festivos(uuid, integer, jsonb, text)
to service_role;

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
   '{"minutos": "entero mayor que 0"}');


-- 18. Tareas programadas (se activan en el paso de backend) ----------------
-- create extension if not exists pg_cron with schema pg_catalog;
-- select cron.schedule('tareas-turnos', '*/15 * * * *', $$select public.tareas_periodicas()$$);
--
-- Festivos del año siguiente, cada 1 de octubre: pg_net llama a la ruta del
-- servidor que los calcula con date-holidays y los entrega a proponer_festivos.
-- El secreto va en Supabase Vault, nunca escrito aquí.
-- create extension if not exists pg_net with schema extensions;
-- select cron.schedule('festivos-del-anio', '17 6 1 10 *', $$
--   select net.http_post(
--     url := (select decrypted_secret from vault.decrypted_secrets where name = 'url_festivos'),
--     headers := jsonb_build_object('Authorization', 'Bearer ' ||
--       (select decrypted_secret from vault.decrypted_secrets where name = 'secreto_festivos')),
--     body := jsonb_build_object('anio', extract(year from now())::integer + 1))
-- $$);
