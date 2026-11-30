begin;

-- Canonical allowlist: this keeps the feature limited to the two amateur teams
-- without baking environment-specific team UUIDs into a migration.
create table public.advent_eligible_teams (
  team_code text primary key
    constraint advent_eligible_teams_code_check
    check (team_code in ('PVA1', 'PVA2', 'PVA1-2627', 'PVA2-2627')),
  team_id uuid not null unique
    references public.teams (id) on delete restrict,
  created_at timestamptz not null default now()
);

create table public.advent_campaigns (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null
    references public.advent_eligible_teams (team_id) on delete restrict,
  campaign_year smallint not null
    constraint advent_campaigns_year_check
    check (campaign_year between 2026 and 2099),
  status text not null default 'draft'
    constraint advent_campaigns_status_check
    check (status in ('draft', 'published', 'archived')),
  created_by_auth_user_id uuid
    references auth.users (id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint advent_campaigns_team_year_unique unique (team_id, campaign_year),
  constraint advent_campaigns_publish_timestamp_check check (
    (status = 'draft' and published_at is null)
    or (status in ('published', 'archived') and published_at is not null)
  )
);

create table public.advent_cards (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null
    references public.advent_campaigns (id) on delete restrict,
  day_number smallint not null
    constraint advent_cards_day_check check (day_number between 1 and 24),
  storage_path text not null
    constraint advent_cards_storage_path_check check (
      length(storage_path) between 1 and 512
      and storage_path !~ '(^/|(^|/)\.\.?(/|$))'
      and storage_path ~* '\.(png|jpe?g|webp)$'
    ),
  alt_text text,
  created_by_auth_user_id uuid
    references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint advent_cards_campaign_day_unique unique (campaign_id, day_number),
  constraint advent_cards_storage_path_unique unique (storage_path),
  constraint advent_cards_campaign_day_id_unique unique (campaign_id, day_number, id)
);

create table public.advent_openings (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null,
  day_number smallint not null,
  subject_profile_id uuid not null
    references public.profiles (id) on delete restrict,
  opened_by_auth_user_id uuid not null,
  opened_at timestamptz not null default now(),
  constraint advent_openings_existing_card_fkey
    foreign key (campaign_id, day_number)
    references public.advent_cards (campaign_id, day_number) on delete restrict,
  constraint advent_openings_once_per_subject_unique
    unique (campaign_id, day_number, subject_profile_id)
);

create index advent_openings_campaign_day_idx
  on public.advent_openings (campaign_id, day_number);
create index advent_openings_subject_campaign_idx
  on public.advent_openings (subject_profile_id, campaign_id);

alter table public.advent_eligible_teams enable row level security;
alter table public.advent_campaigns enable row level security;
alter table public.advent_cards enable row level security;
alter table public.advent_openings enable row level security;

revoke all on table public.advent_eligible_teams from anon, authenticated;
revoke all on table public.advent_campaigns from anon, authenticated;
revoke all on table public.advent_cards from anon, authenticated;
revoke all on table public.advent_openings from anon, authenticated;
grant select on table public.advent_eligible_teams to authenticated;
grant select on table public.advent_campaigns to authenticated;
grant select on table public.advent_cards to authenticated;
grant select on table public.advent_openings to authenticated;
grant all on table public.advent_eligible_teams to service_role;
grant all on table public.advent_campaigns to service_role;
grant all on table public.advent_cards to service_role;
grant all on table public.advent_openings to service_role;

create or replace function private.advent_unlocked_through(p_campaign_year integer)
returns smallint
language sql
stable
strict
set search_path = pg_catalog
as $$
  select case
    when local_date < make_date(p_campaign_year, 12, 1) then 0::smallint
    when local_date >= make_date(p_campaign_year, 12, 25) then 24::smallint
    else extract(day from local_date)::smallint
  end
  from (select (now() at time zone 'Europe/Rome')::date as local_date) as current_day
$$;

revoke all on function private.advent_unlocked_through(integer) from public, anon;
grant execute on function private.advent_unlocked_through(integer) to authenticated, service_role;

create policy advent_eligible_teams_read
  on public.advent_eligible_teams
  for select to authenticated
  using (
    (select private.is_admin())
    or (select private.is_in_same_team(team_id))
  );

create policy advent_campaigns_read
  on public.advent_campaigns
  for select to authenticated
  using (
    (select private.is_admin())
    or (
      status = 'published'
      and (select private.is_in_same_team(team_id))
    )
  );

create policy advent_cards_read
  on public.advent_cards
  for select to authenticated
  using (
    (select private.is_admin())
    or exists (
      select 1
      from public.advent_campaigns campaign
      where campaign.id = advent_cards.campaign_id
        and campaign.status = 'published'
        and (select private.is_in_same_team(campaign.team_id))
        and advent_cards.day_number <= (select private.advent_unlocked_through(campaign.campaign_year))
    )
  );

create policy advent_openings_read
  on public.advent_openings
  for select to authenticated
  using (
    (select private.is_admin())
    or subject_profile_id = (select private.current_profile_id())
  );

-- Openings are append-only. The authenticated application route validates the
-- subject/team/date before writing with its server-only service client.

create or replace function private.validate_advent_campaign_publish()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, storage, private
as $$
declare
  stored_card_count integer;
begin
  if new.status = 'published'
     and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    select count(*)
      into stored_card_count
    from public.advent_cards card
    join storage.objects object
      on object.bucket_id = 'advent-cards'
     and object.name = card.storage_path
    where card.campaign_id = new.id;

    if stored_card_count <> 24 then
      raise exception 'Il calendario deve avere 24 immagini presenti nel bucket privato prima della pubblicazione.'
        using errcode = '23514';
    end if;

    new.published_at := coalesce(new.published_at, statement_timestamp());
  elsif new.status = 'draft' then
    new.published_at := null;
  end if;

  return new;
end;
$$;

revoke all on function private.validate_advent_campaign_publish() from public, anon, authenticated;

create trigger advent_campaigns_validate_publish
  before insert or update of status on public.advent_campaigns
  for each row execute function private.validate_advent_campaign_publish();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'advent-cards',
  'advent-cards',
  false,
  10485760,
  array['image/png', 'image/jpeg', 'image/webp']::text[]
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists advent_cards_admin_manage on storage.objects;
create policy advent_cards_admin_manage
  on storage.objects
  for all to authenticated
  using (bucket_id = 'advent-cards' and (select private.is_admin()))
  with check (bucket_id = 'advent-cards' and (select private.is_admin()));

drop policy if exists advent_cards_member_read_unlocked on storage.objects;
create policy advent_cards_member_read_unlocked
  on storage.objects
  for select to authenticated
  using (
    bucket_id = 'advent-cards'
    and exists (
      select 1
      from public.advent_cards card
      join public.advent_campaigns campaign on campaign.id = card.campaign_id
      where card.storage_path = storage.objects.name
        and campaign.status = 'published'
        and (select private.is_in_same_team(campaign.team_id))
        and card.day_number <= (select private.advent_unlocked_through(campaign.campaign_year))
    )
  );

comment on table public.advent_eligible_teams is
  'Allowlist dei soli team PVA1/PVA2 legacy o stagione 2026/27; gli UUID restano specifici dell ambiente.';
comment on table public.advent_campaigns is
  'Calendari Avvento annuali, uno per ciascun team ammesso.';
comment on table public.advent_cards is
  'Riferimenti alle immagini complete conservate nel bucket privato advent-cards.';
comment on table public.advent_openings is
  'Registro append-only delle aperture, idempotente per campagna/giorno/atleta.';

commit;
