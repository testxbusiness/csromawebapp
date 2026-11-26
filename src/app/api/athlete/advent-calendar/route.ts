import { NextRequest } from 'next/server'
import { createAdminClient, createClient } from '@/lib/supabase/server'
import { AccountContextError } from '@/server/auth/require-account-context'
import { requireSubjectAthleteContext } from '@/server/auth/require-subject-profile'
import { getAdventDateSimulation, getRomeDateParts } from '@/server/advent-calendar/date'
import { noStoreJson } from '@/server/http/no-store'
import type { AdventTeamCode } from '@/lib/advent-calendar/teams'

type AdventTeam = { id: string; name: string; code: AdventTeamCode }

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient()
    const { searchParams } = new URL(request.url)
    const subject = await requireSubjectAthleteContext(
      supabase,
      searchParams.get('subjectProfileId'),
      'view_schedule',
    )
    const { dataClient, profileId, activeTeamIds = [] } = subject
    const today = getRomeDateParts()
    const adventWindow = today.year === 2026 && today.month === 12 && today.day >= 1 && today.day <= 24
    const simulationDate = getAdventDateSimulation()

    if (!activeTeamIds.length) return noStoreJson({ teams: [], calendar: null, today, adventWindow, simulationDate })

    const { data: memberships, error: membershipError } = await dataClient
      .from('team_members')
      .select('team_id')
      .eq('profile_id', profileId)
      .in('team_id', activeTeamIds)
    if (membershipError) throw membershipError
    const memberTeamIds = [...new Set((memberships ?? []).map((row) => row.team_id))]
    if (!memberTeamIds.length) return noStoreJson({ teams: [], calendar: null, today, adventWindow, simulationDate })

    const [{ data: teams, error: teamsError }, { data: campaigns, error: campaignsError }] = await Promise.all([
      dataClient.from('advent_eligible_teams').select('team_id, team_code, teams(name)').in('team_id', memberTeamIds),
      dataClient.from('advent_campaigns').select('id, team_id, campaign_year, status').in('team_id', memberTeamIds).eq('campaign_year', 2026),
    ])
    if (teamsError) throw teamsError
    if (campaignsError) throw campaignsError

    const allowedTeams: AdventTeam[] = (teams ?? []).map((row) => {
      const linkedTeam = Array.isArray(row.teams) ? row.teams[0] : row.teams
      return { id: row.team_id, name: linkedTeam?.name ?? row.team_code, code: row.team_code as AdventTeam['code'] }
    })
    const requestedTeamId = searchParams.get('teamId')
    const selectedTeam = allowedTeams.find((team) => team.id === requestedTeamId) ?? allowedTeams[0]
    const campaign = (campaigns ?? []).find((row) => row.team_id === selectedTeam?.id && row.status === 'published')

    if (!campaign || !selectedTeam) {
      return noStoreJson({ teams: allowedTeams, calendar: null, today, adventWindow, simulationDate })
    }

    // Date simulation is development-only. Authorization and membership are
    // already checked above; the privileged read exposes day numbers only.
    const cardClient = simulationDate ? createAdminClient() : dataClient
    const [{ data: cards, error: cardsError }, { data: openings, error: openingsError }] = await Promise.all([
      cardClient.from('advent_cards').select('day_number').eq('campaign_id', campaign.id),
      dataClient.from('advent_openings').select('day_number').eq('campaign_id', campaign.id).eq('subject_profile_id', profileId),
    ])
    if (cardsError) throw cardsError
    if (openingsError) throw openingsError

    const throughDay = today.year > campaign.campaign_year
      ? 24
      : today.year < campaign.campaign_year || today.month < 12
        ? 0
        : today.month > 12
          ? 24
          : Math.min(24, Math.max(0, today.day))
    const cardDays = new Set((cards ?? []).map((card) => card.day_number))
    const openedDays = new Set((openings ?? []).map((opening) => opening.day_number))
    const days = Array.from({ length: 24 }, (_, index) => {
      const day = index + 1
      const status = day > throughDay || !cardDays.has(day)
        ? 'blocked'
        : openedDays.has(day) ? 'opened' : 'available'
      return { day, status }
    })

    return noStoreJson({
      teams: allowedTeams,
      calendar: { year: campaign.campaign_year, team: selectedTeam, days },
      today,
      adventWindow,
      simulationDate,
    })
  } catch (error) {
    if (error instanceof AccountContextError) {
      return noStoreJson({ error: error.message }, error.status)
    }
    console.error('Error loading Advent calendar:', error)
    return noStoreJson({ error: 'Impossibile caricare il calendario dell’Avvento.' }, 500)
  }
}
