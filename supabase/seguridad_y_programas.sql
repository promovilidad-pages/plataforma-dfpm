-- =============================================
-- PLATAFORMA DFPM — Seguridad, rol coordinador y programas
-- Aplicado en Supabase el 30/12/2026 (migración seguridad_coordinador_y_programas). Va después de direcciones.sql.
--
-- cuenta_activa        : una cuenta desactivada ya no lee nada (solo su propio perfil, para que la app la saque)
-- cuidar_autor         : nadie crea a nombre de otro ni se apropia de registros ajenos
-- firmar_log           : el historial siempre queda a nombre de quien hizo el cambio
-- propagar_nombre_*    : al renombrar un eje o hito, la base actualiza todo lo que depende de él
-- coordinador          : edita todo lo de su dirección; borra solo lo que creó
-- ejes.programa/ciudad : PMUS, PRR, PIMAS u OTRAS (solo DFPM) y la ciudad del eje
-- =============================================
set local lock_timeout='5s';
create function public.cuenta_activa() returns boolean language sql stable security definer set search_path=public as $$
  select coalesce((select coalesce(activo,true) from perfiles where id=auth.uid()),false); $$;
create or replace function public.get_my_rol() returns text language sql stable security definer set search_path=public as $$
  select rol from public.perfiles where id=auth.uid() and coalesce(activo,true); $$;
do $m$ declare t text; begin
  foreach t in array array['actividades','actividades_log','agenda','ayudas_memoria','ayudas_memoria_ciudad','ciudades','ejes','hitos','notas','poi_evidencias','poi_programado','repositorio','reuniones'] loop
    execute format('create policy "Candado cuenta activa" on public.%I as restrictive for select to public using ((select public.cuenta_activa()))',t);
  end loop; end $m$;
create policy "Candado cuenta activa" on public.perfiles as restrictive for select to public using (id=(select auth.uid()) or (select public.cuenta_activa()));

create function public.cuidar_autor() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null then return new; end if;
  if tg_op='INSERT' then new.creado_por := auth.uid();
  elsif old.creado_por is not null and new.creado_por is distinct from old.creado_por and coalesce(get_my_rol(),'')<>'admin' then
    raise exception 'No se puede cambiar el autor de un registro.';
  end if;
  return new;
end; $$;
do $m$ declare t text; begin
  foreach t in array array['actividades','ejes','hitos','reuniones','poi_evidencias'] loop
    execute format('create trigger trg_cuidar_autor before insert or update of creado_por on public.%I for each row execute function public.cuidar_autor()',t);
  end loop; end $m$;
create trigger trg_cuidar_autor before update of creado_por on public.poi_programado for each row execute function public.cuidar_autor();

create function public.firmar_log() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is not null then
    new.usuario_id := auth.uid();
    new.usuario_nombre := coalesce((select nombre from perfiles where id=auth.uid()), new.usuario_nombre);
  end if;
  return new;
end; $$;
create trigger trg_firmar_log before insert on public.actividades_log for each row execute function public.firmar_log();

create or replace function public.handle_new_user() returns trigger language plpgsql security definer set search_path=public as $$
begin
  insert into public.perfiles (id,nombre,email,rol)
  values (new.id, coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email,'@',1)), new.email, 'tecnico');
  return new;
end; $$;

create function public.propagar_nombre_eje() returns trigger language plpgsql security definer set search_path=public as $$
begin
  update actividades set actividad_general=new.nombre where actividad_general=old.nombre;
  update poi_programado set eje_nombre=new.nombre where eje_nombre=old.nombre;
  update reuniones set eje_nombre=new.nombre where eje_nombre=old.nombre;
  update poi_evidencias set eje_nombre=new.nombre where eje_nombre=old.nombre;
  return null;
end; $$;
create trigger trg_propagar_nombre after update of nombre on public.ejes for each row when (old.nombre is distinct from new.nombre) execute function public.propagar_nombre_eje();
create function public.propagar_nombre_hito() returns trigger language plpgsql security definer set search_path=public as $$
begin
  update actividades set hito=new.nombre where actividad_general=new.eje_nombre and hito=old.nombre;
  update poi_evidencias set hito_nombre=new.nombre where eje_nombre=new.eje_nombre and hito_nombre=old.nombre;
  return null;
end; $$;
create trigger trg_propagar_nombre after update of nombre on public.hitos for each row when (old.nombre is distinct from new.nombre) execute function public.propagar_nombre_hito();

create function public.edita_todo_en(p_dir text) returns boolean language sql stable security definer set search_path=public as $$
  select coalesce((select coalesce(activo,true) and rol in ('director','coordinador') and direccion=p_dir from perfiles where id=auth.uid()),false); $$;
create function public.edita_todo_en_eje(p_eje text) returns boolean language sql stable security definer set search_path=public as $$
  select coalesce((select edita_todo_en(e.direccion) from ejes e where e.nombre=p_eje), edita_todo_en('DFPM') or edita_todo_en('DGI')); $$;
do $m$ declare r record; begin
  for r in select * from (values ('ejes','(direccion)'),('repositorio','(direccion)'),('hitos','_eje(eje_nombre)'),('actividades','_eje(actividad_general)'),('reuniones','_eje(eje_nombre)'),('poi_programado','_eje(eje_nombre)'),('poi_evidencias','_eje(eje_nombre)'),('ayudas_memoria','_eje((select e.nombre from public.ejes e where e.id=eje_id))')) v(t,a) loop
    execute format('alter policy "Director edita su direccion" on public.%I using (public.edita_todo_en%s) with check (public.edita_todo_en%s)',r.t,r.a,r.a);
    execute format('alter policy "Director edita su direccion" on public.%I rename to "Director y coordinador editan su direccion"',r.t);
  end loop; end $m$;
alter policy "Director crea ayudas memoria" on public.ayudas_memoria with check (public.edita_todo_en_eje((select e.nombre from public.ejes e where e.id=eje_id)));

create or replace function public.puede_usar_mi_espacio() returns boolean language sql stable security definer set search_path=public as $$
  select coalesce((select activo and (rol='admin' or (rol in ('director','coordinador','tecnico') and direccion='DFPM')) from public.perfiles where id=auth.uid()),false); $$;
create or replace function public.liberar_ciudades_de_inactivo() returns trigger language plpgsql security definer set search_path=public as $$
begin
  if new.activo=false or new.rol not in ('admin','director','coordinador','tecnico')
     or (new.rol<>'admin' and new.direccion is distinct from 'DFPM') then
    update public.ciudades set responsable_id=null, asignada_at=null where responsable_id=new.id;
  end if;
  return new;
end; $$;
create or replace function public.asignar_ciudad(p_ciudad_id bigint, p_usuario uuid) returns void language plpgsql security definer set search_path=public as $$
begin
  if coalesce(public.get_my_rol(),'')<>'admin' then raise exception 'Solo el admin puede reasignar ciudades.'; end if;
  if p_usuario is not null and not exists (select 1 from public.perfiles where id=p_usuario and activo
       and (rol='admin' or (rol in ('director','coordinador','tecnico') and direccion='DFPM'))) then
    raise exception 'Ese usuario no está activo o no puede tener ciudades.';
  end if;
  update public.ciudades set responsable_id=p_usuario, asignada_at=case when p_usuario is null then null else now() end where id=p_ciudad_id;
end; $$;

alter table public.ejes add column programa text not null default 'OTRAS' check (programa in ('PMUS','PRR','PIMAS','OTRAS'));
alter table public.ejes add column ciudad text;
update public.ejes set programa='PMUS' where nombre like 'PMUS - %';
update public.ejes e set ciudad=x.c from (select actividad_general n, min(ciudad) c from public.actividades where ciudad<>'' group by 1 having count(distinct ciudad)=1) x where x.n=e.nombre;
