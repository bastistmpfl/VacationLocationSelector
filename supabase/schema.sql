-- Datenbank für "Wohin?". Einmal komplett im Supabase SQL Editor ausführen.
-- Voraussetzung: Authentication > Sign In / Providers > "Allow anonymous sign-ins" ist aktiv.

-- ---------- Tabellen ----------

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  -- Geheimer Teil des Einladungslinks. Wer ihn kennt, darf beitreten.
  invite_code text not null unique default left(replace(gen_random_uuid()::text, '-', ''), 20),
  name text not null check (char_length(btrim(name)) between 1 and 80),
  date_from date,
  date_to date,
  travelers int not null check (travelers between 1 and 100),
  voting_deadline timestamptz,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  check (date_to >= date_from)
);

create table public.members (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 40),
  joined_at timestamptz not null default now(),
  unique (group_id, user_id)
);
create unique index members_name_per_group on public.members (group_id, lower(name));
create index members_user on public.members (user_id);

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  created_by uuid references public.members (id) on delete set null,
  title text not null check (char_length(btrim(title)) between 1 and 120),
  -- Nur http(s), damit niemand javascript:-Links einschleusen kann.
  url text check (url ~* '^https?://' and char_length(url) <= 2000),
  image_url text check (image_url ~* '^https?://' and char_length(image_url) <= 2000),
  place text check (char_length(place) <= 120),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180),
  total_price numeric(10, 2) check (total_price >= 0),
  bedrooms int check (bedrooms between 0 and 99),
  beds int check (beds between 0 and 99),
  baths int check (baths between 0 and 99),
  rating numeric(3, 1) check (rating between 0 and rating_scale),
  rating_scale int not null default 5 check (rating_scale in (5, 10)),
  amenities text[] not null default '{}' check (cardinality(amenities) <= 20),
  notes text check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  unique (id, group_id)
);
create index locations_group on public.locations (group_id);

create table public.votes (
  location_id uuid not null,
  member_id uuid not null references public.members (id) on delete cascade,
  group_id uuid not null,
  value smallint not null check (value in (-1, 0, 1)),
  primary key (location_id, member_id),
  foreign key (location_id, group_id) references public.locations (id, group_id) on delete cascade
);
create index votes_group on public.votes (group_id);
create index votes_member on public.votes (member_id);

create table public.comments (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null,
  member_id uuid not null references public.members (id) on delete cascade,
  group_id uuid not null,
  body text not null check (char_length(btrim(body)) between 1 and 1000),
  created_at timestamptz not null default now(),
  foreign key (location_id, group_id) references public.locations (id, group_id) on delete cascade
);
create index comments_group on public.comments (group_id);
create index comments_location on public.comments (location_id);
create index comments_member on public.comments (member_id);

-- ---------- Hilfsfunktionen für die Zugriffsregeln ----------
-- "security definer", damit die Regel auf members sich nicht selbst aufruft.

create function public.my_member_id(p_group uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.members where group_id = p_group and user_id = (select auth.uid());
$$;

create function public.is_group_owner(p_group uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.groups where id = p_group and created_by = (select auth.uid())
  );
$$;

create function public.voting_open(p_group uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.groups
    where id = p_group and (voting_deadline is null or voting_deadline > now())
  );
$$;

-- ---------- Gruppe erstellen, ansehen, beitreten ----------

create function public.create_group(
  p_name text, p_member_name text, p_travelers int,
  p_date_from date default null, p_date_to date default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_group uuid;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  insert into public.groups (name, travelers, date_from, date_to, created_by)
  values (btrim(p_name), p_travelers, p_date_from, p_date_to, v_user)
  returning id into v_group;
  insert into public.members (group_id, user_id, name)
  values (v_group, v_user, btrim(p_member_name));
  return v_group;
end;
$$;

-- Was Eingeladene vor dem Beitritt sehen. member_of ist gesetzt, wenn man schon dabei ist.
create function public.group_preview(p_code text)
returns table (name text, date_from date, date_to date, member_count bigint, member_of uuid)
language sql stable security definer set search_path = '' as $$
  select g.name, g.date_from, g.date_to,
    (select count(*) from public.members m where m.group_id = g.id),
    (select m.group_id from public.members m
      where m.group_id = g.id and m.user_id = (select auth.uid()))
  from public.groups g where g.invite_code = p_code;
$$;

create function public.join_group(p_code text, p_member_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := auth.uid();
  v_group uuid;
begin
  if v_user is null then raise exception 'not signed in'; end if;
  select id into v_group from public.groups where invite_code = p_code;
  if v_group is null then raise exception 'invite not found'; end if;
  insert into public.members (group_id, user_id, name)
  values (v_group, v_user, btrim(p_member_name))
  on conflict (group_id, user_id) do nothing;
  return v_group;
end;
$$;

-- ---------- Rechte ----------

revoke all on public.groups, public.members, public.locations, public.votes, public.comments
  from anon, authenticated;

grant select on public.groups, public.members, public.locations, public.votes, public.comments
  to authenticated;
grant update (name, date_from, date_to, travelers, voting_deadline) on public.groups to authenticated;
grant delete on public.groups, public.members, public.locations, public.votes, public.comments
  to authenticated;
grant insert (group_id, created_by, title, url, image_url, place, lat, lng, total_price,
  bedrooms, beds, baths, rating, rating_scale, amenities, notes) on public.locations to authenticated;
grant update (title, url, image_url, place, lat, lng, total_price,
  bedrooms, beds, baths, rating, rating_scale, amenities, notes) on public.locations to authenticated;
grant insert, update on public.votes to authenticated;
grant insert (location_id, member_id, group_id, body) on public.comments to authenticated;

revoke execute on function
  public.my_member_id(uuid), public.is_group_owner(uuid), public.voting_open(uuid),
  public.create_group(text, text, int, date, date),
  public.group_preview(text), public.join_group(text, text)
  from public, anon;
grant execute on function
  public.my_member_id(uuid), public.is_group_owner(uuid), public.voting_open(uuid),
  public.create_group(text, text, int, date, date),
  public.group_preview(text), public.join_group(text, text)
  to authenticated;

alter table public.groups enable row level security;
alter table public.members enable row level security;
alter table public.locations enable row level security;
alter table public.votes enable row level security;
alter table public.comments enable row level security;

create policy "Mitglieder sehen ihre Gruppe" on public.groups for select to authenticated
  using (public.my_member_id(id) is not null);
create policy "Ersteller ändert Gruppe" on public.groups for update to authenticated
  using (created_by = (select auth.uid())) with check (created_by = (select auth.uid()));
create policy "Ersteller löscht Gruppe" on public.groups for delete to authenticated
  using (created_by = (select auth.uid()));

create policy "Mitglieder sehen Mitglieder" on public.members for select to authenticated
  using (public.my_member_id(group_id) is not null);
create policy "Ersteller entfernt andere Mitglieder" on public.members for delete to authenticated
  using (public.is_group_owner(group_id) and user_id <> (select auth.uid()));

create policy "Mitglieder sehen Locations" on public.locations for select to authenticated
  using (public.my_member_id(group_id) is not null);
create policy "Mitglieder fügen Locations hinzu" on public.locations for insert to authenticated
  with check (created_by = public.my_member_id(group_id));
create policy "Eigene Locations ändern" on public.locations for update to authenticated
  using (created_by = public.my_member_id(group_id) or public.is_group_owner(group_id));
create policy "Eigene Locations löschen" on public.locations for delete to authenticated
  using (created_by = public.my_member_id(group_id) or public.is_group_owner(group_id));

create policy "Mitglieder sehen Stimmen" on public.votes for select to authenticated
  using (public.my_member_id(group_id) is not null);
create policy "Eigene Stimme abgeben" on public.votes for insert to authenticated
  with check (member_id = public.my_member_id(group_id) and public.voting_open(group_id));
create policy "Eigene Stimme ändern" on public.votes for update to authenticated
  using (member_id = public.my_member_id(group_id) and public.voting_open(group_id))
  with check (member_id = public.my_member_id(group_id) and public.voting_open(group_id));
create policy "Eigene Stimme zurückziehen" on public.votes for delete to authenticated
  using (member_id = public.my_member_id(group_id) and public.voting_open(group_id));

create policy "Mitglieder sehen Kommentare" on public.comments for select to authenticated
  using (public.my_member_id(group_id) is not null);
create policy "Mitglieder kommentieren" on public.comments for insert to authenticated
  with check (member_id = public.my_member_id(group_id));
create policy "Eigene Kommentare löschen" on public.comments for delete to authenticated
  using (member_id = public.my_member_id(group_id));

-- ---------- Live-Aktualisierung ----------

alter publication supabase_realtime add table
  public.groups, public.members, public.locations, public.votes, public.comments;
