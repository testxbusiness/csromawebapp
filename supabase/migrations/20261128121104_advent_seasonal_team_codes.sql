begin;

-- Keep old local PVA1/PVA2 rows valid while allowing the 2026/27 team codes.
alter table public.advent_eligible_teams
  drop constraint if exists advent_eligible_teams_code_check;

alter table public.advent_eligible_teams
  add constraint advent_eligible_teams_code_check
  check (team_code in ('PVA1', 'PVA2', 'PVA1-2627', 'PVA2-2627'));

-- The update policy is also used by Storage upserts. Match the canonical path
-- shape here and keep the actual team restriction in the eligible-team join.
drop policy if exists advent_cards_admin_update_draft on storage.objects;

create policy advent_cards_admin_update_draft
  on storage.objects
  for update to authenticated
  using (
    bucket_id = 'advent-cards'
    and (select private.is_admin())
    and (
      exists (
        select 1
        from public.advent_cards card
        join public.advent_campaigns campaign on campaign.id = card.campaign_id
        where card.storage_path = storage.objects.name
          and campaign.campaign_year = 2026
          and campaign.status = 'draft'
      )
      or (
        storage.objects.name ~* '^[^/]+/2026/(0?[1-9]|1[0-9]|2[0-4])\.(png|jpe?g|webp)$'
        and not exists (
          select 1 from public.advent_cards card
          where card.storage_path = storage.objects.name
        )
        and exists (
          select 1
          from public.advent_eligible_teams eligible
          join public.advent_campaigns campaign on campaign.team_id = eligible.team_id
          where campaign.campaign_year = 2026
            and campaign.status = 'draft'
            and storage.objects.name like eligible.team_code || '/2026/%'
        )
      )
    )
  )
  with check (
    bucket_id = 'advent-cards'
    and (select private.is_admin())
    and (
      exists (
        select 1
        from public.advent_cards card
        join public.advent_campaigns campaign on campaign.id = card.campaign_id
        where card.storage_path = storage.objects.name
          and campaign.campaign_year = 2026
          and campaign.status = 'draft'
      )
      or (
        storage.objects.name ~* '^[^/]+/2026/(0?[1-9]|1[0-9]|2[0-4])\.(png|jpe?g|webp)$'
        and not exists (
          select 1 from public.advent_cards card
          where card.storage_path = storage.objects.name
        )
        and exists (
          select 1
          from public.advent_eligible_teams eligible
          join public.advent_campaigns campaign on campaign.team_id = eligible.team_id
          where campaign.campaign_year = 2026
            and campaign.status = 'draft'
            and storage.objects.name like eligible.team_code || '/2026/%'
        )
      )
    )
  );

commit;
