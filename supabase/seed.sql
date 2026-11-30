-- Local development seed for the 2026 Advent calendars.
-- Team IDs are resolved by stable team code so this seed is portable within
-- local resets and does not embed environment-generated UUIDs.

insert into public.advent_eligible_teams (team_code, team_id)
select team.code, team.id
from public.teams team
where team.code in ('PVA1-2627', 'PVA2-2627')
   or (
     team.code in ('PVA1', 'PVA2')
     and not exists (
       select 1 from public.teams seasonal
       where seasonal.code = team.code || '-2627'
     )
   )
on conflict (team_code) do nothing;

insert into public.advent_campaigns (team_id, campaign_year, status)
select eligible.team_id, 2026, 'draft'
from public.advent_eligible_teams eligible
on conflict (team_id, campaign_year) do nothing;

with existing_objects as (
  select
    campaign.id as campaign_id,
    object.name as storage_path,
    (matched.path_parts)[2]::smallint as day_number
  from storage.objects object
  join public.advent_eligible_teams eligible
    on split_part(object.name, '/', 1) = eligible.team_code
  join public.advent_campaigns campaign
    on campaign.team_id = eligible.team_id
   and campaign.campaign_year = 2026
   and campaign.status = 'draft'
  cross join lateral (
    select regexp_match(
      object.name,
      '^([^/]+)/[^/]+/(0?[1-9]|1[0-9]|2[0-4])\.(png|jpe?g|webp)$',
      'i'
    ) as path_parts
  ) matched
  where object.bucket_id = 'advent-cards'
    and matched.path_parts is not null
)
insert into public.advent_cards (campaign_id, day_number, storage_path)
select campaign_id, day_number, storage_path
from existing_objects
on conflict (campaign_id, day_number) do nothing;
