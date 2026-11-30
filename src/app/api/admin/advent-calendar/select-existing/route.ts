import { NextRequest } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { AccountContextError } from '@/server/auth/require-account-context'
import { requireGlobalRole } from '@/server/auth/require-global-role'
import { noStoreJson } from '@/server/http/no-store'
import { isAdventStoragePathForTeam, isAdventTeamCode } from '@/lib/advent-calendar/teams'

type SelectionBody = { teamId?: unknown; day?: unknown; storagePath?: unknown }
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request: NextRequest) {
  try {
    const sessionClient = await createClient()
    await requireGlobalRole(sessionClient, 'admin')

    const body = await request.json().catch(() => null) as SelectionBody | null
    if (!body || typeof body.teamId !== 'string' || !UUID_PATTERN.test(body.teamId)
      || !Number.isInteger(body.day) || (body.day as number) < 1 || (body.day as number) > 24
      || typeof body.storagePath !== 'string') {
      return noStoreJson({ error: 'Selezione immagine non valida.' }, 400)
    }

    const { data: eligibleTeam, error: teamError } = await sessionClient
      .from('advent_eligible_teams')
      .select('team_id, team_code')
      .eq('team_id', body.teamId)
      .maybeSingle()
    if (teamError) throw teamError
    if (!eligibleTeam) return noStoreJson({ error: 'Squadra Avvento non valida.' }, 404)

    if (!isAdventTeamCode(eligibleTeam.team_code)
      || !isAdventStoragePathForTeam(eligibleTeam.team_code, body.storagePath)) {
      return noStoreJson({ error: 'L’immagine selezionata non appartiene alla cartella della squadra.' }, 400)
    }

    const code = eligibleTeam.team_code

    const { data: campaign, error: campaignError } = await sessionClient
      .from('advent_campaigns')
      .select('id, status')
      .eq('team_id', eligibleTeam.team_id)
      .eq('campaign_year', 2026)
      .maybeSingle()
    if (campaignError) throw campaignError
    if (!campaign) return noStoreJson({ error: 'Campagna 2026 non configurata per questa squadra.' }, 404)
    if (campaign.status !== 'draft') return noStoreJson({ error: 'Le immagini si possono modificare solo in bozza.' }, 409)

    const day = body.day as number
    const { data: cards, error: cardsError } = await sessionClient
      .from('advent_cards')
      .select('day_number, storage_path')
      .eq('campaign_id', campaign.id)
    if (cardsError) throw cardsError
    const assignedToAnotherDay = (cards ?? []).find((card) => card.storage_path === body.storagePath && card.day_number !== day)
    if (assignedToAnotherDay) return noStoreJson({ error: `Questa immagine è già associata al giorno ${assignedToAnotherDay.day_number}.` }, 409)

    const adminClient = createAdminClient()
    const extension = body.storagePath.split('.').pop()?.toLowerCase()
    const targetPath = `${code}/2026/${String(day).padStart(2, '0')}.${extension}`
    const assignedTargetElsewhere = (cards ?? []).find((card) => card.storage_path === targetPath && card.day_number !== day)
    if (assignedTargetElsewhere) return noStoreJson({ error: `Il percorso canonico è già associato al giorno ${assignedTargetElsewhere.day_number}.` }, 409)

    const { error: existenceError } = await adminClient.storage.from('advent-cards').createSignedUrl(body.storagePath, 30)
    if (existenceError) return noStoreJson({ error: 'L’immagine selezionata non è più disponibile nello Storage.' }, 404)

    if (body.storagePath !== targetPath) {
      const { error: copyError } = await adminClient.storage.from('advent-cards').copy(body.storagePath, targetPath)
      if (copyError) {
        console.error('Advent image copy failed:', copyError)
        return noStoreJson({ error: 'Impossibile associare l’immagine selezionata.' }, 500)
      }
    }

    const { error: saveError } = await adminClient.from('advent_cards').upsert({
      campaign_id: campaign.id,
      day_number: day,
      storage_path: targetPath,
    }, { onConflict: 'campaign_id,day_number' })
    if (saveError) {
      console.error('Advent image registration failed:', saveError)
      return noStoreJson({ error: 'Immagine copiata, ma impossibile associarla alla casella.' }, 500)
    }

    return noStoreJson({ selected: { day, storagePath: targetPath } })
  } catch (error) {
    if (error instanceof AccountContextError) return noStoreJson({ error: error.message }, error.status)
    console.error('Advent existing image selection failed:', error)
    return noStoreJson({ error: 'Impossibile selezionare l’immagine.' }, 500)
  }
}
