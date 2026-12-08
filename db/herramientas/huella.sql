with
tb as (select c.oid, c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
       where n.nspname = 'public' and c.relkind in ('r', 'p')),
fn as (select p.oid, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'public'),
x as (
  select 'tablas' k, tb.relname || ':' || string_agg(a.attname || ' ' || format_type(a.atttypid, a.atttypmod)
         || case when a.attnotnull then ' nn' else '' end || coalesce(' d=' || pg_get_expr(d.adbin, d.adrelid), ''), ',' order by a.attnum) v
  from tb join pg_attribute a on a.attrelid = tb.oid and a.attnum > 0 and not a.attisdropped
  left join pg_attrdef d on d.adrelid = tb.oid and d.adnum = a.attnum group by tb.relname
  union all select 'restricciones', tb.relname || '.' || co.conname || ':' || pg_get_constraintdef(co.oid)
  from tb join pg_constraint co on co.conrelid = tb.oid
  union all select 'indices', indexname || ':' || indexdef from pg_indexes where schemaname = 'public'
  union all select 'funciones', fn.proname || '(' || pg_get_function_identity_arguments(fn.oid) || ')' || pg_get_function_result(fn.oid)
         || ':' || md5(p.prosrc) || ':' || p.prosecdef || ':' || p.provolatile::text || ':' || coalesce(array_to_string(p.proconfig, ';'), '')
  from fn join pg_proc p on p.oid = fn.oid
  union all select 'politicas', tablename || '.' || policyname || ':' || cmd || ':' || roles::text || ':' || coalesce(qual, '') || ':' || coalesce(with_check, '')
  from pg_policies where schemaname = 'public'
  union all select 'disparadores', tb.relname || '.' || t.tgname || ':' || pg_get_triggerdef(t.oid)
  from tb join pg_trigger t on t.tgrelid = tb.oid and not t.tgisinternal
  union all select 'vistas', c.relname || ':' || pg_get_viewdef(c.oid) from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('v', 'm')
  union all select 'comentarios', d.classoid::regclass::text || '.' || coalesce(tb.relname, fn.proname, '?') || '.' || d.objsubid || ':' || md5(d.description)
  from pg_description d left join tb on d.classoid = 'pg_class'::regclass and d.objoid = tb.oid
  left join fn on d.classoid = 'pg_proc'::regclass and d.objoid = fn.oid where tb.oid is not null or fn.oid is not null
  union all select 'permisos_tablas', c.relname || ':' || r.rolname || ':' || p.pr
  from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public' and c.relkind in ('r', 'p', 'v')
  cross join (values ('anon'), ('authenticated'), ('service_role')) r(rolname)
  cross join (values ('select'), ('insert'), ('update'), ('delete')) p(pr)
  where has_table_privilege(r.rolname, c.oid, p.pr)
  union all select 'permisos_columnas', c.relname || '.' || a.attname || ':' || a.attacl::text
  from pg_class c join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
  join pg_attribute a on a.attrelid = c.oid and a.attacl is not null
  union all select 'permisos_funciones', fn.proname || '(' || pg_get_function_identity_arguments(fn.oid) || '):' || r.rolname
  from fn cross join (values ('anon'), ('authenticated'), ('service_role')) r(rolname)
  where has_function_privilege(r.rolname, fn.oid, 'execute')
  union all select 'tiempo_real', tablename from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public'
  union all select 'rls', relname || ':' || relrowsecurity || ':' || relforcerowsecurity from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r', 'p')
)
select k, count(*) n, md5(string_agg(v, '|' order by v)) huella from x group by k order by k;
