import { getMillisecondsUntilNextRomeMidnight, getRomeDateParts, isAdventDayUnlocked } from './date'

describe('Advent calendar Rome date cutoff', () => {
  it('uses Europe/Rome midnight when the UTC date is still the previous day', () => {
    const beforeRomeMidnight = new Date('2026-11-30T22:59:59.000Z')
    const atRomeMidnight = new Date('2026-11-30T23:00:00.000Z')

    expect(getRomeDateParts(beforeRomeMidnight)).toEqual({ year: 2026, month: 11, day: 30 })
    expect(getRomeDateParts(atRomeMidnight)).toEqual({ year: 2026, month: 12, day: 1 })
    expect(isAdventDayUnlocked(2026, 1, beforeRomeMidnight)).toBe(false)
    expect(isAdventDayUnlocked(2026, 1, atRomeMidnight)).toBe(true)
  })

  it('unlocks only days reached in the Rome calendar', () => {
    const dec23InRome = new Date('2026-12-23T12:00:00.000Z')
    const dec24InRome = new Date('2026-12-23T23:00:00.000Z')

    expect(isAdventDayUnlocked(2026, 23, dec23InRome)).toBe(true)
    expect(isAdventDayUnlocked(2026, 24, dec23InRome)).toBe(false)
    expect(isAdventDayUnlocked(2026, 24, dec24InRome)).toBe(true)
  })

  it('schedules the next refresh at midnight in Rome', () => {
    const lateEveningInRome = new Date('2026-12-01T22:30:00.000Z')
    expect(getMillisecondsUntilNextRomeMidnight(lateEveningInRome)).toBe(30 * 60 * 1000)
  })
})
