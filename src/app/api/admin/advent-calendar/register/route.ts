import { NextRequest } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { AccountContextError } from '@/server/auth/require-account-context'
import { requireGlobalRole } from '@/server/auth/require-global-role'
import { noStoreJson } from '@/server/http/no-store'

type RegistrationEntry = { day?: unknown; storagePath?: unknown }
type RegistrationBody = { teamId?: unknown; entries?: unknown }
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()
    await requireGlobalRole(supabase, 'admin')
    const body = await request.json().catch(() => null) as RegistrationBody | null
    if (!body || typeof body.teamId !== 'string' || !UUID_PATTERN.test(body.teamId)
      || !Array.isArray(body.entries) || body.entries.length < 1 || body.entries.length > 24) {
      return noStoreJson({ error: 'Dati di caricamento non validi.' }, 400)
    }

    const entries = body.entries as RegistrationEntry[]
    const seenDays = new Set<number>()
    for (const entry of entries) {
      if (!Number.isInteger(entry.day) || (entry.day as number) < 1 || (entry.day as number) > 24
        || typeof entry.storagePath !== 'string' || entry.storagePath.length > 512) {
        return noStoreJson({ error: 'Abbinamento giorno/immagine non valido.' }, 400)
      }
      const day = entry.day as number
      if (seenDays.has(day)) return noStoreJson({ error: `Il giorno ${day} è abbinato più volte.` }, 400)
      seenDays.add(day)
    }

    const { data: eligibleTeam, error: eligibleTeamError } = await supabase
      .from('advent_eligible_teams')
      .select('team_id, team_code')
      .eq('team_id', body.teamId)
      .maybeSingle()
    if (eligibleTeamError) throw eligibleTeamError
    if (!eligibleTeam) return noStoreJson({ error: 'Squadra Avvento non valida.' }, 404)

    const { data: campaign, error: campaignError } = await supabase
      .from('advent_campaigns')
      .select('id, status')
      .eq('team_id', eligibleTeam.team_id)
      .eq('campaign_year', 2026)
      .maybeSingle()
    if (campaignError) throw campaignError
    if (!campaign) return noStoreJson({ error: 'Campagna 2026 non configurata per questa squadra.' }, 404)
    if (campaign.status !== 'draft') return noStoreJson({ error: 'Le immagini non si possono modificare dopo la pubblicazione.' }, 409)

    const { data: currentCards, error: currentCardsError } = await supabase
      .from('advent_cards')
      .select('day_number, storage_path')
      .eq('campaign_id', campaign.id)
    if (currentCardsError) throw currentCardsError
    const existingPaths = new Map((currentCards ?? []).map((card) => [card.day_number, card.storage_path]))

    const validated = entries.map((entry) => {
      const day = entry.day as number
      const storagePath = entry.storagePath as string
      const existingPath = existingPaths.get(day)
      const expectedNewPath = new RegExp(`^${eligibleTeam.team_code}/2026/${String(day).padStart(2, '0')}\\.(png|jpe?g|webp)$`, 'i')
      const pathMatches = existingPath ? storagePath === existingPath : expectedNewPath.test(storagePath)
      return { day, storagePath, pathMatches }
    })
    const invalidPath = validated.find((entry) => !entry.pathMatches)
    if (invalidPath) return noStoreJson({ error: `Percorso immagine non valido per il giorno ${invalidPath.day}.` }, 400)

    // Confirm each object exists before writing its database reference. This
    // keeps failed Storage uploads from appearing as complete calendar cells.
    const adminClient = createAdminClient()
    const objectChecks = await Promise.all(validated.map(async (entry) => {
      const { error } = await adminClient.storage.from('advent-cards').createSignedUrl(entry.storagePath, 30)
      return { day: entry.day, missing: Boolean(error) }
    }))
    const missing = objectChecks.filter((item) => item.missing).map((item) => item.day)
    if (missing.length) return noStoreJson({ error: 'Alcuni file non risultano presenti nello Storage.', missingDays: missing }, 409)

    const { data: registered, error: registerError } = await adminClient
      .from('advent_cards')
      .upsert(validated.map(({ day, storagePath }) => ({
        campaign_id: campaign.id,
        day_number: day,
        storage_path: storagePath,
      })), { onConflict: 'campaign_id,day_number' })
      .select('day_number, storage_path')
    if (registerError) {
      console.error('Admin Advent card registration failed:', registerError)
      return noStoreJson({ error: 'File caricati, ma impossibile registrare le card. Riprova la registrazione.' }, 500)
    }

    return noStoreJson({ registered: registered ?? [] })
  } catch (error) {
    if (error instanceof AccountContextError) return noStoreJson({ error: error.message }, error.status)
    console.error('Admin Advent card registration failed:', error)
    return noStoreJson({ error: 'Impossibile registrare le card.' }, 500)
  }
}
