import { useQuery } from '@tanstack/react-query'
import { appendSubjectProfile } from '@/context/AccessibleProfileContext'
import { athleteQueryPolicy } from '@/lib/athlete/query-policy'
import { athleteKeys } from '@/lib/query-keys'
import type { AdventTeamCode } from '@/lib/advent-calendar/teams'

export type AdventTeam = { id: string; name: string; code: AdventTeamCode }
export type AdventDayStatus = 'blocked' | 'available' | 'opened'
export type AthleteAdventCalendarResponse = {
  teams: AdventTeam[]
  calendar: null | {
    year: number
    team: AdventTeam
    days: { day: number; status: AdventDayStatus }[]
  }
  today: { year: number; month: number; day: number }
  adventWindow: boolean
  simulationDate: string | null
  error?: string
}

export class AthleteAdventCalendarQueryError extends Error {
  readonly status: number | null

  constructor(message: string, status: number | null = null) {
    super(message)
    this.name = 'AthleteAdventCalendarQueryError'
    this.status = status
  }
}

type AdventCalendarQueryContext = {
  accountId: string | null
  subjectProfileId: string | null
  requestedProfileId: string | null
  teamId: string | null
  enabled: boolean
}

async function fetchAthleteAdventCalendar(
  requestedProfileId: string | null,
  teamId: string | null,
  signal: AbortSignal,
): Promise<AthleteAdventCalendarResponse> {
  const baseUrl = appendSubjectProfile('/api/athlete/advent-calendar', requestedProfileId)
  const url = new URL(baseUrl, window.location.origin)
  if (teamId) url.searchParams.set('teamId', teamId)
  const response = await fetch(url, { cache: 'no-store', signal })
  const payload = await response.json().catch(() => null) as AthleteAdventCalendarResponse | null
  if (!response.ok || !payload) {
    throw new AthleteAdventCalendarQueryError(payload?.error ?? 'advent_calendar_fetch_failed', response.status)
  }
  return payload
}

export function useAthleteAdventCalendarQuery({
  accountId,
  subjectProfileId,
  requestedProfileId,
  teamId,
  enabled,
}: AdventCalendarQueryContext) {
  const resolvedEnabled = Boolean(enabled && accountId && subjectProfileId)
  const queryKey = accountId && subjectProfileId
    ? athleteKeys.adventCalendar(accountId, subjectProfileId, teamId ?? 'all-eligible')
    : athleteKeys.adventCalendar('anonymous', 'unavailable', teamId ?? 'all-eligible')
  const query = useQuery({
    queryKey,
    queryFn: ({ signal }) => fetchAthleteAdventCalendar(requestedProfileId, teamId, signal),
    enabled: resolvedEnabled,
    retry: false,
    ...athleteQueryPolicy.adventCalendar,
  })

  return { ...query, accountId, subjectProfileId, enabled: resolvedEnabled }
}
