import { mapAdventBulkFiles } from './admin-upload'

describe('advent bulk upload filename mapping', () => {
  it('accepts a complete set and sorts entries by Advent day', () => {
    const files = Array.from({ length: 24 }, (_, index) => ({ name: `${String(24 - index).padStart(2, '0')}.webp` }))
    const result = mapAdventBulkFiles(files)

    expect(result.valid).toBe(true)
    expect(result.rows).toHaveLength(24)
    expect(result.rows[0]).toMatchObject({ day: 1, file: { name: '01.webp' } })
    expect(result.rows[23]).toMatchObject({ day: 24, file: { name: '24.webp' } })
  })

  it('rejects duplicate days and reports the missing day', () => {
    const files = Array.from({ length: 24 }, (_, index) => ({ name: `${String(index + 1).padStart(2, '0')}.png` }))
    files[23] = { name: '01.jpg' }
    const result = mapAdventBulkFiles(files)

    expect(result.valid).toBe(false)
    expect(result.duplicateDays).toEqual([1])
    expect(result.missingDays).toEqual([24])
  })

  it('rejects names outside days 01–24 and supported image formats', () => {
    const result = mapAdventBulkFiles([{ name: '00.png' }, { name: '25.webp' }, { name: '03.svg' }])

    expect(result.valid).toBe(false)
    expect(result.invalidNames).toEqual(['00.png', '25.webp', '03.svg'])
  })
})
