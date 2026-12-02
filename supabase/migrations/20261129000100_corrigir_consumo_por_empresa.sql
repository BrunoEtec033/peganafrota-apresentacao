begin;

create or replace view public.v_vehicle_energy_consumption
with (security_invoker = true) as

with leituras as (
    select
        f.company_id,
        f.vehicle_id,
        f.unit,
        f.liters,
        f.total_amount,
        f.full_tank,
        f.fueled_at,
        f.created_at,
        f.id,
        public.fueling_effective_km(f.id) km
    from public.fuelings f
    where f.voided_at is null
      and f.company_id = private.current_user_company_id()
), marcadas as (
    select
        l.*,
        count(*) filter(where full_tank) over anterior as ciclo,
        max(case when full_tank then km end) over anterior as abertura,
        max(case when full_tank then fueled_at end) over anterior as inicio
    from leituras l
    window anterior as (
        partition by vehicle_id, unit
        order by fueled_at, created_at, id
        rows between unbounded preceding and 1 preceding
    )
), ciclos as (
    select
        company_id,
        vehicle_id,
        unit,
        ciclo,
        max(abertura) abertura,
        max(km) filter(where full_tank) fechamento,
        max(inicio) inicio,
        max(fueled_at) fim,
        sum(liters) quantidade,
        sum(total_amount) custo
    from marcadas
    group by company_id, vehicle_id, unit, ciclo
    having bool_or(full_tank)
       and max(abertura) is not null
)
select
    c.company_id,
    c.vehicle_id,
    c.unit,
    sum(c.fechamento-c.abertura)::numeric(12,1) total_distance_km,
    sum(c.quantidade)::numeric(14,3) total_quantity,
    sum(c.custo)::numeric(14,2) total_fuel_cost,
    round(sum(c.fechamento-c.abertura)/nullif(sum(c.quantidade),0),2) km_per_unit,
    round(sum(c.custo)/nullif(sum(c.fechamento-c.abertura),0),4) cost_per_km,
    count(*) measured_segments
from ciclos c
where c.fechamento > c.abertura
  and not exists (
      select 1
      from leituras l
      where l.vehicle_id = c.vehicle_id
        and l.unit <> c.unit
        and l.fueled_at between c.inicio and c.fim
  )
group by c.company_id, c.vehicle_id, c.unit;

commit;