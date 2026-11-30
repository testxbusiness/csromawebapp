begin;

create or replace function private.validate_advent_card_team_path()
returns trigger
language plpgsql
security invoker
set search_path = pg_catalog, public, private
as $$
declare
  expected_team_code text;
begin
  select eligible.team_code
    into expected_team_code
  from public.advent_campaigns campaign
  join public.advent_eligible_teams eligible on eligible.team_id = campaign.team_id
  where campaign.id = new.campaign_id;

  if expected_team_code is null then
    raise exception 'La card deve appartenere a una campagna PVA valida.'
      using errcode = '23514';
  end if;

  if split_part(new.storage_path, '/', 1) <> expected_team_code then
    raise exception 'Il path della card deve iniziare con il codice della squadra della campagna (%).', expected_team_code
      using errcode = '23514';
  end if;

  return new;
end;
$$;

revoke all on function private.validate_advent_card_team_path() from public, anon, authenticated;

create trigger advent_cards_validate_team_path
  before insert or update of campaign_id, storage_path on public.advent_cards
  for each row execute function private.validate_advent_card_team_path();

commit;
