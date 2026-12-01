-- Every part request can now be completed.
-- Before: only an AOG request found a part (and only at the moment it was raised). A routine request, or
-- any request raised while the part was out of stock, could never be issued.
-- Now: a request reserves a serviceable unit at its station as soon as one exists: when it is raised,
-- or later when a unit becomes serviceable there (certificate verified, transfer received, released
-- after re-inspection). AOG requests are served first, then the oldest. AOG behaviour at raise time is
-- unchanged (nearest station + transfer task). Issuing part of a consumable batch against a request now
-- frees the rest of the batch for other users.

create or replace function public._allocate(p_pn text, p_station text) returns int
language plpgsql security definer set search_path = public as $$
declare q requests; it items; n int := 0;
begin
  for q in select * from requests r where r.pn = p_pn and r.station = p_station and r.status = 'Open'
             and not exists (select 1 from items i where i.reserved = r.id)
           order by (r.priority = 'AOG') desc, r.ts loop
    select * into it from items where pn = p_pn and loc = p_station and cond = 'serviceable' and reserved is null and transit is null and qty >= 1
      order by qty, id limit 1;
    exit when it.id is null;
    perform _ingest(jsonb_build_object('type', 'RESERVE', 'item', it.id, 'pn', p_pn, 'ref', q.id), null, 'Avilo allocation');
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public._allocate(text, text) from public, anon, authenticated;

-- When a unit becomes serviceable at a station, give it to whoever is waiting there.
create or replace function public.allocate_on_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare st text;
begin
  if new.type = 'TRANSFER_IN' then
    select to_st into st from events where trf = new.trf and type = 'TRANSFER_OUT' order by id desc limit 1;
    if st is not null then perform _allocate(new.pn, st); end if;
  elsif new.type = 'VERIFY' or (new.type = 'CONDITION' and new.cond = 'serviceable') then
    select loc into st from items where id = new.item;
    if st is not null then perform _allocate(new.pn, st); end if;
  end if;
  return new;
end $$;
drop trigger if exists events_zallocate on public.events;
create trigger events_zallocate after insert on public.events for each row execute function public.allocate_on_event();

-- Consumables: issuing against a request releases the rest of the batch.
create or replace function public.apply_event() returns trigger
language plpgsql security definer set search_path = public as $$
declare it public.items; ptype text;
begin
  case new.type
  when 'RECEIVE', 'TURN_IN' then
    insert into items(id, pn, qty, loc, cond, ref, expiry, cert, since)
    values (new.item, new.pn, new.qty, new.to_st, coalesce(new.cond, 'pending'), new.ref, new.expiry, new.cert, new.ts);
  when 'VERIFY' then update items set cond = 'serviceable', cert = new.cert where id = new.item;
  when 'CONDITION' then update items set cond = new.cond where id = new.item;
  when 'TRANSFER_OUT' then
    select * into it from items where id = new.item;
    if new.qty >= it.qty then
      update items set loc = null, transit = jsonb_build_object('trf', new.trf, 'from', new.from_st, 'to', new.to_st, 'ts', new.ts) where id = new.item;
    else
      update items set qty = qty - new.qty where id = new.item;
      insert into items(id, pn, qty, loc, cond, transit, reserved, expiry, cert, ref, since, parent)
      values (it.id || '/' || new.trf, it.pn, new.qty, null, it.cond,
              jsonb_build_object('trf', new.trf, 'from', new.from_st, 'to', new.to_st, 'ts', new.ts),
              null, it.expiry, it.cert, it.ref, it.since, it.id);
    end if;
  when 'TRANSFER_IN' then update items set loc = transit->>'to', transit = null, since = new.ts where transit->>'trf' = new.trf;
  when 'ISSUE' then
    select type into ptype from parts where pn = new.pn;
    if ptype = 'rotable' then update items set loc = null, cond = 'issued', on_aircraft = new.aircraft, reserved = null where id = new.item;
    else update items set qty = qty - new.qty,
           reserved = case when qty - new.qty <= 0 or reserved = new.ref then null else reserved end where id = new.item;
    end if;
  when 'RESERVE' then update items set reserved = new.ref where id = new.item;
  when 'RELEASE' then update items set reserved = null where id = new.item;
  when 'ADJUST' then update items set qty = qty + new.qty where id = new.item;
  when 'SCRAP' then update items set cond = 'scrapped', loc = null where id = new.item;
  when 'REPAIR_OUT' then
    update items set loc = null, cond = 'in repair', reserved = null,
      repair = jsonb_build_object('ro', new.ref, 'vendor', new.reason, 'from', new.from_st, 'ts', new.ts) where id = new.item;
  when 'REPAIR_IN' then
    update items set loc = new.to_st, cond = 'pending', repair = null, cert = new.cert, since = new.ts where id = new.item;
  else null;
  end case;
  return new;
end $$;

-- Routine requests also set aside a unit at their own station when one is there (no transfer for routine).
create or replace function public.raise_request(p_pn text, p_station text, p_aircraft text, p_wo text, p_priority text) returns text
language plpgsql security definer set search_path = public as $$
declare r profiles := _me(); rid text; it items; from_st text; best_loc text;
begin
  if r.role not in ('technician', 'planner') then raise exception 'Your role cannot raise part requests.'; end if;
  if r.role = 'technician' and not (p_station = any (r.scope)) then raise exception 'You can raise requests only for your own station.'; end if;
  if p_priority not in ('Routine', 'AOG') then raise exception 'Priority must be Routine or AOG.'; end if;
  if not exists (select 1 from parts where pn = p_pn) then raise exception 'Unknown part number %.', p_pn; end if;
  rid := 'REQ-' || nextval('req_seq');
  insert into requests(id, pn, qty, station, aircraft, wo, priority, by_user, note)
  values (rid, p_pn, 1, p_station, p_aircraft, p_wo, p_priority, r.id, case when p_priority = 'AOG' then 'Aircraft on ground.' else '' end);
  perform _audit(r.id, 'Raised part request', rid, p_pn || ' for ' || p_aircraft || ' at ' || p_station || ' · ' || p_priority);
  if p_priority <> 'AOG' then
    perform _allocate(p_pn, p_station);
    if exists (select 1 from items where reserved = rid) then
      return rid || ' raised. A serviceable unit at ' || p_station || ' is set aside; stores can issue it now.';
    end if;
    return rid || ' raised. None at ' || p_station || ' right now: Avilo sets one aside as soon as one becomes serviceable there, and the shortage feeds the reorder recommendations.';
  end if;
  from_st := p_station;
  select * into it from items where pn = p_pn and loc = p_station and cond = 'serviceable' and reserved is null and transit is null and qty >= 1 limit 1;
  if it.id is null then
    select loc into best_loc from items where pn = p_pn and cond = 'serviceable' and reserved is null and loc is not null and loc <> p_station
     group by loc order by sum(qty) desc limit 1;
    if best_loc is not null then
      select * into it from items where pn = p_pn and loc = best_loc and cond = 'serviceable' and reserved is null and qty >= 1 limit 1;
      from_st := best_loc;
    end if;
  end if;
  if it.id is null then return rid || ' raised. No serviceable unit anywhere: it now drives an AOG reorder recommendation, and the first unit to arrive at ' || p_station || ' is set aside for it.'; end if;
  perform _ingest(jsonb_build_object('type', 'RESERVE', 'item', it.id, 'pn', p_pn, 'ref', rid), r.id, 'Avilo');
  if from_st <> p_station then
    insert into tasks(pn, qty, from_st, to_st, req, why) values (p_pn, 1, from_st, p_station, rid, rid || ' · AOG ' || p_aircraft || ' at ' || p_station || ' · reserved ' || it.id);
    return rid || ' raised. Reserved ' || it.id || ' at ' || from_st || ' and sent a transfer task to ' || from_st || ' stores.';
  end if;
  return rid || ' raised. Reserved ' || it.id || ' at ' || p_station || ' for issue.';
end $$;
