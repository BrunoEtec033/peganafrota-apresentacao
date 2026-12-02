-- Consulta operacional. Não inventa passagens físicas nem altera históricos antigos.
begin;

create index trips_yard_history_idx on public.trips(company_id,vehicle_id,actual_departure_at desc)
where actual_departure_at is not null;

create function public.trip_yard_snapshot(p_vehicle_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare empresa uuid := private.current_user_company_id(); fuso text; hoje date; resultado jsonb;
begin
  perform private.assert_permission('movements.read');
  perform private.assert_company_access(empresa);
  if p_vehicle_id is not null and not exists(
    select 1 from public.vehicles where id = p_vehicle_id and company_id = empresa
  ) then raise exception 'VEHICLE_NOT_FOUND' using hint = 'NOT_FOUND'; end if;
  select timezone into fuso from public.companies where id = empresa;
  fuso := coalesce(fuso,'America/Sao_Paulo'); hoje := (now() at time zone fuso)::date;
  with frota as (
    select v.id,v.plate,v.brand,v.model,v.status,
      case when t.status = 'in_progress' then 'outside'
        when t.actual_return_at is not null then 'inside' else 'unknown' end as presence,
      t.id as "tripId",t.origin_label as "originLabel",t.destination_label as "destinationLabel",
      t.actual_departure_at as "departureAt",t.actual_return_at as "returnAt",
      coalesce(t.actual_return_at,t.actual_departure_at) as "occurredAt"
    from public.vehicles v
    left join lateral (
      select tr.* from public.trips tr
      where tr.company_id = empresa and tr.vehicle_id = v.id and tr.actual_departure_at is not null
      order by (tr.status = 'in_progress') desc,tr.actual_departure_at desc,tr.created_at desc,tr.id desc limit 1
    ) t on true
    where v.company_id = empresa and v.archived_at is null
      and (p_vehicle_id is null or v.id = p_vehicle_id)
  ), passagens as (
    select t.id::text || ':exit' as id,t.id as trip_id,t.vehicle_id,
      (select plate from public.vehicles where id = t.vehicle_id) as plate,t.actual_departure_at as occurred_at,
      'exit' as movement_type,t.origin_label,t.destination_label,t.status as trip_status
    from public.trips t where t.company_id = empresa and t.actual_departure_at is not null
      and (p_vehicle_id is null or t.vehicle_id = p_vehicle_id)
    union all
    select t.id::text || ':entry',t.id,t.vehicle_id,
      (select plate from public.vehicles where id = t.vehicle_id),t.actual_return_at,
      'entry',t.origin_label,t.destination_label,t.status
    from public.trips t where t.company_id = empresa and t.actual_departure_at is not null and t.actual_return_at is not null
      and (p_vehicle_id is null or t.vehicle_id = p_vehicle_id)
  ), recentes as (
    select * from passagens order by occurred_at desc,(movement_type = 'entry') desc,id limit 60
  )
  select jsonb_build_object(
    'source','trips','timezone',fuso,'localDate',hoje,'calculatedAt',now(),
    'hasTrips',exists(select 1 from public.trips where company_id = empresa),
    'inside',(select count(*) from frota where presence = 'inside'),
    'outside',(select count(*) from frota where presence = 'outside'),
    'neverMoved',(select count(*) from frota where presence = 'unknown'),
    'entriesToday',(select count(*) from passagens where movement_type = 'entry' and (occurred_at at time zone fuso)::date = hoje),
    'exitsToday',(select count(*) from passagens where movement_type = 'exit' and (occurred_at at time zone fuso)::date = hoje),
    'movementsLast30Days',(select count(*) from passagens where (occurred_at at time zone fuso)::date between hoje-29 and hoje),
    'vehicles',coalesce((select jsonb_agg(to_jsonb(f) order by f.plate) from frota f),'[]'::jsonb),
    'movements',coalesce((select jsonb_agg(to_jsonb(r) order by r.occurred_at desc,(r.movement_type = 'entry') desc,r.id) from recentes r),'[]'::jsonb)
  ) into resultado;
  return resultado;
end $$;

revoke all on function public.trip_yard_snapshot(uuid) from public,anon,service_role;
grant execute on function public.trip_yard_snapshot(uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
