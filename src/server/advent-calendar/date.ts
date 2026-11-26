const ADVENT_SIMULATION_DATE = /^2026-12-(0[1-9]|[12][0-9]|3[01])$/

export function getAdventDateSimulation(): string | null {
  if (process.env.NODE_ENV === 'production') return null
  const value = process.env.NEXT_PUBLIC_ADVENT_TEST_DATE
  return value && ADVENT_SIMULATION_DATE.test(value) ? value : null
}

export function isAdventDateSimulationEnabled() {
  return getAdventDateSimulation() !== null
}

function resolveNow(now?: Date) {
  if (now) return now
  const simulatedDate = getAdventDateSimulation()
  return simulatedDate ? new Date(`${simulatedDate}T12:00:00.000Z`) : new Date()
}

export function getRomeDateParts(now?: Date) {
  const resolvedNow = resolveNow(now)
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(resolvedNow)
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0)
  return { year: value('year'), month: value('month'), day: value('day') }
}

export function isAdventDayUnlocked(year: number, day: number, now?: Date) {
  const today = getRomeDateParts(now)
  return today.year > year || (today.year === year && today.month === 12 && today.day >= day)
}

export function getMillisecondsUntilNextRomeMidnight(now?: Date) {
  now = resolveNow(now)
  const today = getRomeDateParts(now)
  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(now)
  const value = (type: string) => Number(timeParts.find((part) => part.type === type)?.value ?? 0)
  const nowAtSecond = Math.floor(now.getTime() / 1000) * 1000
  const localTimeAsUtc = Date.UTC(today.year, today.month - 1, today.day, value('hour'), value('minute'), value('second'))
  const offset = localTimeAsUtc - nowAtSecond
  const nextRomeDateAsUtc = Date.UTC(today.year, today.month - 1, today.day + 1)
  return Math.max(250, nextRomeDateAsUtc - offset - now.getTime())
}
