begin;

create or replace function public.record_advent_opening(
  p_campaign_id uuid,
  p_day_number smallint,
  p_subject_profile_id uuid,
  p_opened_by_auth_user_id uuid
)
returns table (
  opening_id uuid,
  opened_at timestamptz,
  inserted boolean
)
language plpgsql
security invoker
set search_path = pg_catalog, public, storage, private
as $$
declare
  existing_opening_id uuid;
  existing_opened_at timestamptz;
begin
  -- A retry returns the first record, even if the campaign was later archived.
  select opening.id, opening.opened_at
    into existing_opening_id, existing_opened_at
  from public.advent_openings opening
  where opening.campaign_id = p_campaign_id
    and opening.day_number = p_day_number
    and opening.subject_profile_id = p_subject_profile_id;

  if found then
    return query select existing_opening_id, existing_opened_at, false;
    return;
  end if;

  if not exists (
    select 1
    from public.advent_campaigns campaign
    join public.advent_cards card
      on card.campaign_id = campaign.id
     and card.day_number = p_day_number
    join storage.objects object
      on object.bucket_id = 'advent-cards'
     and object.name = card.storage_path
    where campaign.id = p_campaign_id
      and campaign.status = 'published'
      and p_day_number <= private.advent_unlocked_through(campaign.campaign_year)
  ) then
    raise exception 'La card non è disponibile.'
      using errcode = '42501';
  end if;

  insert into public.advent_openings as inserted_opening (
    campaign_id,
    day_number,
    subject_profile_id,
    opened_by_auth_user_id
  ) values (
    p_campaign_id,
    p_day_number,
    p_subject_profile_id,
    p_opened_by_auth_user_id
  )
  on conflict (campaign_id, day_number, subject_profile_id) do nothing
  returning inserted_opening.id, inserted_opening.opened_at
    into existing_opening_id, existing_opened_at;

  if existing_opening_id is not null then
    return query select existing_opening_id, existing_opened_at, true;
    return;
  end if;

  -- A concurrent request may have inserted after the first lookup.
  select opening.id, opening.opened_at
    into existing_opening_id, existing_opened_at
  from public.advent_openings opening
  where opening.campaign_id = p_campaign_id
    and opening.day_number = p_day_number
    and opening.subject_profile_id = p_subject_profile_id;

  if not found then
    raise exception 'Impossibile registrare l’apertura.';
  end if;

  return query select existing_opening_id, existing_opened_at, false;
end;
$$;

revoke all on function public.record_advent_opening(uuid, smallint, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.record_advent_opening(uuid, smallint, uuid, uuid)
  to service_role;

comment on function public.record_advent_opening(uuid, smallint, uuid, uuid) is
  'Server-only, idempotent opening write. The caller must authorize account, subject and team before invoking it.';

commit;
