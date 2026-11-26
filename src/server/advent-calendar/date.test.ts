import { getAdventDateSimulation, getMillisecondsUntilNextRomeMidnight, getRomeDateParts, isAdventDayUnlocked } from './date'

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

  it('uses only a valid local development override for the implicit current date', () => {
    const originalDate = process.env.NEXT_PUBLIC_ADVENT_TEST_DATE
    process.env.NEXT_PUBLIC_ADVENT_TEST_DATE = '2026-12-05'
    try {
      expect(getAdventDateSimulation()).toBe('2026-12-05')
      expect(getRomeDateParts()).toEqual({ year: 2026, month: 12, day: 5 })
      expect(getRomeDateParts(new Date('2026-11-16T12:00:00Z'))).toEqual({ year: 2026, month: 11, day: 16 })
      process.env.NEXT_PUBLIC_ADVENT_TEST_DATE = '2026-12-27'
      expect(getAdventDateSimulation()).toBe('2026-12-27')
      expect(isAdventDayUnlocked(2026, 24)).toBe(true)
      expect(isAdventDayUnlocked(2026, 24, new Date('2026-12-24T11:00:00Z'))).toBe(true)
      process.env.NEXT_PUBLIC_ADVENT_TEST_DATE = '2026-12-32'
      expect(getAdventDateSimulation()).toBeNull()
    } finally {
      if (originalDate === undefined) delete process.env.NEXT_PUBLIC_ADVENT_TEST_DATE
      else process.env.NEXT_PUBLIC_ADVENT_TEST_DATE = originalDate
    }
  })
})
