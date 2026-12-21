begin;
do $$ begin
  if current_setting('baser.test_database',true) is distinct from 'disposable-local-runner' then raise exception 'LOCAL_TEST_ONLY'; end if;
end $$;
do $$ declare
  building uuid; level_id uuid; a uuid; b uuid; stamp timestamptz;
  coords jsonb; links jsonb; receipt uuid:=gen_random_uuid(); summary record;
begin
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  update public.profiles set role='university_admin' where id='00000000-0000-0000-0000-000000000001';
  if exists(select 1 from information_schema.columns where table_schema='public' and table_name='buildings' and column_name='type') then
    insert into public.buildings(name_ar,name_en,description_ar,description_en,type,latitude,longitude)
      values('تجربة','Test','','','college',1,1) returning id into building;
  else
    insert into public.buildings(name_ar,name_en,code) values('تجربة','Test','FL-1') returning id into building;
  end if;
  set local role authenticated;
  insert into public.floors(building_id,floor_number,name_ar,name_en)
    values(building,0,'أرضي','Ground') returning id into level_id;
  insert into public.navigation_points(building_id,floor_id,name_ar,name_en,type,description_ar,description_en,audio_instruction_ar,audio_instruction_en)
    values(building,level_id,'أ','A','entrance','','','','') returning id,updated_at into a,stamp;
  insert into public.navigation_points(building_id,floor_id,name_ar,name_en,type,description_ar,description_en,audio_instruction_ar,audio_instruction_en,indoor_x,indoor_y)
    values(building,level_id,'ب','B','hall','','','','',55,60) returning id into b;
  coords:=jsonb_build_array(jsonb_build_object('id',a,'x',12.5,'y',100,'version',stamp));
  links:=jsonb_build_array(jsonb_build_array(a,b));
  if public.save_indoor_map(level_id,0,null,coords,links)<>1 then raise exception 'revision'; end if;
  if (select indoor_x from public.navigation_points where id=a)<>12.5 then raise exception 'coordinates'; end if;
  begin perform public.save_indoor_map(level_id,0,null,'[]','[]'); raise exception 'stale floor'; exception when sqlstate 'PT409' then null; end;
  begin perform public.save_indoor_map(level_id,1,null,coords,links); raise exception 'stale point'; exception when sqlstate 'PT409' then null; end;
  begin perform public.save_indoor_map(level_id,1,null,'[{}]',links); raise exception 'missing coordinates'; exception when invalid_parameter_value then null; end;
  begin perform public.save_indoor_map(level_id,1,null,'[]',links||jsonb_build_array(jsonb_build_array(b,a))); raise exception 'duplicate'; exception when invalid_parameter_value then null; end;
  begin perform public.save_indoor_map(level_id,1,null,'[]',jsonb_build_array(jsonb_build_array(a,gen_random_uuid()))); raise exception 'unknown endpoint'; exception when invalid_parameter_value then null; end;
  if (select map_revision from public.floors where id=level_id)<>1 then raise exception 'failed transaction'; end if;
  set local role anon;
  perform set_config('request.jwt.claim.sub','',true);
  begin perform public.save_indoor_map(level_id,1,null,'[]','[]'); raise exception 'anonymous edit'; exception when insufficient_privilege then null; end;
  perform public.record_journey(receipt,'campus','arrived',45,3);
  perform public.record_journey(receipt,'campus','arrived',45,3);
  perform public.record_journey(gen_random_uuid(),'campus','location',26,2);
  begin perform public.record_journey(gen_random_uuid(),'indoor','bogus',0,1); raise exception 'bad outcome'; exception when check_violation then null; end;
  begin perform public.journey_summary(7); raise exception 'anonymous aggregate'; exception when insufficient_privilege then null; end;
  begin perform 1 from baser_metrics.outcomes; raise exception 'anonymous read'; exception when insufficient_privilege then null; end;
  set local role authenticated;
  begin perform public.journey_summary(7); raise exception 'unassigned read'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
  select * into strict summary from public.journey_summary(7);
  if summary.arrived<>1 or summary.location<>1 or summary.arrival_seconds<>45 or summary.steps<>5 then raise exception 'wrong summary'; end if;
end $$;
rollback;
