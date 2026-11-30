import { NextRequest } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { AccountContextError } from '@/server/auth/require-account-context'
import { requireGlobalRole } from '@/server/auth/require-global-role'
import { noStoreJson } from '@/server/http/no-store'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    await requireGlobalRole(supabase, 'admin')
    const body = await request.json().catch(() => null) as { teamId?: unknown; confirm?: unknown } | null
    if (!body || typeof body.teamId !== 'string' || !UUID_PATTERN.test(body.teamId) || body.confirm !== true) {
      return noStoreJson({ error: 'Conferma di pubblicazione non valida.' }, 400)
    }

    const { data: eligibleTeam, error: teamError } = await supabase
      .from('advent_eligible_teams')
      .select('team_id')
      .eq('team_id', body.teamId)
      .maybeSingle()
    if (teamError) throw teamError
    if (!eligibleTeam) return noStoreJson({ error: 'Squadra Avvento non valida.' }, 404)

    const { data: campaign, error: campaignError } = await supabase
      .from('advent_campaigns')
      .select('id, status')
      .eq('team_id', eligibleTeam.team_id)
      .eq('campaign_year', 2026)
      .maybeSingle()
    if (campaignError) throw campaignError
    if (!campaign) return noStoreJson({ error: 'Campagna 2026 non configurata per questa squadra.' }, 404)
    if (campaign.status === 'published') return noStoreJson({ error: 'Il calendario risulta già pubblicato.' }, 409)
    if (campaign.status !== 'draft') return noStoreJson({ error: 'Questa campagna non può essere pubblicata.' }, 409)

    // The database publish trigger is the final authority: in the same write
    // it verifies 24 registered card objects exist in the private bucket.
    const { data: published, error: publishError } = await createAdminClient()
      .from('advent_campaigns')
      .update({ status: 'published' })
      .eq('id', campaign.id)
      .eq('status', 'draft')
      .select('id, status, published_at')
      .maybeSingle()

    if (publishError) {
      if (publishError.code === '23514') {
        return noStoreJson({ error: 'Per pubblicare servono tutte le 24 immagini registrate e presenti nello Storage.' }, 409)
      }
      console.error('Admin Advent publish failed:', publishError)
      return noStoreJson({ error: 'Impossibile pubblicare il calendario.' }, 500)
    }
    if (!published) return noStoreJson({ error: 'Lo stato del calendario è cambiato. Aggiorna la pagina.' }, 409)

    return noStoreJson({ campaign: published })
  } catch (error) {
    if (error instanceof AccountContextError) return noStoreJson({ error: error.message }, error.status)
    console.error('Admin Advent publish failed:', error)
    return noStoreJson({ error: 'Impossibile pubblicare il calendario.' }, 500)
  }
}
