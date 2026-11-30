import AdventCalendar from '@/components/athlete/AdventCalendar'

export default async function AdventCalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ teamId?: string }>
}) {
  const { teamId } = await searchParams
  return <AdventCalendar initialTeamId={teamId ?? ''} />
}
