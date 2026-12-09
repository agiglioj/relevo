-- Unidad ficticia para probar la app en local: la misma configuración que la UCI del piloto
-- (tipos de turno, cobertura con la guardia doble, formato de la planilla y festivos), con
-- personas inventadas. Ningún nombre es de una persona real.

do $$
declare
  v_entidad uuid; v_centro uuid; v_uci uuid; v_medicina uuid; v_persona uuid; v_jefe uuid; r record;
begin
  insert into public.entidades (nombre) values ('Hospital de Prueba') returning id into v_entidad;
  insert into public.nodos (entidad_id, nombre, tipo, zona_horaria, pais, region)
  values (v_entidad, 'Hospital de Prueba Ponent', 'centro', 'Europe/Madrid', 'ES', 'IB') returning id into v_centro;
  insert into public.nodos (entidad_id, padre_id, nombre, tipo) values (v_entidad, v_centro, 'UCI', 'unidad') returning id into v_uci;
  insert into public.estamentos (entidad_id, nombre) values (v_entidad, 'Medicina') returning id into v_medicina;
  -- La escalera del piloto: jefe de servicio y residentes, que son quienes hacen las guardias.
  insert into public.escalones (entidad_id, nombre, altura, capacidades)
  values (v_entidad, 'Jefe de servicio', 20, '{ver,gestionar,configurar,validar,cobertura}') returning id into v_jefe;
  insert into public.escalones (entidad_id, nombre, altura, base, reporta_a) values (v_entidad, 'Residente', 0, true, v_jefe);
  -- Vidal administra Relevo, por encima de los centros, y además hace guardias.
  insert into public.administradores (correo) values ('vidal@demo.test');
  for r in select * from (values
      ('Marta','Serra','serra@demo.test'), ('Ana','Vidal','vidal@demo.test'), ('Pere','Coll','coll@demo.test'),
      ('Laura','Roig','roig@demo.test'), ('Joan','Mas','mas@demo.test'), ('Carme','Ferrer','ferrer@demo.test'),
      ('Toni','Bauzà','bauza@demo.test'), ('Aina','Oliver','oliver@demo.test'), ('Biel','Llull','llull@demo.test'),
      ('Neus','Pons','pons@demo.test'), ('Xisco','Sastre','sastre@demo.test')
    ) as t (nombre, apellidos, correo)
  loop
    insert into public.personas (entidad_id, nombre, apellidos) values (v_entidad, r.nombre, r.apellidos) returning id into v_persona;
    insert into public.correos (entidad_id, persona_id, correo) values (v_entidad, v_persona, r.correo);
    insert into public.contratos (entidad_id, persona_id, nodo_id, estamento_id, vigente_desde)
    values (v_entidad, v_persona, v_uci, v_medicina, date '2026-12-01');
    if r.correo = 'serra@demo.test' then
      insert into public.cargos (entidad_id, persona_id, nodo_id, escalon_id) values (v_entidad, v_persona, v_uci, v_jefe);
    end if;
  end loop;
end
$$;
