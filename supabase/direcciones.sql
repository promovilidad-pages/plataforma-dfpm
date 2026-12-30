-- =============================================
-- PLATAFORMA DFPM — Direcciones DFPM / DGI
-- Aplicado en Supabase el 30/12/2026 (migración direcciones_dfpm_dgi).
--
-- Todos VEN todo. Para GRABAR:
--   admin     : en ambas direcciones
--   director  : edita y borra todo lo de su dirección
--   tecnico   : crea en su dirección y edita/borra solo lo que creó (reglas de siempre)
--   ejecutivo : no graba nada
--   sin dirección asignada (usuario nuevo): no graba nada hasta que el admin la asigne
--
-- La dirección vive en perfiles, ejes y repositorio. Hitos, actividades, reuniones, POI y
-- ayudas memoria usan la de su eje. actividades.direccion es solo texto informativo.
--
-- Los "Candado" son políticas RESTRICTIVE: se suman a las que ya existían, no las reemplazan.
-- Copia previa de las tablas: esquema respaldo_20261230.
-- =============================================
alter table public.perfiles add column direccion text check (direccion in ('DFPM','DGI'));
update public.perfiles set direccion='DFPM';
alter table public.ejes add column direccion text not null default 'DFPM' check (direccion in ('DFPM','DGI'));
alter table public.repositorio add column direccion text not null default 'DFPM' check (direccion in ('DFPM','DGI'));

create function public.puede_grabar_en(p_dir text) returns boolean language sql stable security definer set search_path=public as $$
  select coalesce((select coalesce(activo,true) and rol<>'ejecutivo' and (rol='admin' or direccion=p_dir) from perfiles where id=auth.uid()),false); $$;
create function public.es_director_de(p_dir text) returns boolean language sql stable security definer set search_path=public as $$
  select coalesce((select coalesce(activo,true) and rol='director' and direccion=p_dir from perfiles where id=auth.uid()),false); $$;

-- Si el eje no existe se permite (siguen valiendo las demás reglas): al renombrar o borrar un eje,
-- la app cambia primero el eje y después sus actividades.
create function public.puede_grabar_eje(p_eje text) returns boolean language sql stable security definer set search_path=public as $$
  select coalesce((select puede_grabar_en(e.direccion) from ejes e where e.nombre=p_eje), puede_grabar_en('DFPM') or puede_grabar_en('DGI')); $$;
create function public.es_director_de_eje(p_eje text) returns boolean language sql stable security definer set search_path=public as $$
  select coalesce((select es_director_de(e.direccion) from ejes e where e.nombre=p_eje), es_director_de('DFPM') or es_director_de('DGI')); $$;

do $m$
declare r record; g text; d text;
begin
  for r in select * from (values
    ('ejes','(direccion)','en','de'),('repositorio','(direccion)','en','de'),
    ('hitos','(eje_nombre)','eje','de_eje'),('actividades','(actividad_general)','eje','de_eje'),
    ('reuniones','(eje_nombre)','eje','de_eje'),('poi_programado','(eje_nombre)','eje','de_eje'),
    ('poi_evidencias','(eje_nombre)','eje','de_eje'),
    ('ayudas_memoria','((select e.nombre from public.ejes e where e.id=eje_id))','eje','de_eje')) v(t,arg,f,h)
  loop
    g := 'public.puede_grabar_'||r.f||r.arg; d := 'public.es_director_'||r.h||r.arg;
    execute format('create policy "Candado direccion insertar" on public.%I as restrictive for insert to public with check (%s)',r.t,g);
    execute format('create policy "Candado direccion editar" on public.%I as restrictive for update to public using (%s) with check (%s)',r.t,g,g);
    execute format('create policy "Candado direccion borrar" on public.%I as restrictive for delete to public using (%s)',r.t,g);
    execute format('create policy "Director edita su direccion" on public.%I for update to public using (%s) with check (%s)',r.t,d,d);
    execute format('create policy "Director borra en su direccion" on public.%I for delete to public using (%s)',r.t,d);
  end loop;
end $m$;
create policy "Director crea ayudas memoria" on public.ayudas_memoria for insert to public
  with check (public.es_director_de_eje((select e.nombre from public.ejes e where e.id=eje_id)));

-- "Mi espacio" (ciudades y convenios) es solo de DFPM y del admin
create or replace function public.puede_usar_mi_espacio() returns boolean language sql stable security definer set search_path=public as $$
  select coalesce((select activo and (rol='admin' or (rol in ('director','tecnico') and direccion='DFPM')) from public.perfiles where id=auth.uid()),false); $$;

create or replace function public.liberar_ciudades_de_inactivo() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.activo=false or new.rol not in ('admin','director','tecnico')
     or (new.rol<>'admin' and new.direccion is distinct from 'DFPM') then
    update public.ciudades set responsable_id=null, asignada_at=null where responsable_id=new.id;
  end if;
  return new;
end; $$;
drop trigger trg_liberar_ciudades on public.perfiles;
create trigger trg_liberar_ciudades after update of activo, rol, direccion on public.perfiles
  for each row execute function public.liberar_ciudades_de_inactivo();
