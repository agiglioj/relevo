-- Festivos que se abren: cualquier festivo, también los del calendario público,
-- dice su ámbito (nacional, regional, local o del centro) y si se repite cada año
-- en su fecha.
--
-- 1. Uno del calendario público cambia de ámbito sin dejar de ser del calendario;
--    su nombre y su día siguen sin cambiarse.
-- 2. Si se dice que se repite cada año en su fecha, pasa a manual (fuente sigue
--    diciendo de dónde vino) y, si estaba sin revisar, queda revisado. Uno manual
--    no vuelve a ser del calendario.
-- 3. proponer_festivos no propone un día que ya cubre uno que se repite cada año
--    en ese lugar.

comment on column public.festivos.cada_anio is
  'Se repite el mismo día todos los años desde su fecha, sin volver a añadirlo: en Miramar, el 24 y el 31 de diciembre, o un festivo local de fecha fija como San Sebastián en Palma. Solo los manuales: si se dice de uno del calendario público, pasa a manual y el calendario deja de proponer ese día.';
comment on column public.festivos.origen is
  'calendario_publico: lo trajo el sistema para el país y la región del nodo (proponer_festivos). manual: lo añadió una persona, por ejemplo un festivo local, o era del calendario y alguien dijo que se repite cada año (fuente sigue diciendo de dónde vino).';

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

-- Festivos del calendario público para el nodo que dice su país y un año. Los
-- trae una función del servidor con date-holidays, una vez al año y cuando se
-- pone o cambia el país de un nodo. Entran como propuestos y ya cuentan; a quien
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
        and to_char(x.fecha, 'MMDD') = to_char((f ->> 'fecha')::date, 'MMDD'))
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
