# La base de Relevo

Todo lo de la base vive aquí y en ningún otro sitio:

- `esquema.sql`: la base completa, como quedaría si se creara hoy desde cero.
- `migraciones/`: los cambios que se aplicaron en Supabase, en orden. Cada archivo lleva delante la versión con que quedó registrado allí (`supabase_migrations.schema_migrations`).
- `pruebas/`: la suite (`pruebas.sql`), la simulación mínima de Supabase para correrla en un Postgres local y las pruebas de concurrencia y volumen.
- `herramientas/`: la huella de la base (`huella.sql`), la comprobación de la historia (`comprobar.sh`) y el generador de migraciones (`migracion.py`).

Las dos comprobaciones corren solas en GitHub en cada push (`.github/workflows/pruebas.yml`).

## Correr las pruebas

```bash
npm run db:pruebas      # recrea la base «turnos», carga el esquema y corre la suite
npm run db:comprobar    # las migraciones, en orden, dejan lo mismo que esquema.sql
```

Usan las variables de `psql` (`PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD`); sin ellas van al socket de `/tmp` como `postgres`. La tarea programada (`pg_cron`) solo existe en Supabase: donde no está, `comprobar.sh` salta esa migración, que no toca el esquema `public`.

## Cambiar la base

1. Se cambia `esquema.sql` y, si hace falta, `pruebas/pruebas.sql`. `npm run db:pruebas` en verde.
2. Se arma la migración con lo que cambió:

   ```bash
   git show HEAD:db/esquema.sql > /tmp/antes.sql
   python3 db/herramientas/migracion.py /tmp/antes.sql cabecera.sql db/migraciones/AAAAMMDDHHMMSS_nombre.sql extra.sql
   ```

   La cabecera explica el cambio en palabras. El extra lleva lo que no es una función: `alter table`, `drop function` y los permisos (`grant`/`revoke`), que el generador no copia.
3. `npm run db:comprobar` en verde: la historia nueva deja lo mismo que el esquema.
4. Se aplica en Supabase con el mismo nombre, el archivo se renombra con la versión que le dio Supabase y se comprueba que la huella de producción (`herramientas/huella.sql`) coincide con la local.
5. Se regeneran los tipos (`src/lib/supabase/tipos.ts`) desde Supabase y `npm run tipos` en verde.
6. Commit con el esquema, la migración, las pruebas y los tipos juntos.

Nada de datos del piloto aquí: este repositorio es público. Las pruebas usan personas inventadas.
