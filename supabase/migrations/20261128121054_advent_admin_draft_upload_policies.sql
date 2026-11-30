begin;

-- Admins may preview every Advent image, while mutations are limited to the
-- two allowlisted 2026 campaigns and stop once a campaign is published.
drop policy if exists advent_cards_admin_manage on storage.objects;
drop policy if exists advent_cards_admin_read on storage.objects;
drop policy if exists advent_cards_admin_insert_draft on storage.objects;
drop policy if exists advent_cards_admin_update_draft on storage.objects;

create policy advent_cards_admin_read
  on storage.objects
  for select to authenticated
  using (
    bucket_id = 'advent-cards'
    and (select private.is_admin())
  );

create policy advent_cards_admin_insert_draft
  on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'advent-cards'
    and (select private.is_admin())
    and exists (
      select 1
      from public.advent_eligible_teams eligible
      join public.advent_campaigns campaign on campaign.team_id = eligible.team_id
      where campaign.campaign_year = 2026
        and campaign.status = 'draft'
        and storage.objects.name ~* (
          '^' || eligible.team_code || '/2026/(0?[1-9]|1[0-9]|2[0-4])\.(png|jpe?g|webp)$'
        )
    )
  );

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
          where campaign.campaign_year = 2026 and campaign.status = 'draft'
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
          where campaign.campaign_year = 2026 and campaign.status = 'draft'
            and storage.objects.name like eligible.team_code || '/2026/%'
        )
      )
    )
  );

comment on policy advent_cards_admin_insert_draft on storage.objects is
  'Consente agli admin solo upload di nuove card con path canonico per le squadre PVA autorizzate 2026 ancora in bozza.';
comment on policy advent_cards_admin_update_draft on storage.objects is
  'Consente agli admin di sostituire oggetti registrati o riprendere upload canonici non registrati solo mentre la campagna 2026 è in bozza.';

commit;
