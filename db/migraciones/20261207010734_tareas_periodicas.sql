-- Tareas periódicas con Supabase Cron (pg_cron): cada 15 minutos caducan las solicitudes
-- vencidas y los turnos publicados que ya terminaron pasan a hechos (y apuntan sus horas).
-- La tarea corre como postgres; tareas_periodicas no se puede llamar desde la app.

create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

select cron.schedule('tareas-turnos', '*/15 * * * *', $$select public.tareas_periodicas()$$);
