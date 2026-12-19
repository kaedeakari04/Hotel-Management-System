create extension if not exists pgcrypto;
create extension if not exists btree_gist;

create type public.staff_role as enum ('receptionist', 'admin');
create type public.room_status as enum ('available', 'occupied', 'cleaning', 'out_of_service');
create type public.reservation_status as enum ('pending', 'reserved', 'checked_in', 'checked_out', 'cancelled');
create type public.payment_status as enum ('pending', 'paid', 'failed', 'refunded');
create type public.charge_status as enum ('unpaid', 'paid', 'void');

create table public.staff_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text,
  role public.staff_role not null default 'receptionist',
  active boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.api_idempotency (
  idempotency_key text primary key,
  entity_type text not null,
  entity_id text,
  response jsonb,
  request_hash text,
  created_at timestamptz not null default now()
);

create table public.guests (
  id text primary key default ('GST-' || to_char(now() at time zone 'UTC', 'YYYY') || '-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  name_prefix text,
  first_name text not null,
  middle_name text,
  last_name text not null,
  name_suffix text,
  gender text not null check (gender in ('Male', 'Female', 'Other')),
  birth_date date not null,
  nationality text not null,
  email text not null,
  phone text not null,
  country_code char(2) not null,
  country text not null,
  province text not null,
  city text not null,
  postal_code text not null,
  street text not null,
  id_type text not null check (id_type in ('Passport', 'Driver''s License', 'PhilSys National ID', 'UMID', 'SSS ID', 'PRC ID', 'Postal ID', 'Voter''s ID', 'Senior Citizen ID', 'PWD ID', 'Student ID', 'Other Government-Issued ID')),
  id_number text not null check (id_number ~ '^[A-Z0-9-]{5,25}$'),
  id_expiry date,
  notes text not null default '',
  created_by uuid not null references public.staff_profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision integer not null default 1 check (revision > 0),
  constraint guests_email_unique unique (email),
  constraint guests_phone_unique unique (phone),
  constraint guests_id_number_unique unique (id_number)
);

create or replace function public.enforce_guest_adult_age()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.birth_date > ((now() at time zone 'Asia/Manila')::date - interval '18 years')::date then
    raise exception using errcode='23514',message='guest_must_be_adult';
  end if;
  return new;
end $$;

create trigger guests_adult_age_before_write
before insert or update of birth_date on public.guests
for each row execute function public.enforce_guest_adult_age();

create table public.guest_documents (
  id uuid primary key default gen_random_uuid(),
  guest_id text not null references public.guests(id) on delete cascade,
  side text not null check (side in ('front', 'back')),
  storage_path text not null unique,
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png')),
  byte_size bigint not null check (byte_size between 1 and 5242880),
  uploaded_by uuid not null references public.staff_profiles(id),
  created_at timestamptz not null default now(),
  unique (guest_id, side)
);

create table public.reference_countries (
  code char(2) primary key,
  name text not null,
  calling_code text not null,
  nationality text not null,
  active boolean not null default true
);
create table public.reference_nationalities (
  name text primary key,
  country_code char(2) references public.reference_countries(code)
);
create table public.reference_regions (
  id text primary key,
  country_code char(2) not null references public.reference_countries(code),
  name text not null,
  unique(country_code, name)
);
create table public.reference_cities (
  id text primary key,
  region_id text not null references public.reference_regions(id),
  name text not null,
  unique(region_id, name)
);
create table public.reference_postal_codes (
  city_id text not null references public.reference_cities(id),
  code text not null,
  primary key(city_id, code)
);

create table public.rooms (
  id uuid primary key default gen_random_uuid(),
  room_number integer not null unique check (room_number between 100 and 9999),
  floor integer not null,
  room_type text not null check (room_type in ('exec', 'one', 'two')),
  capacity integer not null check (capacity between 1 and 12),
  base_rate_cents integer not null check (base_rate_cents > 0),
  status public.room_status not null default 'available',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.reservations (
  id text primary key default ('RSV-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))),
  guest_id text not null references public.guests(id),
  room_id uuid not null references public.rooms(id),
  check_in date not null,
  check_out date not null,
  adults smallint not null check (adults between 1 and 12),
  children_under6 smallint not null default 0 check (children_under6 between 0 and 12),
  children_over6 smallint not null default 0 check (children_over6 between 0 and 12),
  extra_guests smallint not null default 0 check (extra_guests between 0 and 12),
  rate_plan text not null check (rate_plan in ('Tonight''s Special', 'Dream Vacation', 'Web rate')),
  nightly_rate_cents integer not null check (nightly_rate_cents > 0),
  room_subtotal_cents integer not null check (room_subtotal_cents > 0),
  discount_cents integer not null default 0 check (discount_cents >= 0),
  service_charge_cents integer not null default 0 check (service_charge_cents >= 0),
  vat_cents integer not null default 0 check (vat_cents >= 0),
  total_cents integer not null check (total_cents > 0),
  status public.reservation_status not null default 'pending',
  payment_status public.payment_status not null default 'pending',
  cancellation_reason text,
  extension_reason text,
  checked_in_at timestamptz,
  checked_out_at timestamptz,
  created_by uuid not null references public.staff_profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  revision integer not null default 1 check (revision > 0),
  check (check_out > check_in),
  check (adults + children_under6 + children_over6 + extra_guests <= 12)
);

alter table public.reservations
  add constraint reservations_room_no_overlap
  exclude using gist (
    room_id with =,
    daterange(check_in, check_out, '[)') with &&
  )
  where (status in ('pending', 'reserved', 'checked_in'));

create table public.services (
  id text primary key,
  name text not null,
  description text not null default '',
  unit_price_cents integer not null check (unit_price_cents >= 0),
  active boolean not null default true
);

create table public.service_requests (
  id text primary key default ('SRV-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10))),
  reservation_id text not null references public.reservations(id),
  service_id text not null references public.services(id),
  quantity smallint not null check (quantity between 1 and 20),
  note text not null default '',
  unit_price_cents integer not null check (unit_price_cents >= 0),
  amount_cents integer not null check (amount_cents >= 0),
  status public.charge_status not null default 'unpaid',
  created_by uuid not null references public.staff_profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  reservation_id text not null references public.reservations(id),
  amount_cents integer not null check (amount_cents > 0),
  currency char(3) not null default 'PHP' check (currency = 'PHP'),
  provider text not null check (provider in ('cash', 'paymongo')),
  provider_checkout_id text unique,
  provider_payment_id text unique,
  idempotency_key text not null unique,
  status public.payment_status not null default 'pending',
  service_only boolean not null default false,
  receipt_number text unique,
  created_by uuid references public.staff_profiles(id),
  created_at timestamptz not null default now(),
  paid_at timestamptz
);

create table public.payment_allocations (
  payment_id uuid not null references public.payments(id),
  reservation_id text not null references public.reservations(id),
  service_request_id text references public.service_requests(id),
  amount_cents integer not null check (amount_cents > 0),
  primary key(payment_id, reservation_id, service_request_id)
);

create table public.paymongo_events (
  event_id text primary key,
  event_type text not null,
  processed_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.room_transfers (
  id uuid primary key default gen_random_uuid(),
  reservation_id text not null references public.reservations(id),
  from_room_id uuid not null references public.rooms(id),
  to_room_id uuid not null references public.rooms(id),
  reason text not null,
  created_by uuid not null references public.staff_profiles(id),
  created_at timestamptz not null default now(),
  check (from_room_id <> to_room_id)
);

create table public.audit_events (
  id bigint generated always as identity primary key,
  actor_id uuid references public.staff_profiles(id),
  entity_type text not null,
  entity_id text not null,
  action text not null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index reservations_dates_idx on public.reservations(check_in, check_out);
create index reservations_guest_idx on public.reservations(guest_id);
create index payments_reservation_idx on public.payments(reservation_id, status);
create index service_requests_reservation_idx on public.service_requests(reservation_id, status);
create index audit_events_entity_idx on public.audit_events(entity_type, entity_id, created_at desc);

insert into public.reference_countries(code,name,calling_code,nationality) values
('PH','Philippines','+63','Filipino'),('US','United States','+1','American'),
('GB','United Kingdom','+44','British'),('JP','Japan','+81','Japanese'),
('AU','Australia','+61','Australian'),('CA','Canada','+1','Canadian'),
('CN','China','+86','Chinese'),('SG','Singapore','+65','Singaporean'),
('KR','South Korea','+82','South Korean'),('IN','India','+91','Indian'),
('ID','Indonesia','+62','Indonesian'),('MY','Malaysia','+60','Malaysian'),
('TH','Thailand','+66','Thai'),('VN','Vietnam','+84','Vietnamese'),
('NZ','New Zealand','+64','New Zealander'),('FR','France','+33','French'),
('DE','Germany','+49','German'),('IT','Italy','+39','Italian'),
('ES','Spain','+34','Spanish'),('BR','Brazil','+55','Brazilian'),
('MX','Mexico','+52','Mexican'),('AE','United Arab Emirates','+971','Emirati'),
('SA','Saudi Arabia','+966','Saudi'),('ZA','South Africa','+27','South African'),
('RU','Russia','+7','Russian'),('IE','Ireland','+353','Irish'),
('CH','Switzerland','+41','Swiss'),('NL','Netherlands','+31','Dutch'),
('TR','Türkiye','+90','Turkish'),('TW','Taiwan','+886','Taiwanese')
on conflict (code) do nothing;
insert into public.reference_nationalities(name,country_code)
select nationality, code from public.reference_countries
on conflict (name) do nothing;

insert into public.services(id,name,description,unit_price_cents) values
('spa','Spa massage','Relaxing massage treatment',120000),
('breakfast','Breakfast','Breakfast meal service',45000),
('laundry','Laundry','Laundry and clothing care',30000),
('transport','Transportation','Hotel transportation service',80000),
('other','Other request','Additional guest request',0),
('bed','Extra Bed','Additional in-room bed',80000),
('snack','Snack Pack','Dining snack pack',15000),
('event','Event Area','Event space reservation',500000)
on conflict (id) do nothing;

insert into public.rooms(room_number,floor,room_type,capacity,base_rate_cents,status)
select room_number, floor(room_number::numeric / 100)::int, room_type, capacity, rate, 'available'
from (values
 (101,'exec',3,585162),(102,'exec',3,585162),(103,'exec',3,585162),(104,'exec',3,585162),(105,'exec',3,585162),
 (201,'exec',3,585162),(202,'exec',3,585162),(203,'exec',3,585162),(204,'exec',3,585162),(205,'exec',3,585162),
 (301,'one',4,963285),(302,'one',4,963285),(303,'one',4,963285),(304,'one',4,963285),(305,'one',4,963285),
 (401,'two',6,1323380),(402,'two',6,1323380),(403,'two',6,1323380),(404,'two',6,1323380),(405,'two',6,1323380)
) as seed(room_number,room_type,capacity,rate)
on conflict (room_number) do nothing;

create or replace function public.audit_write(
  p_actor_id uuid, p_entity_type text, p_entity_id text, p_action text, p_metadata jsonb default '{}'::jsonb
) returns void language sql security definer set search_path = public as $$
  insert into public.audit_events(actor_id,entity_type,entity_id,action,metadata)
  values(p_actor_id,p_entity_type,p_entity_id,p_action,coalesce(p_metadata,'{}'::jsonb));
$$;

create or replace function public.create_guest(
  p_guest jsonb,p_idempotency_key text,p_request_hash text,p_actor_id uuid,
  p_front_path text,p_front_mime text,p_front_size bigint,
  p_back_path text default null,p_back_mime text default null,p_back_size bigint default null
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_existing public.api_idempotency%rowtype;
  v_guest public.guests%rowtype;
  v_response jsonb;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key, 0));
  select * into v_existing from public.api_idempotency where idempotency_key=p_idempotency_key;
  if found then
    if v_existing.entity_type<>'guest' or v_existing.request_hash<>p_request_hash then
      raise exception using errcode='22023',message='idempotency_key_conflict';
    end if;
    return jsonb_build_object('guest',v_existing.response,'replayed',true);
  end if;
  insert into public.guests(
    name_prefix,first_name,middle_name,last_name,name_suffix,gender,birth_date,nationality,email,phone,
    country_code,country,province,city,postal_code,street,id_type,id_number,id_expiry,notes,created_by
  ) values (
    nullif(p_guest->>'namePrefix',''),p_guest->>'firstName',nullif(p_guest->>'middleName',''),
    p_guest->>'lastName',nullif(p_guest->>'nameSuffix',''),p_guest->>'gender',(p_guest->>'birthDate')::date,
    p_guest->>'nationality',lower(p_guest->>'guestEmail'),p_guest->>'phone',upper(p_guest->>'countryCodeISO'),
    p_guest->>'country',p_guest->>'province',p_guest->>'city',p_guest->>'zip',p_guest->>'street',
    p_guest->>'idType',upper(p_guest->>'idNumber'),nullif(p_guest->>'idExpiry','')::date,
    coalesce(p_guest->>'notes',''),p_actor_id
  ) returning * into v_guest;
  insert into public.guest_documents(guest_id,side,storage_path,mime_type,byte_size,uploaded_by)
    values(v_guest.id,'front',p_front_path,p_front_mime,p_front_size,p_actor_id);
  if p_back_path is not null then
    insert into public.guest_documents(guest_id,side,storage_path,mime_type,byte_size,uploaded_by)
      values(v_guest.id,'back',p_back_path,p_back_mime,p_back_size,p_actor_id);
  end if;
  v_response:=jsonb_build_object(
    'id',v_guest.id,'firstName',v_guest.first_name,'middleName',v_guest.middle_name,
    'lastName',v_guest.last_name,'guestEmail',v_guest.email,'phone',v_guest.phone,'birthDate',v_guest.birth_date
  );
  insert into public.api_idempotency(idempotency_key,entity_type,entity_id,response,request_hash)
    values(p_idempotency_key,'guest',v_guest.id,v_response,p_request_hash);
  perform public.audit_write(p_actor_id,'guest',v_guest.id,'guest.created',jsonb_build_object('idDocumentSides',case when p_back_path is null then 1 else 2 end));
  return jsonb_build_object('guest',v_response,'replayed',false);
end $$;

create or replace function public.room_availability(p_check_in date,p_check_out date)
returns table(room_id uuid,room_number integer,room_type text,capacity integer,base_rate_cents integer,status public.room_status)
language sql stable security definer set search_path = public as $$
  select r.id,r.room_number,r.room_type,r.capacity,r.base_rate_cents,r.status
  from public.rooms r
  where r.active
    and r.status not in ('out_of_service','cleaning')
    and not exists (
      select 1 from public.reservations x
      where x.room_id=r.id and x.status in ('pending','reserved','checked_in')
        and daterange(x.check_in,x.check_out,'[)') && daterange(p_check_in,p_check_out,'[)')
    )
  order by r.room_number;
$$;

create or replace function public.create_reservation(
  p_guest_id text,p_room_number integer,p_check_in date,p_check_out date,
  p_adults integer,p_children_under6 integer,p_children_over6 integer,p_extra_guests integer,
  p_plan text,p_idempotency_key text,p_actor_id uuid
) returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_room public.rooms%rowtype;
  v_guest public.guests%rowtype;
  v_id text;
  v_nights integer;
  v_rate integer;
  v_room_total integer;
  v_discount integer := 0;
  v_service integer;
  v_vat integer;
  v_total integer;
  v_multiplier numeric := 1;
  v_record public.reservations%rowtype;
  v_existing jsonb;
  v_existing_hash text;
  v_existing_type text;
  v_request_hash text;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key, 0));
  v_request_hash:=md5(jsonb_build_object(
    'guest_id',p_guest_id,'room_number',p_room_number,'check_in',p_check_in,'check_out',p_check_out,
    'adults',p_adults,'children_under6',p_children_under6,'children_over6',p_children_over6,
    'extra_guests',p_extra_guests,'plan',p_plan
  )::text);
  select response,request_hash,entity_type into v_existing,v_existing_hash,v_existing_type from public.api_idempotency
    where idempotency_key=p_idempotency_key;
  if found then
    if v_existing_type<>'reservation' or v_existing_hash is distinct from v_request_hash then
      raise exception using errcode='22023',message='idempotency_key_conflict';
    end if;
    return v_existing;
  end if;
  select * into v_guest from public.guests where id=p_guest_id;
  if not found then raise exception using errcode='23503',message='guest_not_found'; end if;
  select * into v_room from public.rooms where room_number=p_room_number and active for update;
  if not found or v_room.status <> 'available' then raise exception using errcode='23P01',message='room_unavailable'; end if;
  if p_check_in < (now() at time zone 'Asia/Manila')::date or p_check_out <= p_check_in or p_check_out-p_check_in > 30 then
    raise exception using errcode='22023',message='invalid_stay_dates';
  end if;
  if p_adults < 1 or p_adults+p_children_under6+p_children_over6+p_extra_guests > v_room.capacity then
    raise exception using errcode='22023',message='room_capacity_exceeded';
  end if;
  if p_plan='Dream Vacation' then v_multiplier := 649990::numeric/585162;
  elsif p_plan='Web rate' then v_multiplier := 1.15;
  elsif p_plan<>'Tonight''s Special' then raise exception using errcode='22023',message='invalid_rate_plan';
  end if;
  v_nights := p_check_out-p_check_in;
  v_rate := round(v_room.base_rate_cents*v_multiplier)::integer;
  v_room_total := v_rate*v_nights;
  v_service := round((v_room_total-v_discount)*0.10)::integer;
  v_vat := round(((v_room_total-v_discount)+v_service)*0.12)::integer;
  v_total := v_room_total-v_discount+v_service+v_vat;
  insert into public.reservations(
    guest_id,room_id,check_in,check_out,adults,children_under6,children_over6,extra_guests,rate_plan,
    nightly_rate_cents,room_subtotal_cents,discount_cents,service_charge_cents,vat_cents,total_cents,status,created_by
  ) values (
    p_guest_id,v_room.id,p_check_in,p_check_out,p_adults,p_children_under6,p_children_over6,p_extra_guests,p_plan,
    v_rate,v_room_total,v_discount,v_service,v_vat,v_total,'pending',p_actor_id
  ) returning * into v_record;
  perform public.audit_write(p_actor_id,'reservation',v_record.id,'reservation.created',
    jsonb_build_object('room_number',v_room.room_number,'total_cents',v_total,'idempotency_key',p_idempotency_key));
  v_existing:=to_jsonb(v_record) || jsonb_build_object('room',to_jsonb(v_room),'guest',jsonb_build_object('first_name',v_guest.first_name,'last_name',v_guest.last_name));
  insert into public.api_idempotency(idempotency_key,entity_type,entity_id,response,request_hash)
    values(p_idempotency_key,'reservation',v_record.id,v_existing,v_request_hash);
  return v_existing;
end $$;

create or replace function public.add_service_requests(p_reservation_id text,p_items jsonb,p_note text,p_idempotency_key text,p_actor_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_res public.reservations%rowtype; v_item jsonb; v_service public.services%rowtype; v_row public.service_requests%rowtype; v_added jsonb := '[]'::jsonb; v_qty integer; v_existing public.api_idempotency%rowtype; v_request_hash text;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key, 0));
  v_request_hash:=md5(jsonb_build_object('reservation_id',p_reservation_id,'items',p_items,'note',coalesce(p_note,''))::text);
  select * into v_existing from public.api_idempotency where idempotency_key=p_idempotency_key;
  if found then
    if v_existing.entity_type<>'services' or v_existing.request_hash is distinct from v_request_hash then
      raise exception using errcode='22023',message='idempotency_key_conflict';
    end if;
    return v_existing.response;
  end if;
  select * into v_res from public.reservations where id=p_reservation_id for update;
  if not found or v_res.status not in ('pending','reserved','checked_in') then raise exception using errcode='22023',message='active_reservation_required'; end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_qty := (v_item->>'quantity')::integer;
    if v_qty not between 1 and 20 then raise exception using errcode='22023',message='invalid_quantity'; end if;
    select * into v_service from public.services where id=v_item->>'serviceId' and active;
    if not found then raise exception using errcode='22023',message='invalid_service'; end if;
    insert into public.service_requests(reservation_id,service_id,quantity,note,unit_price_cents,amount_cents,created_by)
    values(p_reservation_id,v_service.id,v_qty,coalesce(p_note,''),v_service.unit_price_cents,v_service.unit_price_cents*v_qty,p_actor_id)
    returning * into v_row;
    v_added := v_added || jsonb_build_array(to_jsonb(v_row));
  end loop;
  perform public.audit_write(p_actor_id,'reservation',p_reservation_id,'services.added',jsonb_build_object('idempotency_key',p_idempotency_key));
  insert into public.api_idempotency(idempotency_key,entity_type,entity_id,response,request_hash)
    values(p_idempotency_key,'services',p_reservation_id,v_added,v_request_hash);
  return v_added;
end $$;

create or replace function public.remove_service_request(p_reservation_id text,p_service_id text,p_actor_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_row public.service_requests%rowtype;
begin
  delete from public.service_requests s using public.reservations r
  where s.id=p_service_id and s.reservation_id=p_reservation_id and s.status='unpaid'
    and r.id=s.reservation_id and r.status='checked_in'
  returning s.* into v_row;
  if not found then raise exception using errcode='02000',message='unpaid_service_not_found'; end if;
  perform public.audit_write(p_actor_id,'reservation',p_reservation_id,'service.removed',jsonb_build_object('service_id',p_service_id));
  return to_jsonb(v_row);
end $$;

create or replace function public.payment_quote(p_reservation_id text,p_service_only boolean default false)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_res public.reservations%rowtype; v_guest public.guests%rowtype; v_due integer; v_service integer;
begin
  select * into v_res from public.reservations where id=p_reservation_id;
  if not found then raise exception using errcode='02000',message='reservation_not_found'; end if;
  if v_res.status in ('cancelled','checked_out') then
    raise exception using errcode='22023',message='reservation_not_payable';
  end if;
  select * into v_guest from public.guests where id=v_res.guest_id;
  select coalesce(sum(amount_cents),0)::integer into v_service from public.service_requests
    where reservation_id=p_reservation_id and status='unpaid';
  if p_service_only then v_due:=v_service;
  else
    select greatest(v_res.total_cents - coalesce(sum(p.amount_cents) filter (where p.status='paid' and not p.service_only),0),0)::integer
    into v_due from public.payments p where p.reservation_id=p_reservation_id;
    v_due:=coalesce(v_due, v_res.total_cents);
    v_due:=v_due+v_service;
  end if;
  return jsonb_build_object('amount_cents',v_due,'description','Oakhaven reservation '||p_reservation_id,
    'customer',jsonb_build_object('first_name',v_guest.first_name,'last_name',v_guest.last_name,'email',v_guest.email,'phone',v_guest.phone));
end $$;

create or replace function public.record_cash_payment(p_reservation_id text,p_amount_cents integer,p_idempotency_key text,p_actor_id uuid,p_service_only boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_existing public.payments%rowtype; v_payment public.payments%rowtype; v_res public.reservations%rowtype; v_quote jsonb; v_due integer; v_receipt text;
begin
  select * into v_res from public.reservations where id=p_reservation_id for update;
  if not found then raise exception using errcode='02000',message='reservation_not_found'; end if;
  select * into v_existing from public.payments where idempotency_key=p_idempotency_key;
  if found then
    if v_existing.reservation_id<>p_reservation_id or v_existing.amount_cents<>p_amount_cents or v_existing.service_only<>p_service_only or v_existing.provider<>'cash' then
      raise exception using errcode='22023',message='idempotency_key_conflict';
    end if;
    return to_jsonb(v_existing);
  end if;
  v_quote:=public.payment_quote(p_reservation_id,p_service_only);v_due:=(v_quote->>'amount_cents')::integer;
  if p_amount_cents<>v_due then raise exception using errcode='22023',message='payment_amount_mismatch'; end if;
  v_receipt:='R-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12));
  insert into public.payments(reservation_id,amount_cents,provider,idempotency_key,status,service_only,receipt_number,created_by,paid_at)
  values(p_reservation_id,p_amount_cents,'cash',p_idempotency_key,'paid',p_service_only,v_receipt,p_actor_id,now()) returning * into v_payment;
  update public.service_requests set status='paid',updated_at=now()
    where reservation_id=p_reservation_id and status='unpaid';
  if not p_service_only then
    update public.reservations set payment_status='paid',status=case when status='pending' then 'reserved'::public.reservation_status else status end,
      updated_at=now(),revision=revision+1 where id=p_reservation_id;
  end if;
  perform public.audit_write(p_actor_id,'payment',v_payment.id::text,'payment.paid',jsonb_build_object('amount_cents',p_amount_cents,'provider','cash'));
  return to_jsonb(v_payment);
end $$;

create or replace function public.complete_paymongo_payment(p_checkout_id text,p_payment_id text,p_event_id text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_payment public.payments%rowtype;
begin
  select * into v_payment from public.payments where provider_checkout_id=p_checkout_id for update;
  if not found then raise exception using errcode='02000',message='payment_not_found'; end if;
  if v_payment.status='paid' then return to_jsonb(v_payment); end if;
  update public.payments set status='paid',provider_payment_id=p_payment_id,
    receipt_number='R-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,12)),paid_at=now()
    where id=v_payment.id returning * into v_payment;
  if v_payment.service_only then
    update public.service_requests set status='paid',updated_at=now()
    where reservation_id=v_payment.reservation_id and status='unpaid';
  else
    update public.service_requests set status='paid',updated_at=now()
    where reservation_id=v_payment.reservation_id and status='unpaid';
    update public.reservations set payment_status='paid',
      status=case when status='pending' then 'reserved'::public.reservation_status else status end,
      updated_at=now(),revision=revision+1 where id=v_payment.reservation_id;
  end if;
  update public.paymongo_events set processed_at=now() where event_id=p_event_id;
  perform public.audit_write(null,'payment',v_payment.id::text,'payment.paymongo_paid',jsonb_build_object('event_id',p_event_id));
  return to_jsonb(v_payment);
end $$;

create or replace function public.record_paymongo_event(p_event_id text,p_payload jsonb)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_type text; v_saved text;
begin
  v_type:=coalesce(p_payload#>>'{data,attributes,type}','unknown');
  insert into public.paymongo_events(event_id,event_type,processed_at)
  values(p_event_id,v_type,case when v_type='checkout_session.payment.paid' then null else now() end)
  on conflict(event_id) do update set event_type=excluded.event_type
    where public.paymongo_events.processed_at is null
  returning event_id into v_saved;
  return found;
end $$;

create or replace function public.check_in_reservation(p_reservation_id text,p_actor_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_res public.reservations%rowtype; v_room public.rooms%rowtype;
begin
  select * into v_res from public.reservations where id=p_reservation_id for update;
  if not found then raise exception using errcode='02000',message='reservation_not_found'; end if;
  if v_res.status not in ('reserved','pending') or v_res.check_in>(now() at time zone 'Asia/Manila')::date then raise exception using errcode='22023',message='not_eligible_for_checkin'; end if;
  if v_res.payment_status<>'paid' then raise exception using errcode='22023',message='payment_required'; end if;
  select * into v_room from public.rooms where id=v_res.room_id for update;
  if v_room.status<>'available' then raise exception using errcode='22023',message='room_not_ready'; end if;
  update public.reservations set status='checked_in',checked_in_at=now(),updated_at=now(),revision=revision+1 where id=v_res.id returning * into v_res;
  update public.rooms set status='occupied',updated_at=now() where id=v_room.id;
  perform public.audit_write(p_actor_id,'reservation',v_res.id,'reservation.checked_in','{}'::jsonb);
  return to_jsonb(v_res)||jsonb_build_object('room',to_jsonb(v_room));
end $$;

create or replace function public.check_out_reservation(p_reservation_id text,p_actor_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_res public.reservations%rowtype; v_room public.rooms%rowtype; v_unpaid integer; v_local_now timestamp;
begin
  select * into v_res from public.reservations where id=p_reservation_id for update;
  if not found or v_res.status<>'checked_in' then raise exception using errcode='22023',message='in_house_reservation_required'; end if;
  v_local_now:=now() at time zone 'Asia/Manila';
  if v_res.check_out<v_local_now::date or (v_res.check_out=v_local_now::date and v_local_now::time>time '18:00') then
    raise exception using errcode='22023',message='past_checkout_admin_required';
  end if;
  if v_res.check_out=v_local_now::date and v_local_now::time>time '12:00' then
    raise exception using errcode='22023',message='late_checkout_fee_required';
  end if;
  select count(*) into v_unpaid from public.service_requests where reservation_id=v_res.id and status='unpaid';
  if v_unpaid>0 then raise exception using errcode='22023',message='unpaid_service_balance'; end if;
  if v_res.payment_status<>'paid' then raise exception using errcode='22023',message='unpaid_reservation_balance'; end if;
  update public.reservations set status='checked_out',checked_out_at=now(),updated_at=now(),revision=revision+1 where id=v_res.id returning * into v_res;
  update public.rooms set status='cleaning',updated_at=now() where id=v_res.room_id returning * into v_room;
  perform public.audit_write(p_actor_id,'reservation',v_res.id,'reservation.checked_out','{}'::jsonb);
  return to_jsonb(v_res)||jsonb_build_object('room',to_jsonb(v_room));
end $$;

create or replace function public.transfer_reservation_room(p_reservation_id text,p_room_number integer,p_reason text,p_actor_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_res public.reservations%rowtype; v_from public.rooms%rowtype; v_to public.rooms%rowtype;
begin
  select * into v_res from public.reservations where id=p_reservation_id for update;
  if not found or v_res.status<>'checked_in' then raise exception using errcode='22023',message='in_house_reservation_required'; end if;
  if length(trim(coalesce(p_reason,'')))<3 then raise exception using errcode='22023',message='transfer_reason_required'; end if;
  select * into v_from from public.rooms where id=v_res.room_id for update;
  select * into v_to from public.rooms where room_number=p_room_number and active for update;
  if not found or v_to.status<>'available' or v_to.room_type<>v_from.room_type then raise exception using errcode='23P01',message='destination_room_unavailable'; end if;
  update public.reservations set room_id=v_to.id,updated_at=now(),revision=revision+1 where id=v_res.id returning * into v_res;
  update public.rooms set status='cleaning',updated_at=now() where id=v_from.id;
  update public.rooms set status='occupied',updated_at=now() where id=v_to.id;
  insert into public.room_transfers(reservation_id,from_room_id,to_room_id,reason,created_by)
  values(v_res.id,v_from.id,v_to.id,trim(p_reason),p_actor_id);
  perform public.audit_write(p_actor_id,'reservation',v_res.id,'reservation.transferred',jsonb_build_object('from',v_from.room_number,'to',v_to.room_number));
  return to_jsonb(v_res)||jsonb_build_object('room',to_jsonb(v_to));
end $$;

create or replace function public.extend_reservation(p_reservation_id text,p_nights integer,p_reason text,p_actor_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  raise exception using errcode='0A000',message='paid_extension_flow_not_implemented';
end $$;

create or replace function public.cancel_reservation(p_reservation_id text,p_reason text,p_actor_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_res public.reservations%rowtype;
begin
  if length(trim(coalesce(p_reason,'')))<3 then raise exception using errcode='22023',message='cancellation_reason_required'; end if;
  update public.reservations set status='cancelled',cancellation_reason=trim(p_reason),updated_at=now(),revision=revision+1
  where id=p_reservation_id and status in ('pending','reserved') returning * into v_res;
  if not found then raise exception using errcode='22023',message='reservation_cannot_be_cancelled'; end if;
  perform public.audit_write(p_actor_id,'reservation',v_res.id,'reservation.cancelled','{}'::jsonb);
  return to_jsonb(v_res);
end $$;

create or replace function public.front_desk_dashboard()
returns jsonb language plpgsql stable security definer set search_path=public as $$
declare v_rooms jsonb; v_arrivals jsonb; v_departures jsonb; v_counts jsonb;
begin
  select coalesce(jsonb_agg(jsonb_build_object('room',r.room_number,'status',r.status,'roomType',r.room_type) order by r.room_number),'[]'::jsonb)
    into v_rooms from public.rooms r where r.active;
  select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'guest',g.first_name||' '||g.last_name,'room',rm.room_number,'status',x.status,'totalCents',x.total_cents) order by x.check_in),'[]'::jsonb)
    into v_arrivals from public.reservations x join public.guests g on g.id=x.guest_id join public.rooms rm on rm.id=x.room_id
    where x.check_in=(now() at time zone 'Asia/Manila')::date and x.status in ('pending','reserved');
  select coalesce(jsonb_agg(jsonb_build_object('id',x.id,'guest',g.first_name||' '||g.last_name,'room',rm.room_number,'balanceCents',case when x.payment_status='paid' then 0 else x.total_cents end) order by x.check_out),'[]'::jsonb)
    into v_departures from public.reservations x join public.guests g on g.id=x.guest_id join public.rooms rm on rm.id=x.room_id
    where x.check_out=(now() at time zone 'Asia/Manila')::date and x.status='checked_in';
  select jsonb_build_object(
    'available',count(*) filter(where r.status='available'),
    'occupied',count(*) filter(where r.status='occupied'),
    'cleaning',count(*) filter(where r.status='cleaning'),
    'outOfService',count(*) filter(where r.status='out_of_service'),
    'total',count(*)
  ) into v_counts from public.rooms r where r.active;
  return jsonb_build_object('rooms',v_rooms,'arrivals',v_arrivals,'departures',v_departures,'counts',v_counts,'asOf',now());
end $$;

alter table public.staff_profiles enable row level security;
alter table public.api_idempotency enable row level security;
alter table public.guests enable row level security;
alter table public.guest_documents enable row level security;
alter table public.reference_countries enable row level security;
alter table public.reference_nationalities enable row level security;
alter table public.reference_regions enable row level security;
alter table public.reference_cities enable row level security;
alter table public.reference_postal_codes enable row level security;
alter table public.rooms enable row level security;
alter table public.reservations enable row level security;
alter table public.services enable row level security;
alter table public.service_requests enable row level security;
alter table public.payments enable row level security;
alter table public.payment_allocations enable row level security;
alter table public.paymongo_events enable row level security;
alter table public.room_transfers enable row level security;
alter table public.audit_events enable row level security;

create policy "staff read own profile" on public.staff_profiles for select to authenticated using (id=auth.uid());
create policy "staff read guests" on public.guests for select to authenticated
  using (exists(select 1 from public.staff_profiles p where p.id=auth.uid() and p.active));
create policy "staff read rooms" on public.rooms for select to authenticated
  using (exists(select 1 from public.staff_profiles p where p.id=auth.uid() and p.active));
create policy "staff read reservations" on public.reservations for select to authenticated
  using (exists(select 1 from public.staff_profiles p where p.id=auth.uid() and p.active));
create policy "staff read services" on public.services for select to authenticated
  using (exists(select 1 from public.staff_profiles p where p.id=auth.uid() and p.active));

revoke all on all tables in schema public from anon, authenticated;
revoke all on all functions in schema public from public, anon, authenticated;
grant all on all tables in schema public to service_role;
grant usage,select on all sequences in schema public to service_role;
grant select on public.staff_profiles,public.guests,public.rooms,public.reservations,public.services to authenticated;
grant execute on function public.room_availability(date,date) to service_role;
grant execute on function public.create_guest(jsonb,text,text,uuid,text,text,bigint,text,text,bigint) to service_role;
grant execute on function public.create_reservation(text,integer,date,date,integer,integer,integer,integer,text,text,uuid) to service_role;
grant execute on function public.add_service_requests(text,jsonb,text,text,uuid) to service_role;
grant execute on function public.remove_service_request(text,text,uuid) to service_role;
grant execute on function public.payment_quote(text,boolean) to service_role;
grant execute on function public.record_cash_payment(text,integer,text,uuid,boolean) to service_role;
grant execute on function public.complete_paymongo_payment(text,text,text) to service_role;
grant execute on function public.record_paymongo_event(text,jsonb) to service_role;
grant execute on function public.check_in_reservation(text,uuid) to service_role;
grant execute on function public.check_out_reservation(text,uuid) to service_role;
grant execute on function public.transfer_reservation_room(text,integer,text,uuid) to service_role;
grant execute on function public.extend_reservation(text,integer,text,uuid) to service_role;
grant execute on function public.cancel_reservation(text,text,uuid) to service_role;
grant execute on function public.front_desk_dashboard() to service_role;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('guest-documents','guest-documents',false,5242880,array['image/jpeg','image/png'])
on conflict(id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png'];
