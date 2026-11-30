import { NextRequest } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { AccountContextError } from '@/server/auth/require-account-context'
import { requireGlobalRole } from '@/server/auth/require-global-role'
import { noStoreJson } from '@/server/http/no-store'
import { getAdventStorageFolders, isAdventTeamCode } from '@/lib/advent-calendar/teams'

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient()
    await requireGlobalRole(supabase, 'admin')
    const { data: teams, error: teamError } = await supabase
      .from('advent_eligible_teams')
      .select('team_id, team_code, teams(name)')
      .order('team_code')
    if (teamError) throw teamError

    const availableTeams = (teams ?? []).map((row) => {
      const team = Array.isArray(row.teams) ? row.teams[0] : row.teams
      return { id: row.team_id, code: row.team_code, name: team?.name ?? row.team_code }
    })
    const requestedTeamId = request.nextUrl.searchParams.get('teamId')
    const selectedTeam = availableTeams.find((team) => team.id === requestedTeamId) ?? availableTeams[0] ?? null
    if (!selectedTeam) return noStoreJson({ teams: [], campaign: null, cards: [] })

    const { data: campaign, error: campaignError } = await supabase
      .from('advent_campaigns')
      .select('id, campaign_year, status, published_at')
      .eq('team_id', selectedTeam.id)
      .eq('campaign_year', 2026)
      .maybeSingle()
    if (campaignError) throw campaignError
    if (!campaign) return noStoreJson({ teams: availableTeams, selectedTeam, campaign: null, cards: [] })

    const { data: registeredCards, error: cardError } = await supabase
      .from('advent_cards')
      .select('day_number, storage_path, alt_text')
      .eq('campaign_id', campaign.id)
      .order('day_number')
    if (cardError) throw cardError

    // Admin preview is intentionally independent of the Advent date. Signed
    // URLs are sent only to this role-gated panel, never to athlete clients.
    const adminClient = createAdminClient()
    const signedCards = await Promise.all((registeredCards ?? []).map(async (card) => {
      const { data, error } = await adminClient.storage.from('advent-cards').createSignedUrl(card.storage_path, 600)
      return {
        day: card.day_number,
        storagePath: card.storage_path,
        altText: card.alt_text,
        previewUrl: error ? null : data.signedUrl,
      }
    }))

    if (!isAdventTeamCode(selectedTeam.code)) throw new Error('Unexpected Advent team code')
    const libraryImages = await Promise.all(getAdventStorageFolders(selectedTeam.code).map(async (folder) => {
      const { data: objects, error: listError } = await adminClient.storage
        .from('advent-cards')
        .list(`${folder}/2026`, { limit: 100, sortBy: { column: 'name', order: 'asc' } })
      if (listError) throw listError

      return Promise.all((objects ?? [])
        .filter((object) => /^(0?[1-9]|1[0-9]|2[0-4])\.(png|jpe?g|webp)$/i.test(object.name))
        .map(async (object) => {
          const storagePath = `${folder}/2026/${object.name}`
          const { data: signed, error: signedError } = await adminClient.storage
            .from('advent-cards')
            .createSignedUrl(storagePath, 600)
          return signedError ? null : { storagePath, previewUrl: signed.signedUrl }
        }))
    })).then((groups) => groups.flat().filter((item): item is NonNullable<typeof item> => item !== null))
    const byDay = new Map(signedCards.map((card) => [card.day, card]))
    const cards = Array.from({ length: 24 }, (_, index) => byDay.get(index + 1) ?? {
      day: index + 1, storagePath: null, altText: null, previewUrl: null,
    })
    const availableCount = cards.filter((card) => card.previewUrl).length

    return noStoreJson({
      teams: availableTeams,
      selectedTeam,
      campaign,
      cards,
      libraryImages,
      summary: { availableCount, missingCount: 24 - availableCount, canPublish: campaign.status === 'draft' && availableCount === 24 },
    })
  } catch (error) {
    if (error instanceof AccountContextError) return noStoreJson({ error: error.message }, error.status)
    console.error('Admin Advent calendar read failed:', error)
    return noStoreJson({ error: 'Impossibile caricare il calendario amministrativo.' }, 500)
  }
}
