-- The network is now data, not code.
-- Stations: the Admin proposes a new station; the Procurement Manager approves it (a new place money can be
-- spent). On approval it gets RFID gate readers and joins the scope of every organisation-wide role.
-- Aircraft: the Admin registers aircraft and their home station (flight hours drive the forecasts).
-- Suppliers: the Procurement Manager registers a supplier company; the Compliance Officer approves it as
-- certified to supply aircraft parts (and can suspend it). Only approved suppliers can receive orders,
-- be given parts to source, or have logins, and supplier logins are created by the Procurement Manager.

create table if not exists public.stations (
  code text primary key check (code ~ '^[A-Z]{3}$'), name text not null, country text not null,
  kind text not null default 'Line station', lat numeric, lon numeric,
  status text not null default 'Proposed' check (status in ('Proposed', 'Active', 'Rejected')),
  proposed_by uuid references public.profiles(id), decided_by uuid references public.profiles(id),
  ts timestamptz not null default now(), decided_at timestamptz, note text
);
insert into public.stations(code, name, country, kind, lat, lon, status) values
  ('LHR', 'London Heathrow', 'United Kingdom', 'Main base · MRO hangar', 51.47, -0.45, 'Active'),
  ('SIN', 'Singapore Changi', 'Singapore', 'Satellite store', 1.36, 103.99, 'Active'),
  ('LOS', 'Lagos', 'Nigeria', 'Line station', 6.58, 3.32, 'Active'),
  ('DXB', 'Dubai', 'United Arab Emirates', 'Regional warehouse', 25.25, 55.36, 'Active')
on conflict (code) do nothing;

create table if not exists public.aircraft (
  tail text primary key check (tail ~ '^[A-Z0-9-]{3,10}$'), type text not null default 'B737-800',
  base text not null references public.stations(code), status text not null default 'In service',
  fh_per_day numeric not null default 9 check (fh_per_day >= 0 and fh_per_day <= 20),
  active boolean not null default true, added_by uuid references public.profiles(id), ts timestamptz not null default now()
);
insert into public.aircraft(tail, base, status, fh_per_day) values
  ('AVL-01', 'LHR', 'In service', 9.1), ('AVL-02', 'LHR', 'C-check · LHR hangar 2', 0), ('AVL-03', 'LOS', 'In service', 8.4),
  ('AVL-04', 'SIN', 'AOG · SIN', 0), ('AVL-05', 'DXB', 'In service', 10.2), ('AVL-06', 'LHR', 'In service', 8.8)
on conflict (tail) do nothing;

alter table public.suppliers add column if not exists city text;
alter table public.suppliers add column if not exists country text;
alter table public.suppliers add column if not exists certificate text;
alter table public.suppliers add column if not exists contact text;
alter table public.suppliers add column if not exists status text not null default 'Approved';
alter table public.suppliers add column if not exists proposed_by uuid references public.profiles(id);
alter table public.suppliers add column if not exists decided_by uuid references public.profiles(id);
alter table public.suppliers add column if not exists decided_at timestamptz;
alter table public.suppliers add column if not exists note text;
alter table public.suppliers drop constraint if exists suppliers_status_check;
alter table public.suppliers add constraint suppliers_status_check check (status in ('Proposed', 'Approved', 'Rejected', 'Suspended'));
update public.suppliers set city = 'Miami', country = 'United States', certificate = 'FAA Part 145 repair station · ASA-100 distributor' where id = 'SUP-1' and city is null;
update public.suppliers set city = 'Hamburg', country = 'Germany', certificate = 'EASA Part-145 approval' where id = 'SUP-2' and city is null;
update public.suppliers set city = 'Seattle', country = 'United States', certificate = 'FAA 8130-3 · AS9120 distributor' where id = 'SUP-3' and city is null;
create sequence if not exists public.sup_seq start 4;

create or replace function public._station_ok(p_code text) returns boolean language sql stable security definer set search_path = public as
$$ select exists (select 1 from stations where code = p_code and status = 'Active') $$;
revoke execute on function public._station_ok(text) from public, anon, authenticated;

-- Station scopes and ERP lines are checked against the stations table, not a fixed list.
create or replace function public._check_account(p_role text, p_scope text[], p_supplier text) returns void
language plpgsql stable set search_path = public as $$
begin
  if p_role not in ('admin','operator','technician','planner','procurement','compliance','supplier') then raise exception 'Choose a role.'; end if;
  if exists (select 1 from unnest(coalesce(p_scope, '{}')) s where not _station_ok(s)) then raise exception 'Unknown or inactive station in the scope.'; end if;
  if p_role in ('operator', 'technician') and coalesce(array_length(p_scope, 1), 0) = 0 then raise exception 'Stores operators and technicians need at least one station.'; end if;
  if p_role = 'supplier' and (p_supplier is null or not exists (select 1 from suppliers where id = p_supplier and status = 'Approved')) then raise exception 'Choose an approved supplier company.'; end if;
end $$;
revoke execute on function public._check_account(text, text[], text) from public, anon, authenticated;

create or replace function public._all_stations() returns text[] language sql stable security definer set search_path = public as
$$ select coalesce(array_agg(code order by ts, code), '{}') from stations where status = 'Active' $$;
revoke execute on function public._all_stations() from public, anon, authenticated;

-- Accounts: the Admin creates staff accounts; supplier logins belong to the Procurement Manager.
create or replace function public.request_account(p_email text, p_name text, p_role text, p_scope text[], p_supplier text) returns text
language plpgsql security definer set search_path = public as $$
declare r profiles := _me(); e text := lower(trim(p_email)); id_ bigint; hi boolean := _high_risk(p_role);
begin
  if p_role = 'supplier' then
    if r.role <> 'procurement' then raise exception 'Supplier logins are created by the Procurement Manager.'; end if;
  elsif r.role <> 'admin' then raise exception 'Only the Admin can request staff accounts.'; end if;
  if e !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Enter a valid e-mail address.'; end if;
  if coalesce(trim(p_name), '') = '' then raise exception 'Enter the person''s name.'; end if;
  perform _check_account(p_role, p_scope, p_supplier);
  if exists (select 1 from profiles where lower(email) = e) or exists (select 1 from auth.users where lower(email) = e) then raise exception '% already has an account.', e; end if;
  if exists (select 1 from account_requests where kind = 'create' and lower(email) = e and status in ('Awaiting approval', 'Approved')) then raise exception 'There is already an open request for %.', e; end if;
  insert into account_requests(kind, email, name, role, scope, supplier, requested_by, status)
  values ('create', e, trim(p_name), p_role, case when p_role in ('operator', 'technician') then p_scope when p_role = 'supplier' then '{}'::text[] else _all_stations() end,
          case when p_role = 'supplier' then p_supplier end, r.id, case when hi then 'Awaiting approval' else 'Approved' end)
  returning id into id_;
  perform _audit(r.id, 'Requested account', e, p_role || case when hi then ' · needs Procurement Manager approval' else '' end);
  if hi then insert into notifications(to_role, kind, object, body) values ('procurement', 'Account to approve', 'ACC-' || id_, r.name || ' asks for a ' || p_role || ' account for ' || trim(p_name) || ' (' || e || '). Approve or reject in Users & limits.'); end if;
  return case when hi then 'Request sent. The Procurement Manager must approve a ' || p_role || ' account before it can be created.' else 'Approved. Press “Create account” to issue the login.' end;
end $$;

create or replace function public.import_erp(p_filename text, p_system text, p_rows jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r profiles := _me(); b bigint; x jsonb; ok int := 0; bad jsonb := '[]'; n int := 0;
begin
  if r.role not in ('planner', 'admin', 'superadmin') then raise exception 'Only the Planner or an Admin can import ERP records.'; end if;
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'The file has no rows.'; end if;
  if jsonb_array_length(p_rows) > 5000 then raise exception 'At most 5,000 rows per import.'; end if;
  insert into erp_batches(by_user, filename, system) values (r.id, left(p_filename, 120), left(coalesce(p_system, 'ERP'), 40)) returning id into b;
  for x in select value from jsonb_array_elements(p_rows) loop
    n := n + 1;
    if not exists (select 1 from parts where pn = x->>'pn') then bad := bad || jsonb_build_object('line', n, 'reason', 'Unknown part number ' || coalesce(x->>'pn', '(blank)'));
    elsif not _station_ok(coalesce(x->>'station', '')) then bad := bad || jsonb_build_object('line', n, 'reason', 'Unknown location ' || coalesce(x->>'station', '(blank)'));
    elsif (x->>'qty') !~ '^-?[0-9]+(\.[0-9]+)?$' then bad := bad || jsonb_build_object('line', n, 'reason', 'Quantity is not a number');
    else insert into erp_records(batch, pn, station, qty, bin) values (b, x->>'pn', x->>'station', (x->>'qty')::numeric, left(x->>'bin', 40)); ok := ok + 1;
    end if;
  end loop;
  update erp_batches set rows = ok, rejected = bad where id = b;
  perform _audit(r.id, 'Imported ERP records', 'ERP-' || b, ok || ' rows from ' || coalesce(p_filename, 'file') || case when jsonb_array_length(bad) > 0 then ' · ' || jsonb_array_length(bad) || ' rejected' else '' end);
  return jsonb_build_object('batch', b, 'accepted', ok, 'rejected', bad);
end $$;

-- Stations
create or replace function public.propose_station(p_code text, p_name text, p_country text, p_kind text, p_lat numeric, p_lon numeric) returns text
language plpgsql security definer set search_path = public as $$
declare r profiles := _me(); c text := upper(trim(p_code));
begin
  if r.role <> 'admin' then raise exception 'Only the Admin can propose a new station.'; end if;
  if c !~ '^[A-Z]{3}$' then raise exception 'Use the three-letter IATA airport code, e.g. ACC.'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_country), '') = '' then raise exception 'Enter the station name and country.'; end if;
  if p_lat is not null and (p_lat < -90 or p_lat > 90) or p_lon is not null and (p_lon < -180 or p_lon > 180) then raise exception 'Latitude or longitude is out of range.'; end if;
  if exists (select 1 from stations where code = c and status in ('Active', 'Proposed')) then raise exception '% is already a station or waiting for approval.', c; end if;
  insert into stations(code, name, country, kind, lat, lon, status, proposed_by) values (c, trim(p_name), trim(p_country), coalesce(nullif(trim(p_kind), ''), 'Line station'), p_lat, p_lon, 'Proposed', r.id)
  on conflict (code) do update set name = excluded.name, country = excluded.country, kind = excluded.kind, lat = excluded.lat, lon = excluded.lon,
    status = 'Proposed', proposed_by = excluded.proposed_by, decided_by = null, decided_at = null, note = null, ts = now();
  perform _audit(r.id, 'Proposed station', c, trim(p_name) || ', ' || trim(p_country));
  insert into notifications(to_role, kind, object, body) values ('procurement', 'Station to approve', c, r.name || ' proposes a new station: ' || c || ' ' || trim(p_name) || ', ' || trim(p_country) || '. Approve or reject in Stations & fleet.');
  return c || ' proposed. The Procurement Manager must approve it before anyone can work there.';
end $$;

create or replace function public.decide_station(p_code text, p_ok boolean, p_note text default null) returns text
language plpgsql security definer set search_path = public as $$
declare r profiles := _me(); s stations;
begin
  if r.role <> 'procurement' then raise exception 'Only the Procurement Manager can approve a new station.'; end if;
  select * into s from stations where code = p_code for update;
  if s.code is null or s.status <> 'Proposed' then raise exception 'That station is not waiting for a decision.'; end if;
  if s.proposed_by = r.id then raise exception 'You proposed this station, so someone else must approve it.'; end if;
  if not p_ok then
    update stations set status = 'Rejected', decided_by = r.id, decided_at = now(), note = p_note where code = p_code;
    perform _audit(r.id, 'Rejected station', p_code, coalesce(p_note, ''));
    insert into notifications(to_role, kind, object, body) values ('admin', 'Station rejected', p_code, r.name || ' rejected ' || p_code || coalesce(': ' || nullif(p_note, ''), '.'));
    return p_code || ' rejected.';
  end if;
  update stations set status = 'Active', decided_by = r.id, decided_at = now(), note = p_note where code = p_code;
  insert into readers(id, station, direction, label) values (p_code || '-DOCK-IN', p_code, 'in', p_code || ' goods-in gate'), (p_code || '-DOCK-OUT', p_code, 'out', p_code || ' goods-out gate')
    on conflict (id) do nothing;
  update profiles set scope = array_append(scope, p_code) where role in ('planner', 'procurement', 'compliance', 'admin', 'superadmin') and not (p_code = any (scope));
  perform _audit(r.id, 'Approved station', p_code, s.name || ', ' || s.country);
  insert into notifications(to_role, kind, object, body) values ('admin', 'Station approved', p_code, p_code || ' ' || s.name || ' is open. Add its aircraft and its stores and technician accounts.');
  return p_code || ' is open. The Admin can now add its aircraft and people.';
end $$;

-- Aircraft
create or replace function public.save_aircraft(p_tail text, p_type text, p_base text, p_status text, p_fh numeric, p_active boolean) returns text
language plpgsql security definer set search_path = public as $$
declare r profiles := _me(); t text := upper(trim(p_tail)); old aircraft;
begin
  if r.role <> 'admin' then raise exception 'Only the Admin can register or change aircraft.'; end if;
  if t !~ '^[A-Z0-9-]{3,10}$' then raise exception 'Use the registration, e.g. AVL-07 or 5N-AVL.'; end if;
  if not _station_ok(p_base) then raise exception 'Choose an open station as the home base.'; end if;
  if p_fh is null or p_fh < 0 or p_fh > 20 then raise exception 'Flight hours a day must be between 0 and 20.'; end if;
  select * into old from aircraft where tail = t;
  insert into aircraft(tail, type, base, status, fh_per_day, active, added_by) values (t, coalesce(nullif(trim(p_type), ''), 'B737-800'), p_base, coalesce(nullif(trim(p_status), ''), 'In service'), p_fh, coalesce(p_active, true), r.id)
  on conflict (tail) do update set type = excluded.type, base = excluded.base, status = excluded.status, fh_per_day = excluded.fh_per_day, active = excluded.active;
  perform _audit(r.id, case when old.tail is null then 'Registered aircraft' when not coalesce(p_active, true) then 'Retired aircraft' else 'Updated aircraft' end, t,
    concat_ws(' · ', 'base ' || p_base, case when old.tail is not null and old.base <> p_base then 'moved from ' || old.base end, p_fh || ' FH/day'));
  return t || case when old.tail is null then ' registered at ' || p_base || '.' else ' updated.' end;
end $$;

-- Suppliers
create or replace function public.propose_supplier(p_name text, p_code text, p_city text, p_country text, p_certificate text, p_contact text) returns text
language plpgsql security definer set search_path = public as $$
declare r profiles := _me(); sid text;
begin
  if r.role <> 'procurement' then raise exception 'Only the Procurement Manager registers suppliers.'; end if;
  if coalesce(trim(p_name), '') = '' or coalesce(trim(p_country), '') = '' then raise exception 'Enter the company name and country.'; end if;
  if coalesce(trim(p_certificate), '') = '' then raise exception 'Enter the approval or certificate the supplier holds (e.g. EASA Part-145, FAA 8130-3, AS9120).'; end if;
  if exists (select 1 from suppliers where lower(name) = lower(trim(p_name)) and status in ('Proposed', 'Approved', 'Suspended')) then raise exception '% is already registered.', trim(p_name); end if;
  sid := 'SUP-' || nextval('sup_seq');
  insert into suppliers(id, name, code, city, country, certificate, contact, status, approved, proposed_by)
  values (sid, trim(p_name), upper(left(coalesce(nullif(trim(p_code), ''), trim(p_name)), 3)), trim(p_city), trim(p_country), trim(p_certificate), nullif(trim(p_contact), ''), 'Proposed', false, r.id);
  perform _audit(r.id, 'Registered supplier', sid, trim(p_name) || ' · ' || trim(p_certificate));
  insert into notifications(to_role, kind, object, body) values ('compliance', 'Supplier to approve', sid, r.name || ' registered ' || trim(p_name) || ' (' || trim(p_country) || '), holding ' || trim(p_certificate) || '. Check the certificate and approve or reject in Suppliers.');
  return trim(p_name) || ' registered as ' || sid || '. The Compliance Officer must approve it before it can receive orders.';
end $$;

create or replace function public.decide_supplier(p_id text, p_status text, p_note text default null) returns text
language plpgsql security definer set search_path = public as $$
declare r profiles := _me(); s suppliers;
begin
  if r.role <> 'compliance' then raise exception 'Only the Compliance Officer approves or suspends suppliers.'; end if;
  select * into s from suppliers where id = p_id for update;
  if s.id is null then raise exception 'Unknown supplier.'; end if;
  if not (s.status = 'Proposed' and p_status in ('Approved', 'Rejected') or s.status = 'Approved' and p_status = 'Suspended' or s.status = 'Suspended' and p_status = 'Approved') then
    raise exception 'A % supplier cannot be set to %.', lower(s.status), lower(p_status); end if;
  if p_status in ('Rejected', 'Suspended') and coalesce(trim(p_note), '') = '' then raise exception 'Give the reason.'; end if;
  update suppliers set status = p_status, approved = (p_status = 'Approved'), decided_by = r.id, decided_at = now(), note = nullif(trim(p_note), '') where id = p_id;
  if p_status = 'Suspended' then update profiles set active = false where role = 'supplier' and supplier = p_id; end if;
  if p_status = 'Approved' and s.status = 'Suspended' then update profiles set active = true where role = 'supplier' and supplier = p_id; end if;
  perform _audit(r.id, case p_status when 'Approved' then 'Approved supplier' when 'Rejected' then 'Rejected supplier' else 'Suspended supplier' end, s.name, coalesce(p_note, s.certificate));
  insert into notifications(to_role, kind, object, body) values ('procurement', 'Supplier ' || lower(p_status), p_id, s.name || ' is now ' || lower(p_status) || coalesce(': ' || nullif(trim(p_note), ''), '.'));
  return s.name || ' is now ' || lower(p_status) || '.';
end $$;

create or replace function public.set_part_source(p_pn text, p_sup text, p_lead int) returns text
language plpgsql security definer set search_path = public as $$
declare r profiles := _me(); p parts; s suppliers;
begin
  if r.role <> 'procurement' then raise exception 'Only the Procurement Manager decides where parts are bought.'; end if;
  select * into p from parts where pn = p_pn;
  select * into s from suppliers where id = p_sup;
  if p.pn is null then raise exception 'Unknown part number.'; end if;
  if s.id is null or s.status <> 'Approved' then raise exception 'Choose an approved supplier.'; end if;
  if p_lead is null or p_lead < 1 or p_lead > 365 then raise exception 'Quoted lead time must be 1 to 365 days.'; end if;
  update parts set sup = p_sup, lead = p_lead where pn = p_pn;
  perform _audit(r.id, 'Changed part source', p_pn, (select name from suppliers where id = p.sup) || ' ' || p.lead || ' d → ' || s.name || ' ' || p_lead || ' d');
  return p.name || ' is now bought from ' || s.name || ' (quoted ' || p_lead || ' days).';
end $$;

-- Orders only go to approved suppliers, for open stations.
create or replace function public.approve_rec(p_rec text, p_pn text, p_station text, p_qty int) returns text
language plpgsql security definer set search_path = public as $$
declare r profiles := _me(); p parts; d rec_decisions; v numeric; lim numeric; is_aog boolean; high boolean; fin boolean := false;
        v_note text := ''; apprs jsonb; poid text; has_pl boolean; supname text; supstat text;
begin
  if r.role not in ('planner', 'procurement') then raise exception 'Your role cannot approve reorders.'; end if;
  select * into p from parts where pn = p_pn;
  if p.pn is null then raise exception 'Unknown part number %.', p_pn; end if;
  if not _station_ok(p_station) then raise exception '% is not an open station.', p_station; end if;
  select name, status into supname, supstat from suppliers where id = p.sup;
  if supstat <> 'Approved' then raise exception '% is %; change the part''s supplier in Suppliers first.', supname, lower(supstat); end if;
  if p_qty < 1 or p_qty > 200 then raise exception 'Quantity must be between 1 and 200.'; end if;
  v := p_qty * p.cost;
  select (value #>> '{}')::numeric into lim from settings where key = 'limit';
  is_aog := exists (select 1 from requests where pn = p_pn and station = p_station and status = 'Open' and priority = 'AOG');
  select * into d from rec_decisions where id = p_rec for update;
  if d.id is null then insert into rec_decisions(id, status) values (p_rec, 'Proposed') returning * into d; end if;
  if d.status not in ('Proposed', 'Awaiting second approval') then raise exception 'Already decided: %.', d.status; end if;
  if exists (select 1 from jsonb_array_elements(d.approvals) a where a->>'by' = r.id::text) then
    raise exception 'You already approved this. A second person must give the next approval.'; end if;
  if d.raised_by = r.id then raise exception 'You raised this order, so someone else must approve it.'; end if;
  high := v >= lim;
  has_pl := exists (select 1 from jsonb_array_elements(d.approvals) a join profiles pr on pr.id::text = a->>'by' where pr.role = 'planner');
  if is_aog then
    fin := true;
    if r.role = 'planner' and high then v_note := 'AOG fast path: Procurement Manager reviews within 24 h.'; end if;
  elsif not high then fin := true;
  elsif r.role = 'planner' then fin := jsonb_array_length(d.approvals) > 0;
  else
    if not has_pl then raise exception 'Orders at or above USD % need the Planner''s approval first.', to_char(lim, 'FM999,999,999'); end if;
    fin := true;
  end if;
  apprs := d.approvals || jsonb_build_array(jsonb_build_object('by', r.id, 'ts', now()));
  if not fin then
    update rec_decisions set approvals = apprs, status = 'Awaiting second approval', updated_at = now() where id = p_rec;
    perform _audit(r.id, 'Approved reorder (first level)', p_rec, 'USD ' || to_char(v, 'FM999,999,999'));
    return 'Approved. Waiting for the Procurement Manager.';
  end if;
  poid := 'PO-' || nextval('po_seq');
  insert into pos(id, sup, pn, qty, station, value, status, sent, approvals, aog, note)
  values (poid, p.sup, p_pn, p_qty, p_station, v, 'Sent', now(), apprs, is_aog, nullif(v_note, ''));
  update rec_decisions set approvals = apprs, status = 'Ordered', po = poid, note = nullif(v_note, ''), updated_at = now() where id = p_rec;
  perform _audit(r.id, 'Approved reorder', p_rec, poid || ' · USD ' || to_char(v, 'FM999,999,999'));
  return poid || ' sent to ' || supname || '.' || case when v_note <> '' then ' ' || v_note else '' end;
end $$;

-- Reads, grants, realtime.
alter table public.stations enable row level security;
alter table public.aircraft enable row level security;
create policy "read stations" on public.stations for select to authenticated using (true);
create policy "read aircraft" on public.aircraft for select to authenticated using (true);
revoke insert, update, delete, truncate on public.stations, public.aircraft from anon, authenticated;
revoke all on public.stations, public.aircraft from anon;
grant execute on function public.propose_station(text, text, text, text, numeric, numeric), public.decide_station(text, boolean, text),
  public.save_aircraft(text, text, text, text, numeric, boolean), public.propose_supplier(text, text, text, text, text, text),
  public.decide_supplier(text, text, text), public.set_part_source(text, text, int) to authenticated;
revoke execute on function public.propose_station(text, text, text, text, numeric, numeric), public.decide_station(text, boolean, text),
  public.save_aircraft(text, text, text, text, numeric, boolean), public.propose_supplier(text, text, text, text, text, text),
  public.decide_supplier(text, text, text), public.set_part_source(text, text, int) from public, anon;
alter publication supabase_realtime add table public.stations, public.aircraft, public.suppliers, public.parts;
