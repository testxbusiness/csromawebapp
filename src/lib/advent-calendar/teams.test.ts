import { getAdventStorageFolders, isAdventStoragePathForTeam } from './teams'

describe('Advent team storage paths', () => {
  it('accepts the seasonal canonical folder and the local legacy bucket folder', () => {
    expect(isAdventStoragePathForTeam('PVA1-2627', 'PVA1-2627/2026/01.png')).toBe(true)
    expect(isAdventStoragePathForTeam('PVA1-2627', 'pva1/2026/1.png')).toBe(true)
  })

  it('does not accept another team folder or an invalid day', () => {
    expect(isAdventStoragePathForTeam('PVA1-2627', 'pva2/2026/01.png')).toBe(false)
    expect(isAdventStoragePathForTeam('PVA2-2627', 'pva2/2026/25.png')).toBe(false)
  })

  it('keeps legacy calendars limited to their own folders', () => {
    expect(getAdventStorageFolders('PVA2')).toEqual(['PVA2', 'pva2'])
    expect(isAdventStoragePathForTeam('PVA2', 'pva1/2026/01.png')).toBe(false)
  })
})
