export function getRomeDateParts(now?: Date) {
  const resolvedNow = now ?? new Date()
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
  now = now ?? new Date()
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
