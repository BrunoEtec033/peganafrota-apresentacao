-- Linha virtual no dispositivo, OCR no servidor e passagens separadas das viagens.
begin;
alter table public.cameras drop constraint camera_automatic_safe;
alter table public.cameras add constraint camera_automatic_safe check(
  not automatic_enabled or (min_confidence >= 0.80 and
    (direction <> 'both' or coalesce((settings->'line'->>'enabled')::boolean,false))));
alter table public.camera_captures add column capture_kind text not null default 'legacy'
  check(capture_kind in ('legacy','crossing','preview'));
alter table public.camera_captures add column crossing text not null default 'unknown'
  check(crossing in ('unknown','left_to_right','right_to_left'));
alter table public.camera_captures add column line_revision integer not null default 0;
alter table public.camera_captures add column detected_direction public.movement_type;
alter table public.camera_captures add column line_config jsonb;
alter table public.camera_captures add column confidence_known boolean not null default false;
alter table public.camera_captures add column recognition_ambiguous boolean not null default false;

create table public.camera_vehicle_passages(
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies(id) on delete cascade,
  camera_id uuid not null references public.cameras(id) on delete cascade,
  passage_id uuid not null,
  capture_id uuid references public.camera_captures(id) on delete set null,
  vehicle_id uuid not null references public.vehicles(id) on delete cascade,
  location_id uuid references public.locations(id) on delete set null,
  direction public.movement_type not null,
  occurred_at timestamptz not null,
  confidence numeric check(confidence between 0 and 1),
  reviewed boolean not null default false,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reason text,
  created_at timestamptz not null default now(),
  unique(camera_id,passage_id)
);
create index camera_vehicle_passages_latest_idx on public.camera_vehicle_passages(company_id,vehicle_id,occurred_at desc);
alter table public.camera_vehicle_passages enable row level security;
create policy camera_vehicle_passages_read on public.camera_vehicle_passages for select to authenticated
using(company_id = (select private.current_user_company_id()) and (select private.has_permission('movements.read')));
revoke all on public.camera_vehicle_passages from public,anon,authenticated;
grant select on public.camera_vehicle_passages to authenticated;

create table private.camera_cloud_budget(month date primary key,used integer not null default 0 check(used >= 0));
revoke all on private.camera_cloud_budget from public,anon,authenticated,service_role;

create function public.camera_line_save(p_camera_id uuid,p_name text,p_location_id uuid,
  p_active boolean,p_automatic boolean,p_min_confidence numeric,p_roi jsonb,p_daily_limit integer,
  p_line_position numeric,p_entry_from text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare camera public.cameras; identificador uuid; revisao integer; mudou boolean;
begin
  perform private.assert_permission('cameras.write');
  if p_line_position is null or p_line_position < 0.1 or p_line_position > 0.9 or p_entry_from is null
    or p_entry_from not in ('left','right') or p_roi is null or p_active is null or p_automatic is null
    or p_name is null or char_length(btrim(p_name)) not between 2 and 80
    or jsonb_typeof(p_roi) <> 'array' or jsonb_array_length(p_roi) <> 4 then
    raise exception 'Confira nome, área, posição da linha e lado de entrada.' using hint = 'VALIDATION_ERROR';
  end if;
  if p_line_position <= (p_roi->>0)::numeric + 0.02 or p_line_position >= (p_roi->>2)::numeric - 0.02 then
    raise exception 'A linha precisa ficar dentro da área observada, com espaço dos dois lados.';
  end if;
  if p_camera_id is not null then
    select * into camera from public.cameras where id = p_camera_id for update;
    perform private.assert_company_access(camera.company_id);
  end if;
  mudou := camera.id is null or camera.settings->'line' is null
    or (camera.settings->'line'->>'position')::numeric is distinct from p_line_position
    or camera.settings->'line'->>'entryFrom' is distinct from p_entry_from
    or camera.settings->'roi' is distinct from p_roi
    or camera.location_id is distinct from p_location_id;
  revisao := coalesce((camera.settings->'line'->>'revision')::integer,0) + case when mudou then 1 else 0 end;
  if p_automatic and not mudou and not exists(
    select 1 from public.camera_captures where camera_id = p_camera_id and capture_kind = 'preview'
      and line_revision = revisao and image_deleted_at is null and received_at > now()-interval '15 minutes'
      and status <> 'uploading'
  ) then raise exception 'Solicite uma foto de teste com esta configuração e confira a linha antes de ativar.'; end if;
  identificador := public.camera_save(p_camera_id,p_name,p_location_id,'both',p_active,false,p_min_confidence,p_roi,p_daily_limit);
  update public.cameras set settings = settings || jsonb_build_object('processor','circuitdigest',
      'line',jsonb_build_object('enabled',true,'position',p_line_position,'entryFrom',p_entry_from,'revision',revisao)),
    automatic_enabled = p_automatic and not mudou where id = identificador;
  return identificador;
end $$;

create function public.camera_request_preview(p_camera_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare camera public.cameras; pedido uuid := gen_random_uuid();
begin
  perform private.assert_permission('cameras.write');
  select * into camera from public.cameras where id = p_camera_id for update;
  perform private.assert_company_access(camera.company_id);
  if camera.settings->>'processor' is distinct from 'circuitdigest' then raise exception 'Atualize a configuração desta câmera.'; end if;
  update public.cameras set settings = settings || jsonb_build_object('preview',
    jsonb_build_object('id',pedido,'until',now()+interval '2 minutes')) where id = p_camera_id;
  return jsonb_build_object('requestId',pedido);
end $$;

create function public.camera_reserve_line(p_key text,p_event_id uuid,p_passage_id uuid,p_captured_at timestamptz,
  p_heartbeat boolean,p_version text,p_status text,p_kind text,p_crossing text,p_revision integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare resultado jsonb; camera public.cameras; captura public.camera_captures; sentido public.movement_type;
begin
  if p_kind is null or p_kind not in ('crossing','preview') or p_crossing is null
    or p_crossing not in ('unknown','left_to_right','right_to_left') or p_revision is null or p_revision < 0 then
    raise exception 'INVALID_CAPTURE';
  end if;
  resultado := public.camera_reserve(p_key,p_event_id,p_passage_id,p_captured_at,p_heartbeat,p_version,p_status);
  select c.* into camera from public.cameras c join private.camera_credentials k on k.camera_id = c.id
    where k.token_hash = encode(extensions.digest(p_key,'sha256'),'hex') and k.revoked_at is null;
  if camera.settings->>'processor' is distinct from 'circuitdigest' then raise exception 'DEVICE_UNAUTHORIZED'; end if;
  if p_heartbeat then return resultado || jsonb_build_object('line',camera.settings->'line',
    'preview',case when (camera.settings->'preview'->>'until')::timestamptz > now() then camera.settings->'preview' end); end if;
  select * into captura from public.camera_captures where id = (resultado->>'id')::uuid for update;
  if captura.capture_kind <> 'legacy' then
    if captura.capture_kind <> p_kind or captura.crossing <> p_crossing or captura.line_revision <> p_revision
      or captura.passage_id <> p_passage_id or captura.captured_at <> p_captured_at then raise exception 'CAPTURE_CONFLICT'; end if;
    return resultado;
  end if;
  if captura.status <> 'uploading' then raise exception 'CAPTURE_CONFLICT'; end if;
  if p_kind = 'crossing' and p_revision = (camera.settings->'line'->>'revision')::integer then
    sentido := case when p_crossing = 'left_to_right' then
      case when camera.settings->'line'->>'entryFrom' = 'left' then 'entry'::public.movement_type else 'exit'::public.movement_type end
      when p_crossing = 'right_to_left' then
      case when camera.settings->'line'->>'entryFrom' = 'right' then 'entry'::public.movement_type else 'exit'::public.movement_type end end;
  end if;
  update public.camera_captures set capture_kind = p_kind,crossing = p_crossing,line_revision = p_revision,
    detected_direction = sentido,line_config = camera.settings->'line' where id = captura.id;
  return resultado;
end $$;


-- Também protege chamadas de versões antigas da RPC de cadastro.
create function private.camera_require_calibration()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.settings->>'processor' = 'circuitdigest' and new.automatic_enabled and (
    new.settings->'line' is distinct from old.settings->'line'
    or new.settings->'roi' is distinct from old.settings->'roi'
    or new.location_id is distinct from old.location_id
    or (not old.automatic_enabled and not exists(select 1 from public.camera_captures where camera_id = new.id and capture_kind = 'preview'
      and line_revision = (new.settings->'line'->>'revision')::integer
      and status <> 'uploading' and image_deleted_at is null and received_at > now()-interval '15 minutes'))
  ) then raise exception 'Confira uma foto de teste atual antes de ativar a câmera.'; end if;
  return new;
end $$;
create trigger camera_require_calibration before update of settings,automatic_enabled,location_id on public.cameras
for each row execute function private.camera_require_calibration();
revoke all on function private.camera_require_calibration() from public,anon,authenticated,service_role;

-- O leitor local legado não pode consumir capturas reservadas ao OCR da nuvem.
create or replace function public.camera_claim()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare captura public.camera_captures; camera public.cameras;
begin
  perform private.assert_permission('ocr.operate');
  select j.* into captura from public.camera_captures j join public.cameras c on c.id = j.camera_id
  where j.company_id = private.current_user_company_id() and c.active and j.capture_kind = 'legacy'
    and (j.status = 'queued' or (j.status = 'processing' and j.lease_until < now())) and j.attempts < 3
    and j.received_at > now()-interval '15 minutes' and j.image_deleted_at is null
  order by j.received_at for update of j skip locked limit 1;
  if not found then return null; end if;
  select * into camera from public.cameras where id = captura.camera_id;
  update public.camera_captures set status = 'processing',claim_id = gen_random_uuid(),claimed_by = private.current_user_id(),
    lease_until = now()+interval '90 seconds',attempts = attempts+1 where id = captura.id returning * into captura;
  return jsonb_build_object('id',captura.id,'claimId',captura.claim_id,'path',captura.object_path,'roi',camera.settings->'roi');
end $$;

create function public.camera_cloud_claim(p_capture_id uuid,p_monthly_limit integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare captura public.camera_captures; camera public.cameras; mes date := date_trunc('month',now() at time zone 'UTC')::date; consumo integer;
begin
  select * into captura from public.camera_captures where id = p_capture_id for update skip locked;
  if not found or captura.capture_kind = 'legacy' or captura.image_deleted_at is not null then return null; end if;
  if captura.capture_kind = 'preview' then
    if captura.status = 'queued' then update public.camera_captures set status = 'done',processed_at = now(),result = '{"reason":"Foto de teste; não consumiu reconhecimento"}' where id = captura.id; end if;
    return null;
  end if;
  if captura.status not in ('queued','processing') or (captura.status = 'processing' and captura.lease_until > now()) then return null; end if;
  select * into camera from public.cameras where id = captura.camera_id;
  if not camera.active or camera.settings->>'processor' is distinct from 'circuitdigest'
    or not exists(select 1 from public.companies where id = camera.company_id and status = 'active')
    or not exists(select 1 from private.camera_credentials where camera_id = camera.id and revoked_at is null)
    or captura.received_at < now()-interval '15 minutes' or captura.attempts >= 3 then
    update public.camera_captures set status = 'error',error_message = 'Captura vencida, câmera indisponível ou tentativas esgotadas.' where id = captura.id;
    return null;
  end if;
  if p_monthly_limit is null or p_monthly_limit not between 1 and 100000 then raise exception 'INVALID_LIMIT'; end if;
  insert into private.camera_cloud_budget(month) values(mes) on conflict do nothing;
  select used into consumo from private.camera_cloud_budget where month = mes for update;
  if consumo >= p_monthly_limit then
    update public.camera_captures set status = 'review',error_message = 'Limite mensal de reconhecimento atingido.' where id = captura.id;
    return null;
  end if;
  update private.camera_cloud_budget set used = used+1 where month = mes;
  update public.camera_captures set status = 'processing',claim_id = gen_random_uuid(),claimed_by = null,
    lease_until = now()+interval '90 seconds',attempts = attempts+1 where id = captura.id returning * into captura;
  return jsonb_build_object('id',captura.id,'claimId',captura.claim_id,'path',captura.object_path);
end $$;

create or replace function public.camera_commit_upload(p_capture_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.camera_captures set status = case when capture_kind = 'preview' then 'done' else 'queued' end,
    processed_at = case when capture_kind = 'preview' then now() else processed_at end,
    result = case when capture_kind = 'preview' then '{"reason":"Foto de teste; não consumiu reconhecimento"}'::jsonb else result end
    where id = p_capture_id and status = 'uploading';
  update public.cameras set last_capture_at = now() where id = (select camera_id from public.camera_captures where id = p_capture_id);
$$;

create function private.camera_line_decide(p_capture_id uuid,p_vehicle_id uuid,p_direction public.movement_type,p_reviewer uuid,p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare captura public.camera_captures; camera public.cameras; veiculo public.vehicles; identificador uuid;
begin
  select * into captura from public.camera_captures where id = p_capture_id for update;
  select * into camera from public.cameras where id = captura.camera_id;
  select * into veiculo from public.vehicles where id = p_vehicle_id and company_id = camera.company_id and archived_at is null for update;
  if not found or not camera.active or captura.capture_kind <> 'crossing' or p_direction is null then raise exception 'INVALID_CAPTURE'; end if;
  if not exists(select 1 from public.locations where id = camera.location_id and company_id = camera.company_id and active and archived_at is null) then raise exception 'LOCATION_INACTIVE'; end if;
  if not exists(select 1 from private.camera_credentials where camera_id = camera.id and revoked_at is null) then raise exception 'DEVICE_UNAUTHORIZED'; end if;
  insert into public.camera_vehicle_passages(company_id,camera_id,passage_id,capture_id,vehicle_id,location_id,direction,occurred_at,confidence,reviewed_by,reason,reviewed)
  values(camera.company_id,camera.id,captura.passage_id,captura.id,veiculo.id,camera.location_id,p_direction,captura.captured_at,captura.confidence,p_reviewer,p_reason,p_reviewer is not null)
  on conflict(camera_id,passage_id) do nothing returning id into identificador;
  if identificador is null then
    select id into identificador from public.camera_vehicle_passages where camera_id = camera.id and passage_id = captura.passage_id;
  else
    perform private.log_audit_event(camera.company_id,'execute','public.cameras',camera.id,null,
      jsonb_build_object('operation','camera_line_passage','passageId',identificador,'vehicleId',veiculo.id,'direction',p_direction,'reviewedBy',p_reviewer));
  end if;
  update public.camera_captures set status = case when id = captura.id then 'done' else 'ignored' end,
    result = jsonb_build_object('status','confirmed','passageId',identificador,'vehicleId',veiculo.id,'direction',p_direction)
    where camera_id = camera.id and passage_id = captura.passage_id;
  return jsonb_build_object('status','confirmed','passageId',identificador,'vehicleId',veiculo.id,'direction',p_direction);
end $$;

create function public.camera_cloud_finish(p_capture_id uuid,p_claim_id uuid,p_plate text,p_confidence numeric,p_known boolean,p_ambiguous boolean,p_error text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare captura public.camera_captures; camera public.cameras; placa text; veiculo uuid; quantidade integer; motivo text;
begin
  select c.* into camera from public.cameras c join public.camera_captures j on j.camera_id = c.id where j.id = p_capture_id for update of c;
  select * into captura from public.camera_captures where id = p_capture_id for update;
  if captura.status <> 'processing' or captura.claim_id is distinct from p_claim_id or captura.claimed_by is not null or captura.lease_until < now() then raise exception 'CLAIM_EXPIRED'; end if;
  if p_error is not null then
    update public.camera_captures set status = case when attempts < 3 and p_error = 'OCR_TEMPORARY' then 'queued' else 'review' end,
      error_message = case p_error when 'OCR_NOT_CONFIGURED' then 'Chave do reconhecimento não configurada no servidor.' when 'OCR_AUTH' then 'Chave do reconhecimento recusada pelo provedor; confira o segredo no servidor.' when 'OCR_QUOTA' then 'Cota do serviço de reconhecimento indisponível.' else 'Não foi possível reconhecer esta captura.' end,
      lease_until = null where id = captura.id;
    return jsonb_build_object('status','error');
  end if;
  if p_confidence is null or p_confidence < 0 or p_confidence > 1 or p_known is null or p_ambiguous is null then raise exception 'INVALID_CONFIDENCE'; end if;
  placa := upper(regexp_replace(coalesce(p_plate,''),'[ -]','','g'));
  update public.camera_captures set suggested_plate = placa,confidence = p_confidence,confidence_known = p_known,
    recognition_ambiguous = p_ambiguous,processed_at = now(),lease_until = null where id = captura.id;
  if exists(select 1 from public.camera_vehicle_passages where camera_id = camera.id and passage_id = captura.passage_id) then
    update public.camera_captures set status = 'ignored' where id = captura.id; return '{"status":"ignored"}'::jsonb;
  end if;
  if placa !~ '^[A-Z]{3}[0-9][A-Z0-9][0-9]{2}$' then motivo := 'Nenhuma placa brasileira válida identificada.';
  elsif not camera.active then motivo := 'Câmera desativada.';
  elsif not camera.automatic_enabled then motivo := 'Registro automático desativado; confira a captura.';
  elsif not p_known or p_confidence < camera.min_confidence then motivo := 'Confiança ausente ou insuficiente.';
  elsif p_ambiguous then motivo := 'Mais de uma placa ou leitura ambígua.';
  elsif captura.detected_direction is null or captura.line_revision <> (camera.settings->'line'->>'revision')::integer then motivo := 'Sentido indefinido ou configuração da linha alterada.';
  elsif captura.captured_at > now()+interval '10 seconds' then motivo := 'Relógio da captura adiantado; confira antes de registrar.';
  elsif captura.captured_at < now()-interval '2 minutes' then motivo := 'Captura atrasada; confira antes de registrar.';
  end if;
  select id into veiculo from public.vehicles where company_id = camera.company_id and plate = placa and archived_at is null;
  if veiculo is null then motivo := coalesce(motivo,'Placa não cadastrada na frota.'); end if;
  if exists(select 1 from public.camera_captures where camera_id = camera.id and passage_id = captura.passage_id and id <> captura.id
    and processed_at is not null and (recognition_ambiguous or suggested_plate <> placa or detected_direction is distinct from captura.detected_direction)) then
    motivo := 'Capturas da mesma passagem apresentam placa ou sentido conflitantes.';
  end if;
  if motivo is not null then
    update public.camera_captures set status = 'review',result = jsonb_build_object('reason',motivo) where id = captura.id;
    return jsonb_build_object('status','review','reason',motivo);
  end if;
  select count(*) into quantidade from public.camera_captures where camera_id = camera.id and passage_id = captura.passage_id
    and suggested_plate = placa and detected_direction = captura.detected_direction and line_revision = captura.line_revision
    and confidence_known and not recognition_ambiguous and confidence >= camera.min_confidence and processed_at is not null
    and captured_at between captura.captured_at-interval '5 seconds' and captura.captured_at+interval '5 seconds';
  if quantidade < 2 then
    update public.camera_captures set status = 'waiting_consensus',result = '{"reason":"Aguardando segunda captura concordante"}' where id = captura.id;
    return '{"status":"waiting_consensus"}'::jsonb;
  end if;
  return private.camera_line_decide(captura.id,veiculo,captura.detected_direction,null,null);
end $$;

create function public.camera_line_review(p_capture_id uuid,p_vehicle_id uuid,p_direction public.movement_type,p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare captura public.camera_captures; camera public.cameras;
begin
  perform private.assert_permission('ocr.operate');
  select c.* into camera from public.cameras c join public.camera_captures j on j.camera_id = c.id where j.id = p_capture_id for update of c;
  perform private.assert_company_access(camera.company_id);
  select * into captura from public.camera_captures where id = p_capture_id for update;
  if captura.status not in ('review','waiting_consensus') or captura.image_deleted_at is not null or captura.received_at < now()-interval '24 hours'
    or char_length(btrim(coalesce(p_reason,''))) < 10 then raise exception 'Confira imagem, veículo, sentido e motivo antes de registrar.'; end if;
  return private.camera_line_decide(captura.id,p_vehicle_id,p_direction,private.current_user_id(),btrim(p_reason));
end $$;

create function public.camera_line_ignore(p_capture_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare captura public.camera_captures; camera public.cameras;
begin
  perform private.assert_permission('ocr.operate');
  select c.* into camera from public.cameras c join public.camera_captures j on j.camera_id=c.id where j.id=p_capture_id for update of c;
  perform private.assert_company_access(camera.company_id);
  select * into captura from public.camera_captures where id=p_capture_id for update;
  if captura.capture_kind <> 'crossing' or captura.status not in ('review','waiting_consensus')
    or exists(select 1 from public.camera_vehicle_passages where camera_id=camera.id and passage_id=captura.passage_id) then raise exception 'INVALID_CAPTURE'; end if;
  update public.camera_captures set status='ignored',processed_at=now(),result='{"reason":"Descartada após conferência pelo operador"}'
    where camera_id=camera.id and passage_id=captura.passage_id;
  perform private.log_audit_event(camera.company_id,'execute','public.cameras',camera.id,null,jsonb_build_object('operation','camera_line_ignore','captureId',captura.id));
end $$;
revoke all on function public.camera_line_ignore(uuid) from public,anon,service_role;
grant execute on function public.camera_line_ignore(uuid) to authenticated;

create function public.camera_cloud_pending(p_limit integer default 4)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select id from public.camera_captures where capture_kind <> 'legacy' and image_deleted_at is null
    and (status = 'queued' or (status = 'processing' and lease_until < now()))
    and received_at > now()-interval '15 minutes' order by received_at limit least(greatest(p_limit,1),8)
$$;

create function public.camera_yard_snapshot(p_vehicle_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare empresa uuid := private.current_user_company_id(); base jsonb; frota jsonb;
begin
  base := public.trip_yard_snapshot(p_vehicle_id);
  select coalesce(jsonb_agg(v || jsonb_build_object('cameraPresence',case when p.id is null then 'unknown' when p.direction = 'entry' then 'inside' else 'outside' end,
    'cameraOccurredAt',p.occurred_at,'cameraName',c.name,'cameraLocation',l.name) order by v->>'plate'),'[]'::jsonb)
  into frota from jsonb_array_elements(base->'vehicles') v
  left join lateral(select * from public.camera_vehicle_passages where company_id = empresa and vehicle_id = (v->>'id')::uuid order by occurred_at desc,created_at desc,id desc limit 1) p on true
  left join public.cameras c on c.id = p.camera_id left join public.locations l on l.id = p.location_id;
  return base || jsonb_build_object('vehicles',frota,'hasCameras',exists(select 1 from public.cameras where company_id = empresa and active and settings->>'processor' = 'circuitdigest'),
    'cameraMovements',coalesce((select jsonb_agg(to_jsonb(historico)) from (
      select p.id,p.vehicle_id,v.plate,p.direction,p.occurred_at,c.name as camera_name,l.name as location_name,
        p.reviewed
      from public.camera_vehicle_passages p join public.vehicles v on v.id=p.vehicle_id
      join public.cameras c on c.id=p.camera_id left join public.locations l on l.id=p.location_id
      where p.company_id=empresa and (p_vehicle_id is null or p.vehicle_id=p_vehicle_id)
      order by p.occurred_at desc,p.created_at desc,p.id desc limit 100
    ) historico),'[]'::jsonb));
end $$;

revoke all on function private.camera_line_decide(uuid,uuid,public.movement_type,uuid,text) from public,anon,authenticated,service_role;
revoke all on function public.camera_line_save(uuid,text,uuid,boolean,boolean,numeric,jsonb,integer,numeric,text),
 public.camera_request_preview(uuid),public.camera_line_review(uuid,uuid,public.movement_type,text),public.camera_yard_snapshot(uuid) from public,anon,service_role;
grant execute on function public.camera_line_save(uuid,text,uuid,boolean,boolean,numeric,jsonb,integer,numeric,text),
 public.camera_request_preview(uuid),public.camera_line_review(uuid,uuid,public.movement_type,text),public.camera_yard_snapshot(uuid) to authenticated;
revoke all on function public.camera_reserve_line(text,uuid,uuid,timestamptz,boolean,text,text,text,text,integer),
 public.camera_cloud_claim(uuid,integer),public.camera_cloud_finish(uuid,uuid,text,numeric,boolean,boolean,text),public.camera_cloud_pending(integer) from public,anon,authenticated;
grant execute on function public.camera_reserve_line(text,uuid,uuid,timestamptz,boolean,text,text,text,text,integer),
 public.camera_cloud_claim(uuid,integer),public.camera_cloud_finish(uuid,uuid,text,numeric,boolean,boolean,text),public.camera_cloud_pending(integer) to service_role;
notify pgrst,'reload schema';
commit;
